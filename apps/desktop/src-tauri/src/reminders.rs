//! Reminders (PLAN.md §7a): the server decides which and when; this keeps one WebSocket open
//! while signed in and shows what arrives as a Windows notification. Nothing arrives while it's
//! closed, and nothing is sent later.
use std::sync::Mutex;
use std::time::Duration;

use futures_lite::StreamExt;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::net::TcpStream;
use tokio::time::{sleep, timeout};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::header::AUTHORIZATION;
use tokio_tungstenite::tungstenite::{self, Message};
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, connect_async};
use windows::Data::Xml::Dom::XmlDocument;
use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};
use windows::core::HSTRING;
use windows_registry::CURRENT_USER;

use crate::account::{API_URL, Account};

const CONNECT_WITHIN: Duration = Duration::from_secs(20);
/// The server pings every 30 s: silence for this long is a dead connection (the PC slept, the
/// network changed).
const SILENT_FOR: Duration = Duration::from_secs(90);
/// Between tries: doubles from the first to the last, and starts over once connected.
const FIRST_WAIT: Duration = Duration::from_secs(2);
const LONGEST_WAIT: Duration = Duration::from_secs(60);

/// A notification was clicked: the webview asks which (`reminder_clicked`).
const OPEN_EVENT: &str = "reminder:clicked";

type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;

/// What the server sends (`DeviceMessage`, apps/server/src/devices.ts).
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase", rename_all_fields = "camelCase")]
enum Sent {
    Reminder { task_id: String, kind: Kind, title: String, body: String },
    Summary { title: String, body: String },
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Start,
    Deadline,
}

#[derive(Debug, PartialEq)]
enum Ended {
    /// The network, the server restarting, another time zone: connect again.
    Broken,
    /// The session ended, or a newer socket of this same session took its place.
    ForGood,
}

/// Runs until the session ends (or `background` aborts it).
pub async fn listen(app: AppHandle) {
    let mut wait = FIRST_WAIT;
    while let Some(session) = app.state::<Account>().session() {
        let zone = time_zone();
        // A refusal isn't the end of the session: syncing finds that out, and says so.
        match connect(API_URL, &session.token, &zone).await {
            Ok(mut socket) => {
                wait = FIRST_WAIT;
                let ended = follow(&mut socket, SILENT_FOR, || time_zone() == zone, |sent| show(&app, sent)).await;
                if ended == Ended::ForGood {
                    return;
                }
            }
            Err(error) => eprintln!("Reminders aren't connected: {error}"),
        }
        sleep(wait).await;
        wait = (wait * 2).min(LONGEST_WAIT);
    }
}

fn time_zone() -> String {
    iana_time_zone::get_timezone().unwrap_or_else(|_| "UTC".into())
}

async fn connect(api_url: &str, token: &str, zone: &str) -> Result<Socket, String> {
    let mut url = Url::parse_with_params(&format!("{api_url}/api/devices/connect"), [("timeZone", zone)])
        .map_err(|e| e.to_string())?;
    let scheme = if url.scheme() == "https" { "wss" } else { "ws" };
    url.set_scheme(scheme).map_err(|()| "The server's address isn't valid.")?;
    let mut request = url.as_str().into_client_request().map_err(|e| e.to_string())?;
    let bearer = format!("Bearer {token}").parse().map_err(|_| "The session isn't valid.")?;
    request.headers_mut().insert(AUTHORIZATION, bearer);
    match timeout(CONNECT_WITHIN, connect_async(request)).await {
        Ok(Ok((socket, _))) => Ok(socket),
        Ok(Err(tungstenite::Error::Http(answer))) => Err(format!("the server answered {}", answer.status())),
        Ok(Err(error)) => Err(error.to_string()),
        Err(_) => Err("the server didn't answer".into()),
    }
}

/// Hands over what arrives until the connection ends. Pings are answered by reading.
async fn follow(
    socket: &mut Socket,
    silent_for: Duration,
    same_zone: impl Fn() -> bool,
    mut show: impl FnMut(Sent),
) -> Ended {
    loop {
        match timeout(silent_for, socket.next()).await {
            Ok(Some(Ok(Message::Close(why)))) => {
                return match why.map(|w| u16::from(w.code)) {
                    Some(4001 | 4002) => Ended::ForGood,
                    _ => Ended::Broken,
                };
            }
            Ok(Some(Ok(Message::Text(text)))) => match serde_json::from_str(&text) {
                Ok(sent) => show(sent),
                // A kind this version doesn't know.
                Err(error) => eprintln!("A message from the server wasn't understood: {error}"),
            },
            Ok(Some(Ok(_))) => {}
            Ok(Some(Err(_)) | None) | Err(_) => return Ended::Broken,
        }
        // The server works out the day with it, so it has to know.
        if !same_zone() {
            return Ended::Broken;
        }
    }
}

// ── The notification ─────────────────────────────────────────────────────

/// The name Windows knows our notifications by, and the scheme of the link each one carries.
/// Development has its own, or it would take over the installed app's.
fn windows_id(app: &AppHandle) -> String {
    let id = &app.config().identifier;
    if cfg!(debug_assertions) { format!("{id}.dev") } else { id.clone() }
}

