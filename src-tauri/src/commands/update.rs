use crate::modules::linux_updater::{self, UpdateRuntimeInfo};
use crate::modules::logger;
use crate::modules::update_checker::{
    self, ReleaseHistoryItem, ReleaseNotes, UpdateSettings, VersionJumpInfo,
};
use std::time::Instant;

#[derive(serde::Deserialize, serde::Serialize)]
pub struct MultiRelayRelease {
    #[serde(rename(deserialize = "tag_name"))]
    tag: String,
    body: Option<String>,
    #[serde(skip_serializing)]
    prerelease: bool,
    #[serde(skip_serializing)]
    draft: bool,
}

/// Fetch the tag and notes together so they always refer to the same stable release.
/// Never use relay credentials or accept a URL from the webview.
#[tauri::command]
pub async fn check_multi_relay_release() -> Result<MultiRelayRelease, &'static str> {
    if !crate::modules::config::get_user_config().external_network_enabled {
        return Err("offline");
    }

    let response = reqwest::Client::builder()
        .user_agent(concat!("Cockpit-Tools-Multi-Relay/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "network")?
        .get("https://api.github.com/repos/ruizhiwang647-coder/Cockpit-Tools-Multi-Relay/releases/latest")
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .map_err(|_| "network")?;
    match response.status().as_u16() {
        200 => {}
        404 => return Err("missing"),
        403 | 429 => return Err("limited"),
        _ => return Err("network"),
    }
    let release: MultiRelayRelease = response.json().await.map_err(|_| "invalid")?;
    if release.prerelease || release.draft {
        return Err("invalid");
    }
    Ok(release)
}

const RELEASE_ASSETS: &str =
    "https://github.com/ruizhiwang647-coder/Cockpit-Tools-Multi-Relay/releases/download";
type VerifiedInstaller = (tauri_plugin_updater::Update, Vec<u8>);
static PENDING: tokio::sync::Mutex<Option<VerifiedInstaller>> = tokio::sync::Mutex::const_new(None);
static CANCEL_DOWNLOAD: std::sync::LazyLock<tokio::sync::watch::Sender<()>> =
    std::sync::LazyLock::new(|| tokio::sync::watch::channel(()).0);

#[tauri::command]
pub async fn cancel_multi_relay_update() {
    // Wake the single active download and wait for it to relinquish the
    // installer slot before acknowledging cancellation to the UI.
    CANCEL_DOWNLOAD.send_replace(());
    PENDING.lock().await.take();
}

#[derive(Clone, serde::Serialize)]
pub struct DownloadProgress {
    received: u64,
    total: Option<u64>,
    verifying: bool,
}

fn stable_version(version: &str) -> bool {
    version.split('.').count() == 3
        && version.split('.').all(|part| {
            (1..=9).contains(&part.len())
                && (part.len() == 1 || !part.starts_with('0'))
                && part.bytes().all(|b| b.is_ascii_digit())
        })
}

// The updater verifies both the bytes and the trusted comment. Bind the latter
// to the displayed version as well, so an older signed installer cannot be reused.
fn matches_signed_version(encoded: &str, version: &str) -> bool {
    use base64::Engine;
    let Ok(decoded) = base64::engine::general_purpose::STANDARD.decode(encoded) else {
        return false;
    };
    let Ok(text) = std::str::from_utf8(&decoded) else {
        return false;
    };
    let Ok(signature) = minisign_verify::Signature::decode(text) else {
        return false;
    };
    let mut versions = signature
        .trusted_comment()
        .split('\t')
        .filter_map(|field| field.strip_prefix("version:"));
    versions.next() == Some(version) && versions.next().is_none()
}

#[tauri::command]
pub async fn download_multi_relay_update(
    app: tauri::AppHandle,
    version: String,
    on_progress: tauri::ipc::Channel<DownloadProgress>,
) -> Result<(), &'static str> {
    if !crate::modules::config::get_user_config().external_network_enabled {
        return Err("offline");
    }
    if !cfg!(all(windows, target_arch = "x86_64")) || !stable_version(&version) {
        return Err("noPackage");
    }
    let mut cancelled = CANCEL_DOWNLOAD.subscribe();
    let mut pending = PENDING.try_lock().map_err(|_| "busy")?;
    if let Some((update, _)) = pending.as_ref() {
        if update.version == version {
            return Ok(());
        }
    }
    *pending = None;
    tokio::select! {
        biased;
        _ = cancelled.changed() => Err("cancelled"),
        result = fetch_verified_installer(app, version, on_progress) => {
            *pending = Some(result?);
            Ok(())
        }
    }
}

