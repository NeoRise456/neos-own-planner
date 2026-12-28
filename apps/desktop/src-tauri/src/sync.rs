//! Sync with our server through PowerSync (PLAN.md §7, step 7.5): the connector (a token to
//! download with, and the upload queue sent to `/api/upload`) and one status event for the
//! webview. The rules that decide a conflict are the server's; nothing is decided here.
use std::pin::pin;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use async_trait::async_trait;
use futures_lite::StreamExt;
use powersync::error::PowerSyncError;
use powersync::{
    BackendConnector, CrudEntry, PowerSyncCredentials, PowerSyncDatabase, SyncOptions, SyncStatusData, UpdateType,
};
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_powersync::PowerSyncExt;
use tokio::time::Instant;

use crate::account::{API_URL, Account, Answer, Session, ask};

/// The PowerSync Service. Set when building: PLANNER_SYNC_URL (see `API_URL`).
const SYNC_URL: &str = match option_env!("PLANNER_SYNC_URL") {
    Some(url) => url,
    None if cfg!(debug_assertions) => "http://localhost:8080",
    None => "https://sync.planner.neomaticlabs.com",
};
/// The one stream every device follows (apps/server/powersync/sync-config.yaml).
const STREAM: &str = "my_data";

/// Changes in one request. The server takes 1000; fewer lets a long first upload advance.
const MAX_CHANGES: usize = 500;
/// The server takes 10 MB; a change bigger than this just travels alone.
const MAX_BYTES: usize = 4 * 1024 * 1024;

/// `TASK_STATE_COLUMNS` (packages/data): the server settles them as one block.
const TASK_STATE: [&str; 4] = ["done_at", "logged_at", "cancelled_at", "state_at"];

/// The sync token lasts 10 minutes: PowerSync closes the connection and opens another in a few
/// milliseconds. That isn't being offline, and must not lock a routine someone is editing.
const REOPENS_WITHIN: Duration = Duration::from_secs(2);

const STATUS_EVENT: &str = "account:sync";
const EXPIRED_EVENT: &str = "account:expired";

pub fn database(app: &AppHandle, handle: usize) -> Result<PowerSyncDatabase, String> {
    app.powersync().database_from_javascript_handle(handle).map_err(|e| e.to_string())
}

/// Starts syncing. Refuses unless this PC's data belongs to the signed-in user.
#[tauri::command]
pub async fn sync_connect(app: AppHandle, handle: usize) -> Result<(), String> {
    let db = database(&app, handle)?;
    let connector = Connector { app, db: db.clone() };
    connector.session().await.map_err(|e| e.to_string())?;
    connector.uploads_failing(false);
    db.connect(SyncOptions::new(connector)).await;
    Ok(())
}

/// Stops syncing and stays stopped.
pub async fn stop(db: &PowerSyncDatabase) {
    // powersync 0.0.7 goes from "stop" to "reconnect in 5 s"; only a second request, received
    // while it waits for that, really stops it. If one arrives too early for that, the
    // connector has no session by now and gives it nothing to connect with.
    for _ in 0..4 {
        db.disconnect().await;
        tokio::time::sleep(Duration::from_millis(150)).await;
    }
}

// ── The connector ────────────────────────────────────────────────────────

struct Connector {
    app: AppHandle,
    db: PowerSyncDatabase,
}

#[derive(Debug)]
struct SyncError(String);

impl std::fmt::Display for SyncError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for SyncError {}

fn failed(why: impl Into<String>) -> PowerSyncError {
    PowerSyncError::upload_error(SyncError(why.into()))
}

#[async_trait]
impl BackendConnector for Connector {
    async fn fetch_credentials(&self) -> Result<PowerSyncCredentials, PowerSyncError> {
        let session = self.session().await?;
        let request = self.account().http.get(format!("{API_URL}/api/auth/token")).bearer_auth(&session.token);
        let answer = ask(request).await.map_err(failed)?;
        if answer.status == StatusCode::UNAUTHORIZED {
            return Err(self.expired(&session));
        }

        #[derive(Deserialize)]
        struct Body {
            token: String,
        }
        let Body { token } = read(answer)?;
        Ok(PowerSyncCredentials { endpoint: SYNC_URL.into(), token })
    }