fn show(app: &AppHandle, sent: Sent) {
    let (title, body, task) = match sent {
        Sent::Reminder { task_id, kind, title, body } => (title, body, Some(OpenedTask { id: task_id, kind })),
        Sent::Summary { title, body } => (title, body, None),
    };
    notify(app, &title, &body, &Opened { task });
}

pub fn say_expired(app: &AppHandle) {
    notify(app, "Your session ended", "Sign in again to get reminders and sync.", &Opened { task: None });
}

fn notify(app: &AppHandle, title: &str, body: &str, about: &Opened) {
    let id = windows_id(app);
    let shown = || -> windows::core::Result<()> {
        let content = XmlDocument::new()?;
        content.LoadXml(&HSTRING::from(content_of(title, body, &about.link(&id))))?;
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(&id))?
            .Show(&ToastNotification::CreateToastNotification(&content)?)
    };
    if let Err(error) = shown() {
        eprintln!("The notification didn't show: {error}");
    }
}

/// A click opens the link, which reaches us as a second launch (`opened_by`). So it also works
/// hours later, from the notification center, with the app closed or restarted since: a click
/// handler in the code would be gone.
fn content_of(title: &str, body: &str, link: &str) -> String {
    let [title, body, link] = [title, body, link].map(|text| {
        text.chars().filter(|c| !c.is_control()).fold(String::new(), |mut safe, c| {
            match c {
                '&' => safe.push_str("&amp;"),
                '<' => safe.push_str("&lt;"),
                '"' => safe.push_str("&quot;"),
                c => safe.push(c),
            }
            safe
        })
    });
    format!(
        r#"<toast activationType="protocol" launch="{link}"><visual><binding template="ToastGeneric"><text>{title}</text><text>{body}</text></binding></visual></toast>"#
    )
}

/// The notifications of an account that's no longer here (EDGE-CASES.md M8).
pub fn forget_shown(app: &AppHandle) {
    let _ = ToastNotificationManager::History().and_then(|h| h.ClearWithId(&HSTRING::from(windows_id(app))));
}

