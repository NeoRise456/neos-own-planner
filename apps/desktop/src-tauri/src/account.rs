//! The account's session on this PC (PLAN.md §7 "Accounts", step 7.4).
//!
//! The session token stays on this side: it lives in the Windows credential store and in
//! memory, and only goes to our own server. The webview gets the user's id and name.
//! What a session *means* (whose data this is, when to upload it) is decided in
//! `packages/app/src/account-steps.ts`; this file only signs in, signs out and keeps the token.
use std::sync::Mutex;
use std::time::Duration;

use powersync::PowerSyncDatabase;
use reqwest::header::HeaderMap;
use reqwest::{RequestBuilder, StatusCode, redirect};
use serde::{Deserialize, Serialize};
use serde_json::Value;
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
            // Our server never sends anyone elsewhere; a public Wi-Fi does, and would get the password.
            .redirect(redirect::Policy::custom(|attempt| attempt.error("Sent to another page.")))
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

/// What our server answered.
pub struct Answer {
    pub status: StatusCode,
    headers: HeaderMap,
    /// None when it wasn't JSON (a proxy's page).
    pub body: Option<Value>,
}

impl Answer {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name)?.to_str().ok()
    }
}

/// Sends a request to our server; the error says why there's no answer from it.
///
/// Our server always answers in JSON. Something else did when it isn't: a public Wi-Fi asking to
/// accept its page first, which is having no connection, whatever its status says. Only these are
/// worth believing from the proxy in front of our server: too large, too many tries, and down.
pub async fn ask(request: RequestBuilder) -> Result<Answer, String> {
    let response = request.send().await.map_err(|e| e.to_string())?;
    let (status, headers) = (response.status(), response.headers().clone());
    let body = response.json().await.ok();
    let from_proxy = status.is_server_error()
        || matches!(status, StatusCode::PAYLOAD_TOO_LARGE | StatusCode::TOO_MANY_REQUESTS);
    if body.is_none() && !from_proxy {
        return Err(format!("Something else answered instead of the server ({}).", status.as_u16()));
    }
    Ok(Answer { status, headers, body })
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
    let session = match sign_in(&account.http, API_URL, &username, &password).await {
        Ok(session) => session,
        Err(refused) => return Ok(refused),
    };
    let user = session.user.clone();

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

async fn sign_in(http: &reqwest::Client, api_url: &str, username: &str, password: &str) -> Result<Session, SignIn> {
    let request = http
        .post(format!("{api_url}/api/auth/sign-in/username"))
        .json(&serde_json::json!({ "username": username, "password": password }));
    let answer = ask(request).await.map_err(|_| SignIn::Unreachable)?;
    if let Some(refused) = refusal(answer.status, answer.header("x-retry-after")) {
        return Err(refused);
    }

    #[derive(Deserialize)]
    struct Body {
        user: User,
    }
    let token = answer.header("set-auth-token").map(str::to_owned);
    match (token, answer.body.map(serde_json::from_value)) {
        (Some(token), Some(Ok(Body { user }))) => Ok(Session { user, token }),
        _ => Err(SignIn::Unknown { message: "The server's answer wasn't understood.".into() }),
    }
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

/// Why a sign-in was refused, from the answer's status; None = it wasn't.
fn refusal(status: StatusCode, retry_after: Option<&str>) -> Option<SignIn> {
    Some(match status {
        s if s.is_success() => return None,
        // 422 = a username the server would never have: the same to whoever typed it.
        StatusCode::UNAUTHORIZED | StatusCode::UNPROCESSABLE_ENTITY => SignIn::WrongCredentials,
        StatusCode::TOO_MANY_REQUESTS => SignIn::RateLimited {
            retry_after_seconds: retry_after.and_then(|s| s.trim().parse().ok()).unwrap_or(DEFAULT_RETRY_AFTER),
        },
        // The proxy answers, our server doesn't. 511 = a public Wi-Fi that wants its page accepted.
        StatusCode::BAD_GATEWAY
        | StatusCode::SERVICE_UNAVAILABLE
        | StatusCode::GATEWAY_TIMEOUT
        | StatusCode::NETWORK_AUTHENTICATION_REQUIRED => SignIn::Unreachable,
        s => SignIn::Unknown { message: format!("The server answered with an error ({}).", s.as_u16()) },
    })
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread::JoinHandle;

    use super::*;

    fn refused(code: u16, retry_after: Option<&str>) -> Option<SignIn> {
        refusal(StatusCode::from_u16(code).unwrap(), retry_after)
    }

    #[test]
    fn says_why_a_sign_in_was_refused() {
        assert_eq!(refused(200, None), None);
        assert_eq!(refused(401, None), Some(SignIn::WrongCredentials));
        assert_eq!(refused(422, None), Some(SignIn::WrongCredentials));
        assert_eq!(refused(502, None), Some(SignIn::Unreachable));
        assert_eq!(refused(511, None), Some(SignIn::Unreachable));
        assert!(matches!(refused(500, None), Some(SignIn::Unknown { .. })));
    }

    #[test]
    fn waits_as_long_as_the_server_says() {
        assert_eq!(refused(429, Some("17")), Some(SignIn::RateLimited { retry_after_seconds: 17 }));
        assert_eq!(refused(429, None), Some(SignIn::RateLimited { retry_after_seconds: 60 }));
        assert_eq!(refused(429, Some("soon")), Some(SignIn::RateLimited { retry_after_seconds: 60 }));
    }

    /// Answers one request with `head` and `body` as they are, and says what it was asked.
    fn answering(head: &str, body: &str) -> (String, JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let answer = format!("HTTP/1.1 {head}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        let asked = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut asked = Vec::new();
            let mut part = [0; 4096];
            while !String::from_utf8_lossy(&asked).contains("secret") {
                match stream.read(&mut part).unwrap() {
                    0 => break,
                    n => asked.extend(&part[..n]),
                }
            }
            stream.write_all(answer.as_bytes()).unwrap();
            String::from_utf8_lossy(&asked).into_owned()
        });
        (url, asked)
    }

    fn try_sign_in(head: &str, body: &str) -> Result<Session, SignIn> {
        let (url, asked) = answering(head, body);
        let answer = tauri::async_runtime::block_on(sign_in(&Account::new().http, &url, "invented", "secret"));
        assert!(asked.join().unwrap().starts_with("POST /api/auth/sign-in/username"));
        answer
    }

    /// EDGE-CASES-MOBILE.md P66.
    #[test]
    fn a_public_wifi_page_is_not_our_server() {
        let page = "<!doctype html><title>Welcome</title>";
        for status in ["200 OK", "401 Unauthorized", "403 Forbidden", "409 Conflict", "511 Network Authentication Required"] {
            assert_eq!(try_sign_in(status, page).err(), Some(SignIn::Unreachable), "{status}");
        }
        // What uploads and sync tokens go by: with no answer, the session isn't ended.
        let (url, asked) = answering("401 Unauthorized", page);
        let request = Account::new().http.get(url).header("x-any", "secret");
        assert!(tauri::async_runtime::block_on(ask(request)).is_err());
        asked.join().unwrap();
    }

    #[test]
    fn our_server_is_believed() {
        let session = try_sign_in("200 OK\r\nset-auth-token: abc", r#"{"user":{"id":"u1","username":"invented"}}"#);
        let session = session.unwrap_or_else(|refused| panic!("{refused:?}"));
        assert_eq!((session.user.id.as_str(), session.token.as_str()), ("u1", "abc"));
        assert_eq!(try_sign_in("401 Unauthorized", "{}").err(), Some(SignIn::WrongCredentials));
        assert!(matches!(try_sign_in("200 OK", "{}").err(), Some(SignIn::Unknown { .. })));
        // The proxy's own pages.
        assert_eq!(try_sign_in("502 Bad Gateway", "<html>").err(), Some(SignIn::Unreachable));
        let busy = try_sign_in("429 Too Many Requests\r\nx-retry-after: 9", "slow down").err();
        assert_eq!(busy, Some(SignIn::RateLimited { retry_after_seconds: 9 }));
    }

    #[test]
    fn the_password_does_not_follow_a_redirect() {
        let elsewhere = TcpListener::bind("127.0.0.1:0").unwrap();
        elsewhere.set_nonblocking(true).unwrap();
        let to = elsewhere.local_addr().unwrap();
        // 307 repeats the request as it was, password included.
        let answer = try_sign_in(&format!("307 Temporary Redirect\r\nLocation: http://{to}/"), "");
        assert_eq!(answer.err(), Some(SignIn::Unreachable));
        assert!(elsewhere.accept().is_err(), "nobody else was asked");
    }

    #[test]
    fn answers_in_the_shape_the_webview_reads() {
        let json = serde_json::to_string(&SignIn::RateLimited { retry_after_seconds: 5 }).unwrap();
        assert_eq!(json, r#"{"result":"rate-limited","retryAfterSeconds":5}"#);
    }
}