    /// Sends the oldest changes of the queue. PowerSync calls it again until nothing is left.
    async fn upload_data(&self) -> Result<(), PowerSyncError> {
        let sent = self.send_oldest().await;
        self.uploads_failing(sent.is_err());
        sent
    }
}

impl Connector {
    fn account(&self) -> State<'_, Account> {
        self.app.state::<Account>()
    }

    /// Downloads and uploads go to two servers: one can be down while the other answers.
    fn uploads_failing(&self, failing: bool) {
        self.app.state::<Watcher>().uploads_failing.store(failing, Ordering::Relaxed);
    }

    async fn send_oldest(&self) -> Result<(), PowerSyncError> {
        let session = self.session().await?;

        let mut changes: Vec<CrudEntry> = Vec::new();
        let mut last = None;
        {
            let mut transactions = pin!(self.db.crud_transactions());
            while changes.len() < MAX_CHANGES
                && let Some(mut transaction) = transactions.try_next().await?
            {
                changes.append(&mut transaction.crud);
                last = Some(transaction);
            }
        }
        let Some(last) = last else { return Ok(()) };
        whole_states(&self.db, &mut changes).await?;

        let mut refused = Vec::new();
        for (from, to) in split(&changes.iter().map(size).collect::<Vec<_>>()) {
            self.send(&session, &changes[from..to], &mut refused).await?;
        }

        // Written down before the queue forgets them: a change is never lost in silence. If
        // the app dies in between, they're sent again and refused again, under the same id.
        if !refused.is_empty() {
            self.keep_refused(&refused).await?;
        }
        last.complete().await
    }

    /// The session, only if this PC's data is that user's: the one gate between a database and
    /// an account, asked before every download and every upload (EDGE-CASES.md C1, C2).
    async fn session(&self) -> Result<Session, PowerSyncError> {
        let session = self.account().session().ok_or_else(|| failed("Not signed in."))?;
        let owner: Option<String> = self.db.reader().await?.query_row(
            "SELECT (SELECT user_id FROM account_owner WHERE id = 'owner')",
            [],
            |row| row.get(0),
        )?;
        if owner.as_deref() != Some(session.user.id.as_str()) {
            return Err(failed("This PC's data doesn't belong to the signed-in account."));
        }
        Ok(session)
    }

    /// Sends some changes, in order, adding the ones refused for good to `refused`.
    async fn send<'a>(
        &self,
        session: &Session,
        changes: &'a [CrudEntry],
        refused: &mut Vec<(&'a CrudEntry, String)>,
    ) -> Result<(), PowerSyncError> {
        // Halves still to send, the next one on top (only after a "too large").
        let mut left = vec![changes];
        while let Some(part) = left.pop() {
            let request = self
                .account()
                .http
                .post(format!("{API_URL}/api/upload"))
                .bearer_auth(&session.token)
                .json(&json!({ "owner": session.user.id, "changes": part.iter().map(change).collect::<Vec<_>>() }));
            let answer = ask(request).await.map_err(failed)?;
            match answer.status {
                // 409: the token is another user's. Neither will ever work: sign in again.
                StatusCode::UNAUTHORIZED | StatusCode::CONFLICT => return Err(self.expired(session)),
                StatusCode::PAYLOAD_TOO_LARGE if part.len() > 1 => {
                    let (first, second) = part.split_at(part.len() / 2);
                    left.push(second);
                    left.push(first);
                }
                StatusCode::PAYLOAD_TOO_LARGE => refused.push((&part[0], "It's too big for the server.".into())),
                _ => {
                    let Uploaded { results } = read(answer)?;
                    if results.len() != part.len() {
                        return Err(failed("The server didn't answer for every change."));
                    }
                    for (entry, result) in part.iter().zip(results) {
                        if result.status == "rejected" {
                            refused.push((entry, result.message.unwrap_or_else(|| "The server refused it.".into())));
                        }
                    }
                }
            }
        }
        Ok(())
    }

    /// Keeps the refused changes in `unsynced_changes`, a table of this PC only.
    async fn keep_refused(&self, refused: &[(&CrudEntry, String)]) -> Result<(), PowerSyncError> {
        let mut writer = self.db.writer().await?;
        let tx = writer.transaction()?;
        for (entry, reason) in refused {
            let id = entry.client_id.to_string();
            // The title as it is now: the change itself may only carry the edited column.
            let title: Option<String> = match title_query(&entry.table) {
                Some(sql) => tx.query_row(sql, [&entry.id], |row| row.get(0))?,
                None => None,
            };
            tx.execute("DELETE FROM unsynced_changes WHERE id = ?1", [&id])?;
            tx.execute(
                "INSERT INTO unsynced_changes (id, table_name, row_id, title, reason, refused_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
                (&id, &entry.table, &entry.id, title.or_else(|| title_sent(entry)), reason),
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// The server ended this session: forget it, say so, and stop. Nothing is deleted.
    fn expired(&self, session: &Session) -> PowerSyncError {
        if self.account().expire(&session.token) {
            let _ = self.app.emit(EXPIRED_EVENT, ());
            // Not here: this runs inside the very task that has to stop.
            let db = self.db.clone();
            tauri::async_runtime::spawn(async move { stop(&db).await });
        }
        failed("The session has ended.")
    }
}

/// What a successful answer says.
fn read<T: serde::de::DeserializeOwned>(answer: Answer) -> Result<T, PowerSyncError> {
    if !answer.status.is_success() {
        return Err(failed(format!("The server answered with an error ({}).", answer.status.as_u16())));
    }
    serde_json::from_value(answer.body.unwrap_or_default())
        .map_err(|_| failed("The server's answer wasn't understood."))
}

#[derive(Deserialize)]
struct Uploaded {
    results: Vec<ChangeResult>,
}

#[derive(Deserialize)]
struct ChangeResult {
    status: String,
    message: Option<String>,
}

/// A task's state travels whole, because the server settles it as one block (TASK.md "On two
/// devices"). The queue leaves out what didn't change: an untick within the same minute would go
/// without its `state_at` and lose, and a tick wouldn't say that the task isn't cancelled.
///
/// What's missing comes from the row as it is now: PowerSync applies no download while changes
/// wait, so it's the latest action on this PC. An earlier change then already carries the final
/// state, which the later ones repeat. It works for whatever was queued before, months ago too.
async fn whole_states(db: &PowerSyncDatabase, changes: &mut [CrudEntry]) -> Result<(), PowerSyncError> {
    let reader = db.reader().await?;
    let mut now = reader.prepare("SELECT done_at, logged_at, cancelled_at, state_at FROM tasks WHERE id = ?1")?;
    for entry in changes.iter_mut().filter(|e| e.table == "tasks") {
        let Some(data) = entry.data.as_mut() else { continue };
        if !TASK_STATE.iter().any(|column| data.contains_key(*column)) {
            continue;
        }
        let mut rows = now.query([&entry.id])?;
        if let Some(row) = rows.next()? {
            for (i, column) in TASK_STATE.iter().enumerate() {
                let value: Option<String> = row.get(i)?;
                data.insert((*column).into(), value.map_or(Value::Null, Value::String));
            }
        } else if matches!(entry.update_type, UpdateType::Put) {
            // Deleted since. A new row only leaves out what's empty.
            for column in TASK_STATE {
                data.entry(column).or_insert(Value::Null);
            }
        } else {
            // Its deletion comes next: half a state would only be refused, and shown as lost work.
            data.retain(|column, _| !TASK_STATE.contains(&column.as_str()));
        }
    }
    Ok(())
}

fn change(entry: &CrudEntry) -> Value {
    let op = match entry.update_type {
        UpdateType::Put => "PUT",
        UpdateType::Patch => "PATCH",
        UpdateType::Delete => "DELETE",
    };
    json!({ "op": op, "table": entry.table, "id": entry.id, "data": entry.data })
}

fn size(entry: &CrudEntry) -> usize {
    change(entry).to_string().len()
}

/// Where to cut a list of changes, given their sizes, so each request stays within the limits.
/// Always in order, and a change alone is never too much.
fn split(sizes: &[usize]) -> Vec<(usize, usize)> {
    let mut parts = Vec::new();
    let (mut from, mut bytes) = (0, 0);
    for (i, size) in sizes.iter().enumerate() {
        if i > from && (i - from >= MAX_CHANGES || bytes + size > MAX_BYTES) {
            parts.push((from, i));
            (from, bytes) = (i, 0);
        }
        bytes += size;
    }
    if from < sizes.len() {
        parts.push((from, sizes.len()));
    }
    parts
}

fn title_query(table: &str) -> Option<&'static str> {
    Some(match table {
        "tasks" => "SELECT (SELECT title FROM tasks WHERE id = ?1)",
        "routines" => "SELECT (SELECT title FROM routines WHERE id = ?1)",
        "protocols" => "SELECT (SELECT title FROM protocols WHERE id = ?1)",
        "tags" => "SELECT (SELECT name FROM tags WHERE id = ?1)",
        // An entry's title is in its versions; the last one is today's.
        "routine_entries" => {
            "SELECT (SELECT json_extract(versions, '$[#-1].title') FROM routine_entries
                     WHERE id = ?1 AND json_valid(versions))"
        }
        _ => return None,
    })
}