/// Tells Windows the name and icon our notifications carry, and that their links open this
/// program. The Start menu shortcut gives the first two as well, but only while it exists:
/// without either, Windows shows nothing and says nothing. `installer.nsh` undoes it.
pub fn register(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let icon = app.path().app_local_data_dir()?.join("notification.png");
    if !icon.exists() {
        std::fs::create_dir_all(icon.parent().ok_or("no folder")?)?;
        std::fs::write(&icon, include_bytes!("../icons/128x128.png"))?;
    }
    let id = windows_id(app);
    let name = app.config().product_name.as_deref().unwrap_or("NeoPlanner");
    let classes = CURRENT_USER.create(r"Software\Classes")?;
    let look = classes.create(format!(r"AppUserModelId\{id}"))?;
    look.set_string("DisplayName", name)?;
    look.set_string("IconUri", icon.to_string_lossy())?;
    let link = classes.create(&id)?;
    link.set_string("", format!("URL:{name}"))?;
    link.set_string("URL Protocol", "")?;
    link.create(r"shell\open\command")?
        .set_string("", format!(r#""{}" "%1""#, std::env::current_exe()?.display()))?;
    Ok(())
}

// ── What a click opens ───────────────────────────────────────────────────

/// Clicked, and not opened yet: the webview may still be loading.
#[derive(Default)]
pub struct Clicked(Mutex<Option<Opened>>);

/// None = just the day (the summary).
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Opened {
    task: Option<OpenedTask>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
struct OpenedTask {
    id: String,
    kind: Kind,
}

impl Opened {
    fn link(&self, scheme: &str) -> String {
        let Some(OpenedTask { id, kind }) = &self.task else { return format!("{scheme}:open") };
        let kind = if *kind == Kind::Start { "start" } else { "deadline" };
        Url::parse_with_params(&format!("{scheme}:open"), [("task", id.as_str()), ("kind", kind)])
            .map_or_else(|_| format!("{scheme}:open"), String::from)
    }

    fn from_link(link: &str, scheme: &str) -> Option<Self> {
        let url = Url::parse(link).ok().filter(|url| url.scheme() == scheme)?;
        let value = |name: &str| url.query_pairs().find(|(key, _)| key == name).map(|(_, value)| value.into_owned());
        let kind = if value("kind").as_deref() == Some("deadline") { Kind::Deadline } else { Kind::Start };
        Some(Self { task: value("task").map(|id| OpenedTask { id, kind }) })
    }
}

/// Keeps what the clicked notification was about, if that's what launched the app.
pub fn opened_by(app: &AppHandle, mut args: impl Iterator<Item = String>) {
    let scheme = windows_id(app);
    if let Some(about) = args.find_map(|arg| Opened::from_link(&arg, &scheme)) {
        *app.state::<Clicked>().0.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(about);
        let _ = app.emit(OPEN_EVENT, ());
    }
}

/// The webview takes it, once (`lib/open-reminder.ts`).
#[tauri::command]
pub fn reminder_clicked(clicked: State<'_, Clicked>) -> Option<Opened> {
    clicked.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).take()
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc;

    use futures_util::SinkExt;
    use tokio::net::TcpListener;
    use tokio_tungstenite::accept_hdr_async;
    use tokio_tungstenite::tungstenite::handshake::server::{Request, Response};
    use tokio_tungstenite::tungstenite::protocol::{CloseFrame, frame::coding::CloseCode};

    use super::*;

    const LONG: Duration = Duration::from_secs(5);

    /// Our server's end: takes one device, sends `messages`, then keeps quiet. Returns what
    /// `follow` said, what it showed, and the address and session the device came with.
    fn against(messages: Vec<Message>, silent_for: Duration, same_zone: bool) -> (Ended, Vec<Sent>, (String, String)) {
        tauri::async_runtime::block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let url = format!("http://{}", listener.local_addr().unwrap());
            let (asked, came_with) = mpsc::channel();
            let server = tokio::spawn(async move {
                let (stream, _) = listener.accept().await.unwrap();
                #[allow(clippy::result_large_err)]
                let look = |request: &Request, response: Response| {
                    let bearer = request.headers()[AUTHORIZATION].to_str().unwrap().to_owned();
                    asked.send((request.uri().to_string(), bearer)).unwrap();
                    Ok(response)
                };
                let mut socket = accept_hdr_async(stream, look).await.unwrap();
                for message in messages {
                    socket.send(message).await.unwrap();
                }
                sleep(LONG).await;
            });
            let mut socket = connect(&url, "abc", "Etc/GMT+5").await.unwrap();
            let mut shown = Vec::new();
            let ended = follow(&mut socket, silent_for, || same_zone, |sent| shown.push(sent)).await;
            server.abort();
            (ended, shown, came_with.recv().unwrap())
        })
    }

    fn close(code: u16) -> Message {
        Message::Close(Some(CloseFrame { code: CloseCode::from(code), reason: "".into() }))
    }

    #[test]
    fn shows_what_the_server_sends_until_the_session_ends() {
        let messages = vec![
            Message::text(r#"{"type":"reminder","key":"k","kind":"start","taskId":"t1","title":"Gym","body":"Starts 18:00"}"#),
            Message::Ping("".into()),
            Message::text(r#"{"type":"something new"}"#),
            Message::text(r#"{"type":"summary","key":"k","day":"2026-12-16","title":"Today","body":"6 tasks"}"#),
            close(4001),
        ];
        let (ended, shown, (asked, bearer)) = against(messages, LONG, true);
        assert_eq!(ended, Ended::ForGood);
        assert_eq!(
            shown,
            [
                Sent::Reminder { task_id: "t1".into(), kind: Kind::Start, title: "Gym".into(), body: "Starts 18:00".into() },
                Sent::Summary { title: "Today".into(), body: "6 tasks".into() },
            ]
        );
        assert_eq!((asked.as_str(), bearer.as_str()), ("/api/devices/connect?timeZone=Etc%2FGMT%2B5", "Bearer abc"));
    }

    #[test]
    fn connects_again_only_when_it_should() {
        assert_eq!(against(vec![close(4002)], LONG, true).0, Ended::ForGood);
        assert_eq!(against(vec![close(1012)], LONG, true).0, Ended::Broken);
        // The PC changed its time zone: noticed at the next ping.
        assert_eq!(against(vec![Message::Ping("".into())], LONG, false).0, Ended::Broken);
        // Nothing heard for too long.
        assert_eq!(against(vec![], Duration::from_millis(200), true).0, Ended::Broken);
    }

    #[test]
    fn a_link_opens_what_the_notification_was_about() {
        let deadline = Opened { task: Some(OpenedTask { id: "t 1&x".into(), kind: Kind::Deadline }) };
        let summary = Opened { task: None };
        for about in [&deadline, &summary] {
            assert_eq!(Opened::from_link(&about.link("com.neo.planner"), "com.neo.planner").as_ref(), Some(about));
        }
        for other in ["--autostart", r"C:\NeoPlanner.exe", "com.neo.planner.trial:open", "https://example.com/?task=1"] {
            assert_eq!(Opened::from_link(other, "com.neo.planner"), None, "{other}");
        }
        // The shape the webview reads.
        assert_eq!(serde_json::to_string(&deadline).unwrap(), r#"{"task":{"id":"t 1&x","kind":"deadline"}}"#);
    }

    #[test]
    fn any_title_makes_a_valid_notification() {
        let content = XmlDocument::new().unwrap();
        let text = content_of("Fish & chips <3 \"now\"\u{7}", "Starts 18:00 · ñ 🐟", "a:open?task=1&kind=start");
        content.LoadXml(&HSTRING::from(text)).unwrap();
        assert_eq!(content.InnerText().unwrap().to_string(), "Fish & chips <3 \"now\"Starts 18:00 · ñ 🐟");
    }
}