async fn fetch_verified_installer(
    app: tauri::AppHandle,
    version: String,
    on_progress: tauri::ipc::Channel<DownloadProgress>,
) -> Result<VerifiedInstaller, &'static str> {
    use tauri_plugin_updater::{Error, UpdaterExt};
    let base = format!("{RELEASE_ASSETS}/v{version}");
    let manifest = format!("{base}/latest.json").parse().map_err(|_| "noPackage")?;
    let updater = app
        .updater_builder()
        .endpoints(vec![manifest])
        .map_err(|_| "noPackage")?
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|_| "noPackage")?;
    // The default Tauri comparator only accepts versions newer than this app.
    let mut update = updater
        .check()
        .await
        .map_err(|e| match e {
            Error::Reqwest(_) | Error::Network(_) => "network",
            _ => "noPackage",
        })?
        .ok_or("noPackage")?;
    let expected = format!("{base}/Cockpit-Tools-Multi-Relay-{version}-x64-setup.exe");
    if update.version != version || update.download_url.as_str() != expected {
        return Err("unverified");
    }
    let mut received = 0u64;
    let mut last = 0u64;
    update.timeout = Some(std::time::Duration::from_secs(240));
    let bytes = update
        .download(
            |chunk, total| {
                received += chunk as u64;
                if last == 0 || received - last >= 256 * 1024 || total == Some(received) {
                    last = received;
                    let _ = on_progress.send(DownloadProgress { received, total, verifying: false });
                }
            },
            || {
                let _ = on_progress.send(DownloadProgress { received: 0, total: None, verifying: true });
            },
        )
        .await
        .map_err(|e| match e {
            Error::Minisign(_) | Error::Base64(_) | Error::SignatureUtf8(_) => "unverified",
            _ => "network",
        })?;
    if !matches_signed_version(&update.signature, &version) {
        return Err("unverified");
    }
    Ok((update, bytes))
}

#[tauri::command]
pub async fn install_multi_relay_update(version: String) -> Result<(), &'static str> {
    use crate::modules::codex_local_access;
    let mut pending = PENDING.try_lock().map_err(|_| "busy")?;
    let (update, bytes) = pending.as_ref().ok_or("noPackage")?;
    if update.version != version {
        return Err("unverified");
    }
    if Box::pin(codex_local_access::prepare_local_access_gateway_for_restart()).await.is_err()
        || update.install(bytes).is_err()
    {
        pending.take();
        let _ = Box::pin(codex_local_access::resume_local_access_after_failed_update()).await;
        return Err("installFailed");
    }
    Ok(())
}

/// Check if we should check for updates (based on interval settings)
#[tauri::command]
pub fn should_check_updates() -> Result<bool, String> {
    // #1104: respect external-network kill switch for auto update probes.
    if !crate::modules::config::get_user_config().external_network_enabled {
        return Ok(false);
    }
    let settings = update_checker::load_update_settings()?;
    Ok(update_checker::should_check_for_updates(&settings))
}

/// Update the last check time
#[tauri::command]
pub fn update_last_check_time() -> Result<(), String> {
    let started = Instant::now();
    let result = update_checker::update_last_check_time();
    match &result {
        Ok(_) => logger::log_info(&format!(
            "[StartupPerf][UpdaterCommand] update_last_check_time completed in {}ms",
            started.elapsed().as_millis()
        )),
        Err(err) => logger::log_error(&format!(
            "[StartupPerf][UpdaterCommand] update_last_check_time failed in {}ms: {}",
            started.elapsed().as_millis(),
            err
        )),
    }
    result
}

/// Get update settings
#[tauri::command]
pub fn get_update_settings() -> Result<UpdateSettings, String> {
    let started = Instant::now();
    let result = update_checker::load_update_settings();
    match &result {
        Ok(settings) => logger::log_info(&format!(
            "[StartupPerf][UpdaterCommand] get_update_settings completed in {}ms: auto_check={}, auto_install={}, last_check_time={}",
            started.elapsed().as_millis(),
            settings.auto_check,
            settings.auto_install,
            settings.last_check_time
        )),
        Err(err) => logger::log_error(&format!(
            "[StartupPerf][UpdaterCommand] get_update_settings failed in {}ms: {}",
            started.elapsed().as_millis(),
            err
        )),
    }
    result
}

/// Patch only the updater fields changed by the caller.
#[tauri::command]
pub fn patch_update_settings(
    auto_check: Option<bool>,
    check_interval_hours: Option<u64>,
    auto_install: Option<bool>,
    last_run_version: Option<String>,
    remind_on_update: Option<bool>,
    skipped_version: Option<String>,
) -> Result<UpdateSettings, String> {
    update_checker::patch_update_settings(move |settings| {
        if let Some(value) = auto_check {
            settings.auto_check = value;
        }
        if let Some(value) = check_interval_hours {
            settings.check_interval_hours = value;
        }
        if let Some(value) = auto_install {
            settings.auto_install = value;
        }
        if let Some(value) = last_run_version {
            settings.last_run_version = value;
        }
        if let Some(value) = remind_on_update {
            settings.remind_on_update = value;
        }
        if let Some(value) = skipped_version {
            settings.skipped_version = value;
        }
    })
}

