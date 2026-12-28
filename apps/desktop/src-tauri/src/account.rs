//! The account's session on this PC (PLAN.md §7 "Accounts", step 7.4).
//!
//! The session token stays on this side: it lives in the Windows credential store and in
//! memory, and only goes to our own server. The webview gets the user's id and name.
//! What a session *means* (whose data this is, when to upload it) is decided in
//! `packages/app/src/account-steps.ts`; this file only signs in, signs out and keeps the token.
use std::sync::Mutex;
use std::time::Duration;

use powersync::PowerSyncDatabase;
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::sync;

/// Our server. Set when building: PLANNER_API_URL, or production for a release build and this
/// computer for a development one (so `pnpm dev` never talks to the real account by accident).
pub const API_URL: &str = match option_env!("PLANNER_API_URL") {
    Some(url) => url,
    None if cfg!(debug_assertions) => "http://localhost:3000",
    None => "https://api.planner.neomaticlabs.com",
};

const STORE_SERVICE: &str = "NeoPlanner";
/// Seconds to wait when the server says "too many tries" without saying for how long.
const DEFAULT_RETRY_AFTER: u64 = 60;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct User {
    pub id: String,
    pub username: String,
}

/// No `Debug`: a token must never end up in a log.
#[derive(Clone, Serialize, Deserialize)]
pub struct Session {
    pub user: User,
    pub token: String,
}

pub struct Account {
    pub http: reqwest::Client,
    current: Mutex<Current>,
}

#[derive(Default)]
struct Current {
    /// Which stored session is ours: one per database file and server, so the development
    /// app, a test copy and the installed app never share one.
    key: Option<String>,
    session: Option<Session>,
}