/// The title inside the change itself, for a row that's already gone from here.
fn title_sent(entry: &CrudEntry) -> Option<String> {
    let data = entry.data.as_ref()?;
    data.get("title").or_else(|| data.get("name"))?.as_str().map(str::to_owned)
}

// ── The status ───────────────────────────────────────────────────────────

/// What the webview hears (`account:sync`), each time it changes.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    connection: Connection,
    /// Since this connection opened: all sent and all received.
    caught_up: bool,
    /// The account's data was fully downloaded at least once.
    synced: bool,
    /// 0–1 while something downloads.
    progress: Option<f32>,
    /// Changes waiting to be sent.
    pending: u64,
    /// Milliseconds since 1970.
    last_synced_at: Option<u64>,
}

impl Status {
    /// It was in step and is now connecting again, with nothing having failed.
    fn reopening_after(&self, told: Option<&Status>) -> bool {
        told.is_some_and(|t| t.caught_up) && !self.caught_up && self.connection != Connection::Offline
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Connection {
    Offline,
    Connecting,
    Online,
}

/// The parts of PowerSync's status this needs, so the reading below can be tested.
#[derive(Clone, Copy, Default)]
struct Seen {
    connected: bool,
    failed: bool,
    uploads_failing: bool,
    progress: Option<f32>,
    last_synced_at: Option<u64>,
}

impl Seen {
    fn of(status: &SyncStatusData, uploads_failing: bool) -> Self {
        let stream = status.streams().find(|s| s.subscription.description().name == STREAM);
        Self {
            connected: status.is_connected(),
            failed: status.download_error().is_some(),
            uploads_failing,
            progress: stream.as_ref().and_then(|s| s.progress.as_ref()).filter(|p| p.total > 0).map(|p| p.fraction()),
            last_synced_at: stream.and_then(|s| s.subscription.last_synced_at()).map(millis),
        }
    }
}

fn millis(time: SystemTime) -> u64 {
    time.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// Follows PowerSync's status. Its "connected" stays true for a while after the connection
/// breaks (0.0.7 only records the error), so this looks at how it changes.
#[derive(Default)]
struct Tracker {
    before: Seen,
    up: bool,
    caught_up: bool,
    /// The last sync there was when this connection opened: a later one belongs to it.
    synced_before: Option<u64>,
}

impl Tracker {
    fn read(&mut self, seen: Seen, pending: u64) -> Status {
        let opened = seen.connected && !self.before.connected;
        let broke = seen.failed && !self.before.failed;
        if opened {
            self.up = true;
            self.caught_up = false;
            self.synced_before = self.before.last_synced_at;
        }
        if !seen.connected || (broke && !opened) {
            self.up = false;
            self.caught_up = false;
        }
        if seen.uploads_failing {
            self.caught_up = false;
        }
        if self.up && pending == 0 && seen.last_synced_at.is_some() && seen.last_synced_at > self.synced_before {
            self.caught_up = true;
        }
        self.before = seen;
        Status {
            connection: match (self.up, seen.failed) {
                (true, _) if !seen.uploads_failing => Connection::Online,
                (false, false) => Connection::Connecting,
                _ => Connection::Offline,
            },
            caught_up: self.caught_up,
            synced: seen.last_synced_at.is_some(),
            progress: seen.progress,
            pending,
            last_synced_at: seen.last_synced_at,
        }
    }
}

/// The one task that reports the status. Asking again (the webview reloaded) replaces it.
#[derive(Default)]
pub struct Watcher {
    task: Mutex<Option<JoinHandle<()>>>,
    /// The last upload didn't get through (and will be tried again).
    uploads_failing: AtomicBool,
}

/// Reports the status now and at every change, connected or not.
#[tauri::command]
pub async fn sync_watch(app: AppHandle, watcher: State<'_, Watcher>, handle: usize) -> Result<(), String> {
    let db = database(&app, handle)?;
    let task = tauri::async_runtime::spawn(watch(app, db));
    let old = watcher.task.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).replace(task);
    if let Some(old) = old {
        old.abort();
    }
    Ok(())
}

async fn watch(app: AppHandle, db: PowerSyncDatabase) {
    let mut tracker = Tracker::default();
    let mut statuses = pin!(db.watch_status());
    let mut queue = pin!(db.watch_tables(true, ["ps_crud"]));
    let mut told: Option<Status> = None;
    let mut reopening: Option<Instant> = None;
    loop {
        let more = tokio::select! {
            status = statuses.next() => status.is_some(),
            write = queue.next() => write.is_some(),
            () = until(reopening) => true,
        };
        if !more {
            return;
        }
        let pending = match waiting(&db).await {
            Ok(count) => count,
            Err(error) => {
                eprintln!("Counting the changes to upload failed: {error}");
                continue;
            }
        };
        let failing = app.state::<Watcher>().uploads_failing.load(Ordering::Relaxed);
        let mut status = tracker.read(Seen::of(&db.status(), failing), pending);
        if status.reopening_after(told.as_ref()) {
            if *reopening.get_or_insert(Instant::now() + REOPENS_WITHIN) > Instant::now() {
                (status.connection, status.caught_up) = (Connection::Online, true);
            }
        } else {
            reopening = None;
        }
        if told.as_ref() != Some(&status) {
            let _ = app.emit(STATUS_EVENT, &status);
            told = Some(status);
        }
    }
}

async fn until(time: Option<Instant>) {
    match time {
        Some(time) => tokio::time::sleep_until(time).await,
        None => std::future::pending().await,
    }
}

async fn waiting(db: &PowerSyncDatabase) -> Result<u64, PowerSyncError> {
    let count: i64 = db.reader().await?.query_row("SELECT count(*) FROM ps_crud", [], |row| row.get(0))?;
    Ok(count.max(0) as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    const DOWN: Seen = Seen { connected: false, failed: false, uploads_failing: false, progress: None, last_synced_at: None };

    fn up(last_synced_at: Option<u64>) -> Seen {
        Seen { connected: true, last_synced_at, ..DOWN }
    }

    #[test]
    fn catches_up_once_all_is_sent_and_received() {
        let mut t = Tracker::default();
        assert_eq!(t.read(DOWN, 3).connection, Connection::Connecting);
        let s = t.read(up(None), 3);
        assert_eq!((s.connection, s.caught_up, s.synced), (Connection::Online, false, false));
        assert!(!t.read(up(None), 0).caught_up); // sent, not received yet
        let s = t.read(up(Some(10)), 0);
        assert_eq!((s.caught_up, s.synced), (true, true));
    }

    #[test]
    fn an_edit_does_not_undo_catching_up() {
        let mut t = Tracker::default();
        t.read(up(None), 0);
        assert!(t.read(up(Some(10)), 0).caught_up);
        let s = t.read(up(Some(10)), 1);
        assert_eq!((s.caught_up, s.pending), (true, 1));
    }

    #[test]
    fn an_old_sync_does_not_count_for_a_new_connection() {
        let mut t = Tracker::default();
        t.read(Seen { last_synced_at: Some(10), ..DOWN }, 0);
        assert!(!t.read(up(Some(10)), 0).caught_up);
        assert!(t.read(up(Some(20)), 0).caught_up);
        assert!(!t.read(Seen { last_synced_at: Some(20), ..DOWN }, 0).caught_up);
        assert!(!t.read(up(Some(20)), 0).caught_up);
    }

    #[test]
    fn a_break_counts_though_powersync_still_says_connected() {
        let mut t = Tracker::default();
        t.read(up(None), 0);
        t.read(up(Some(10)), 0);
        let s = t.read(Seen { failed: true, ..up(Some(10)) }, 0);
        assert_eq!((s.connection, s.caught_up), (Connection::Offline, false));
        // Trying again: still offline, then back with the old error not cleared yet.
        assert_eq!(t.read(Seen { failed: true, last_synced_at: Some(10), ..DOWN }, 0).connection, Connection::Offline);
        let s = t.read(Seen { failed: true, ..up(Some(10)) }, 0);
        assert_eq!((s.connection, s.caught_up), (Connection::Online, false));
        assert!(t.read(up(Some(20)), 0).caught_up);
    }

    #[test]
    fn receiving_without_being_able_to_send_is_offline() {
        let mut t = Tracker::default();
        t.read(up(None), 0);
        assert!(t.read(up(Some(10)), 0).caught_up);
        let s = t.read(Seen { uploads_failing: true, ..up(Some(10)) }, 1);
        assert_eq!((s.connection, s.caught_up), (Connection::Offline, false));
        let s = t.read(up(Some(10)), 0);
        assert_eq!((s.connection, s.caught_up), (Connection::Online, true));
    }

    #[test]
    fn a_new_token_is_not_a_lost_connection() {
        let mut t = Tracker::default();
        t.read(up(None), 0);
        let in_step = t.read(up(Some(10)), 0);
        let down = Seen { last_synced_at: Some(10), ..DOWN };
        assert!(t.read(down, 0).reopening_after(Some(&in_step)));
        assert!(t.read(up(Some(10)), 0).reopening_after(Some(&in_step)));
        assert!(!t.read(up(Some(20)), 0).reopening_after(Some(&in_step)));
        assert!(!t.read(Seen { failed: true, ..down }, 0).reopening_after(Some(&in_step)));
        assert!(!Tracker::default().read(DOWN, 0).reopening_after(None));
    }

    /// PowerSync's own database, with an invented file and nobody signed in.
    fn database(file: &std::path::Path) -> PowerSyncDatabase {
        use powersync::env::PowerSyncEnvironment;
        use powersync::schema::{Column, Schema, Table};
        PowerSyncEnvironment::powersync_auto_extension().unwrap();
        let columns = ["title", "done_at", "logged_at", "cancelled_at", "state_at"].map(Column::text);
        let mut schema = Schema::default();
        schema.tables.push(Table::create("tasks", columns.into(), |_| {}));
        let pool = powersync::ConnectionPool::open(file).unwrap();
        PowerSyncDatabase::new(
            PowerSyncEnvironment::custom(reqwest::Client::new(), pool, PowerSyncEnvironment::tokio_timer()),
            schema,
        )
    }

    async fn queued(db: &PowerSyncDatabase) -> Vec<CrudEntry> {
        let mut transactions = pin!(db.crud_transactions());
        let mut changes = Vec::new();
        while let Some(mut transaction) = transactions.try_next().await.unwrap() {
            changes.append(&mut transaction.crud);
        }
        changes
    }

    fn sent(changes: &[CrudEntry], id: &str) -> Vec<Value> {
        changes.iter().filter(|c| c.id == id).map(|c| json!([c.update_type, c.data])).collect()
    }

    #[test]
    fn a_task_state_goes_whole_also_from_an_old_queue() {
        let folder = std::env::temp_dir().join(format!("planner-sync-test-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let file = folder.join("invented.db");
        tauri::async_runtime::block_on(async {
            {
                let db = database(&file);
                let writer = db.writer().await.unwrap();
                writer
                    .execute_batch(
                        "INSERT INTO tasks (id, title) VALUES ('minute', 'Gym'), ('cancelled', 'Essay'), ('gone', 'Old');
                         UPDATE tasks SET done_at = '10:00', logged_at = '10:00', state_at = '10:00' WHERE id = 'minute';
                         UPDATE tasks SET done_at = NULL, logged_at = NULL, state_at = '10:00' WHERE id = 'minute';
                         UPDATE tasks SET title = 'Gym, legs' WHERE id = 'minute';
                         UPDATE tasks SET cancelled_at = '09:00', state_at = '09:00' WHERE id = 'cancelled';
                         UPDATE tasks SET cancelled_at = NULL, state_at = '09:30' WHERE id = 'cancelled';
                         UPDATE tasks SET done_at = '11:00', logged_at = '11:00', state_at = '11:00' WHERE id = 'cancelled';
                         UPDATE tasks SET done_at = '08:00', logged_at = '08:00', state_at = '08:00' WHERE id = 'gone';
                         DELETE FROM tasks WHERE id = 'gone';
                         INSERT INTO tasks (id, title, done_at, logged_at, state_at) VALUES ('new', 'Run', '12:00', '12:00', '12:00');",
                    )
                    .unwrap();
            }

            // Weeks later: the app opens the same file, and only now is there an account.
            let db = database(&file);
            let mut changes = queued(&db).await;
            assert_eq!(changes.len(), 12, "every change ever made without an account is still waiting");
            // What PowerSync kept: the untick says neither when nor that it isn't cancelled.
            assert_eq!(sent(&changes, "minute")[2], json!(["PATCH", { "done_at": null, "logged_at": null }]));
            assert_eq!(
                sent(&changes, "cancelled")[3],
                json!(["PATCH", { "done_at": "11:00", "logged_at": "11:00", "state_at": "11:00" }])
            );

            whole_states(&db, &mut changes).await.unwrap();
            let open = json!({ "done_at": null, "logged_at": null, "cancelled_at": null, "state_at": "10:00" });
            let done = json!({ "done_at": "11:00", "logged_at": "11:00", "cancelled_at": null, "state_at": "11:00" });
            assert_eq!(
                sent(&changes, "minute"),
                [
                    json!(["PUT", { "title": "Gym" }]),
                    json!(["PATCH", open]),
                    json!(["PATCH", open]),
                    json!(["PATCH", { "title": "Gym, legs" }]),
                ]
            );
            assert_eq!(
                sent(&changes, "cancelled"),
                [json!(["PUT", { "title": "Essay" }]), json!(["PATCH", done]), json!(["PATCH", done]), json!(["PATCH", done])]
            );
            assert_eq!(
                sent(&changes, "gone")[1..],
                [json!(["PATCH", {}]), json!(["DELETE", null])]
            );
            assert_eq!(
                sent(&changes, "new"),
                [json!(["PUT", { "title": "Run", "done_at": "12:00", "logged_at": "12:00", "cancelled_at": null, "state_at": "12:00" }])]
            );
        });
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn the_state_columns_are_the_ones_in_packages_data() {
        let rows = include_str!("../../../../packages/data/src/rows.ts");
        let list = TASK_STATE.map(|column| format!("\"{column}\"")).join(", ");
        assert!(rows.contains(&format!("TASK_STATE_COLUMNS = [{list}] as const")));
    }

    #[test]
    fn splits_a_long_upload_in_order() {
        assert_eq!(split(&[]), vec![]);
        assert_eq!(split(&[10, 10]), vec![(0, 2)]);
        assert_eq!(split(&vec![1; MAX_CHANGES + 1]), vec![(0, MAX_CHANGES), (MAX_CHANGES, MAX_CHANGES + 1)]);
        // One bigger than the limit travels alone.
        assert_eq!(split(&[10, MAX_BYTES + 1, 10]), vec![(0, 1), (1, 2), (2, 3)]);
    }
}