/// Check if a version jump occurred (for post-update changelog display)
#[tauri::command]
pub fn check_version_jump() -> Result<Option<VersionJumpInfo>, String> {
    let started = Instant::now();
    let result = update_checker::check_version_jump();
    match &result {
        Ok(Some(info)) => logger::log_info(&format!(
            "[StartupPerf][UpdaterCommand] check_version_jump hit in {}ms: {} -> {}",
            started.elapsed().as_millis(),
            info.previous_version,
            info.current_version
        )),
        Ok(None) => logger::log_info(&format!(
            "[StartupPerf][UpdaterCommand] check_version_jump completed in {}ms: no jump",
            started.elapsed().as_millis()
        )),
        Err(err) => logger::log_error(&format!(
            "[StartupPerf][UpdaterCommand] check_version_jump failed in {}ms: {}",
            started.elapsed().as_millis(),
            err
        )),
    }
    result
}

/// Read the changelog bundled with the application.
#[tauri::command]
pub async fn get_release_history(
    locale: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<ReleaseHistoryItem>, String> {
    tokio::task::spawn_blocking(move || {
        update_checker::get_local_release_history(locale.as_deref(), limit)
    })
    .await
    .map_err(|error| error.to_string())
}

/// Return bundled notes immediately while installation-time notes are read separately.
#[tauri::command]
pub async fn get_bundled_release_notes(version: String) -> Result<ReleaseNotes, String> {
    tokio::task::spawn_blocking(move || update_checker::get_bundled_release_notes(&version))
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn get_pending_release_notes(version: String) -> Result<Option<ReleaseNotes>, String> {
    tokio::time::timeout(
        std::time::Duration::from_secs(3),
        tokio::task::spawn_blocking(move || update_checker::get_pending_release_notes(&version)),
    )
    .await
    .map_err(|_| "Local update notes read timed out".to_string())?
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn save_pending_update_notes(
    version: String,
    release_notes: String,
    release_notes_zh: String,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        update_checker::save_pending_update_notes(version, release_notes, release_notes_zh)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Write updater lifecycle logs from frontend into app.log
#[tauri::command]
pub fn update_log(level: String, message: String) -> Result<(), String> {
    let level = level.trim().to_lowercase();
    let message = message.trim();
    if message.is_empty() {
        return Ok(());
    }

    let text = format!("[Updater] {}", message);
    match level.as_str() {
        "error" => logger::log_error(&text),
        "warn" | "warning" => logger::log_warn(&text),
        _ => logger::log_info(&text),
    }

    Ok(())
}

#[tauri::command]
pub fn get_update_runtime_info() -> Result<UpdateRuntimeInfo, String> {
    Ok(linux_updater::get_update_runtime_info())
}

#[tauri::command]
pub async fn install_linux_update(
    app: tauri::AppHandle,
    expected_version: Option<String>,
) -> Result<(), String> {
    linux_updater::install_linux_update(app, expected_version).await
}

// Opening the app bundle through LaunchServices after the old process exits
// keeps the new app out of the old registration's subtree.
#[cfg(target_os = "macos")]
const MACOS_UPDATE_RELAUNCH: &str = r#"
bundle="$1"
shift
while IFS= read -r line; do :; done
if [ "$#" -eq 0 ]; then
    exec /usr/bin/open -n -a "$bundle"
fi
exec /usr/bin/open -n -a "$bundle" --args "$@"
"#;

#[cfg(target_os = "macos")]
fn macos_update_bundle(executable: &std::path::Path) -> Option<&std::path::Path> {
    let macos = executable.parent()?;
    let contents = macos.parent()?;
    let bundle = contents.parent()?;
    (macos.file_name()? == "MacOS" && contents.file_name()? == "Contents"
        && bundle.extension()? == "app")
        .then_some(bundle)
}

#[tauri::command]
pub fn relaunch_after_update(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use std::process::{ChildStdin, Command, Stdio};
        use std::sync::Mutex;
        use tauri::Manager;

        // Holding the writer until this process exits is more reliable than
        // sleeping or checking whether a PID still exists.
        static RELAUNCH_PIPE: Mutex<Option<ChildStdin>> = Mutex::new(None);
        let env = app.env();
        let exe = tauri::process::current_binary(&env).map_err(|error| error.to_string())?;
        if let Some(bundle) = macos_update_bundle(&exe) {
            let mut pipe = RELAUNCH_PIPE.lock().map_err(|error| error.to_string())?;
            if pipe.is_some() {
                return Ok(());
            }
            let spawn_guard = crate::modules::app_lifecycle::acquire_process_spawn_guard(
                "macOS 更新重启",
            ).map_err(|error| error.to_string())?;
            let mut child = Command::new("/bin/sh")
                .args(["-c", MACOS_UPDATE_RELAUNCH, "cockpit-update-relaunch"])
                .arg(bundle)
                .args(env.args_os.iter().skip(1))
                .env_remove("__CFBundleIdentifier")
                .env_remove("XPC_SERVICE_NAME")
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .spawn()
                .map_err(|error| format!("无法安排 macOS 更新重启: {error}"))?;
            *pipe = child.stdin.take();
            drop(spawn_guard);
            drop(pipe);
            crate::modules::floating_card_window::request_app_exit();
            app.exit(0);
            return Ok(());
        }
    }

    app.request_restart();
    Ok(())
}