impl Account {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()
            .expect("the HTTP client should build");
        Self { http, current: Mutex::default() }
    }

    pub fn session(&self) -> Option<Session> {
        self.lock().session.clone()
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Current> {
        self.current.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Points at a database's session and loads it.
    fn open(&self, database: &str) -> Result<Option<User>, keyring::Error> {
        let key = format!("{database} @ {API_URL}");
        let stored = match keyring::Entry::new(STORE_SERVICE, &key)?.get_password() {
            Ok(text) => serde_json::from_str::<Session>(&text).ok(),
            Err(keyring::Error::NoEntry) => None,
            Err(error) => return Err(error),
        };
        let user = stored.as_ref().map(|s| s.user.clone());
        *self.lock() = Current { key: Some(key), session: stored };
        Ok(user)
    }

    fn keep(&self, session: Session) -> Result<(), String> {
        let mut current = self.lock();
        let key = current.key.as_deref().ok_or("The account isn't open yet.")?;
        let text = serde_json::to_string(&session).map_err(|e| e.to_string())?;
        keyring::Entry::new(STORE_SERVICE, key)
            .and_then(|entry| entry.set_password(&text))
            .map_err(|e| e.to_string())?;
        current.session = Some(session);
        Ok(())
    }

    /// Forgets the session here and in the credential store, and returns it.
    fn forget(&self) -> Option<Session> {
        let mut current = self.lock();
        if let Some(key) = current.key.as_deref() {
            let deleted = keyring::Entry::new(STORE_SERVICE, key).and_then(|e| e.delete_credential());
            if let Err(error) = deleted
                && !matches!(error, keyring::Error::NoEntry)
            {
                eprintln!("The stored session wasn't deleted: {error}");
            }
        }
        current.session.take()
    }

    /// The server no longer accepts this session. False if it was already replaced (a late
    /// answer about an old token must not end a new session).
    pub fn expire(&self, token: &str) -> bool {
        if self.lock().session.as_ref().is_none_or(|s| s.token != token) {
            return false;
        }
        self.forget();
        true
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "result", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum SignIn {
    Ok { user: User },
    WrongCredentials,
    RateLimited { retry_after_seconds: u64 },
    Unreachable,
    /// The password was right, but this PC's data belongs to someone else.
    OtherAccount,
    Unknown { message: String },
}

/// Loads the stored session of a database file. Called once when the app opens.
#[tauri::command]
pub async fn account_open(account: State<'_, Account>, database: String) -> Result<Option<User>, String> {
    account.open(&database).map_err(|e| format!("Windows' credential store didn't answer: {e}"))
}

/// `owner`: the id of the user this PC's data belongs to, if any. Another account is refused.
#[tauri::command]
pub async fn account_sign_in(
    account: State<'_, Account>,
    username: String,
    password: String,
    owner: Option<String>,
) -> Result<SignIn, String> {
    let request = account
        .http
        .post(format!("{API_URL}/api/auth/sign-in/username"))
        .json(&serde_json::json!({ "username": username, "password": password }));
    let response = match request.send().await {
        Ok(response) => response,
        Err(_) => return Ok(SignIn::Unreachable),
    };
    if let Some(refused) = refusal(response.status(), header(&response, "x-retry-after")) {
        return Ok(refused);
    }

    #[derive(Deserialize)]
    struct Body {
        user: User,
    }
    let token = header(&response, "set-auth-token");
    let (Some(token), Ok(Body { user })) = (token, response.json::<Body>().await) else {
        return Ok(SignIn::Unknown { message: "The server's answer wasn't understood.".into() });
    };
    let session = Session { user: user.clone(), token };

    if owner.is_some_and(|owner| owner != user.id) {
        end_on_server(&account.http, &session).await;
        return Ok(SignIn::OtherAccount);
    }
    if let Err(error) = account.keep(session.clone()) {
        end_on_server(&account.http, &session).await;
        return Ok(SignIn::Unknown { message: format!("Windows didn't keep the session: {error}") });
    }
    Ok(SignIn::Ok { user })
}

/// Stops syncing, ends the session on the server (if it answers) and forgets the token. The
/// caller has already uploaded what was waiting and deletes the data afterwards.
#[tauri::command]
pub async fn account_sign_out(app: AppHandle, account: State<'_, Account>, handle: Option<usize>) -> Result<(), String> {
    // First, so the connector has nothing to connect with while it stops.
    let session = account.forget();
    if let Some(handle) = handle {
        let db: PowerSyncDatabase = sync::database(&app, handle)?;
        sync::stop(&db).await;
    }
    if let Some(session) = session {
        end_on_server(&account.http, &session).await;
    }
    Ok(())
}

/// Best effort: with no connection the session just runs out on the server.
async fn end_on_server(http: &reqwest::Client, session: &Session) {
    let _ = http
        .post(format!("{API_URL}/api/auth/sign-out"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({}))
        .timeout(Duration::from_secs(8))
        .send()
        .await;
}

fn header(response: &reqwest::Response, name: &str) -> Option<String> {
    response.headers().get(name)?.to_str().ok().map(str::to_owned)
}

/// Why a sign-in was refused, from the answer's status; None = it wasn't.
fn refusal(status: StatusCode, retry_after: Option<String>) -> Option<SignIn> {
    Some(match status {
        s if s.is_success() => return None,
        // 422 = a username the server would never have: the same to whoever typed it.
        StatusCode::UNAUTHORIZED | StatusCode::UNPROCESSABLE_ENTITY => SignIn::WrongCredentials,
        StatusCode::TOO_MANY_REQUESTS => SignIn::RateLimited {
            retry_after_seconds: retry_after.and_then(|s| s.trim().parse().ok()).unwrap_or(DEFAULT_RETRY_AFTER),
        },
        // The proxy answers, our server doesn't.
        StatusCode::BAD_GATEWAY | StatusCode::SERVICE_UNAVAILABLE | StatusCode::GATEWAY_TIMEOUT => SignIn::Unreachable,
        s => SignIn::Unknown { message: format!("The server answered with an error ({}).", s.as_u16()) },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn refused(code: u16, retry_after: Option<&str>) -> Option<SignIn> {
        refusal(StatusCode::from_u16(code).unwrap(), retry_after.map(str::to_owned))
    }

    #[test]
    fn says_why_a_sign_in_was_refused() {
        assert_eq!(refused(200, None), None);
        assert_eq!(refused(401, None), Some(SignIn::WrongCredentials));
        assert_eq!(refused(422, None), Some(SignIn::WrongCredentials));
        assert_eq!(refused(502, None), Some(SignIn::Unreachable));
        assert!(matches!(refused(500, None), Some(SignIn::Unknown { .. })));
    }

    #[test]
    fn waits_as_long_as_the_server_says() {
        assert_eq!(refused(429, Some("17")), Some(SignIn::RateLimited { retry_after_seconds: 17 }));
        assert_eq!(refused(429, None), Some(SignIn::RateLimited { retry_after_seconds: 60 }));
        assert_eq!(refused(429, Some("soon")), Some(SignIn::RateLimited { retry_after_seconds: 60 }));
    }

    #[test]
    fn answers_in_the_shape_the_webview_reads() {
        let json = serde_json::to_string(&SignIn::RateLimited { retry_after_seconds: 5 }).unwrap();
        assert_eq!(json, r#"{"result":"rate-limited","retryAfterSeconds":5}"#);
    }
}
