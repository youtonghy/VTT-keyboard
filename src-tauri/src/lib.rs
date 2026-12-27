mod aliyun_realtime;
mod audio_processing;
mod context_capture;
#[cfg(target_os = "linux")]
mod linux_input;
mod openai;
mod paste;
mod permissions;
mod privacy;
mod processing;
mod recorder;
mod sensevoice;
mod settings;
mod status_native;
mod transcription;
mod transcription_dispatcher;
mod triggers;
mod updater;
mod util;
mod volcengine;
#[cfg(target_os = "linux")]
mod wayland_shortcuts;

use context_capture::CapturedContext;
use permissions::MacosPermissionStatus;
use recorder::{
    AudioInputDevice, AudioInputTestResult, MicrophonePermissionStatus, RecorderService,
};
use sensevoice::{SenseVoiceManager, SenseVoiceStatus};
use settings::{
    ContextCaptureMode, SenseVoiceSettings, Settings, SettingsStore, SmartContextSettings,
    TextProcessingProvider, TextSettings, TranscriptionHistoryItem, TranscriptionProvider,
};
use std::fs;
use std::sync::Mutex;
use tauri::menu::{MenuBuilder, MenuItem, MenuItemBuilder};
use tauri::tray::{TrayIcon, TrayIconBuilder};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent, Wry};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};
use transcription_dispatcher::TranscriptionDispatcher;
use updater::UpdateManager;

macro_rules! dev_eprintln {
    ($($arg:tt)*) => {
        #[cfg(debug_assertions)]
        {
            eprintln!($($arg)*);
        }
    };
}

#[derive(Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrayLabels {
    show_settings: String,
    quit: String,
}

#[derive(Default)]
struct TrayState {
    tray: Option<TrayIcon<Wry>>,
    show_item: Option<MenuItem<Wry>>,
    quit_item: Option<MenuItem<Wry>>,
}

pub(crate) struct AppState {
    recorder: RecorderService,
    /// 当前录音对应的流式识别会话（仅在使用已加载的流式本地模型时存在）
    streaming_session: Mutex<Option<sensevoice::streaming::StreamingSession>>,
    /// 录音开始时异步启动的屏幕上下文采集句柄
    pending_context_capture: Mutex<Option<context_capture::ContextCaptureHandle>>,
    transcription_dispatcher: TranscriptionDispatcher,
    settings_store: SettingsStore,
    sensevoice_manager: Mutex<SenseVoiceManager>,
    tray_state: Mutex<TrayState>,
    updater_manager: Mutex<UpdateManager>,
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> Result<Settings, String> {
    state.settings_store.load().map_err(|err| err.to_string())
}

#[tauri::command]
fn update_settings(
    app: tauri::AppHandle,
    state: State<AppState>,
    settings: Settings,
) -> Result<Settings, String> {
    let previous = state.settings_store.load().map_err(|err| err.to_string())?;
    let previous_local_model = previous.sensevoice.local_model.clone();

    let persisted = state
        .settings_store
        .save_user_settings(&settings)
        .map_err(|err| err.to_string())?;

    apply_macos_dock_visibility(&app, persisted.startup.hide_dock_icon)?;
    updater::handle_settings_changed(app.clone(), state.settings_store.clone());

    maybe_restart_local_runtime_if_switched(
        &app,
        &state,
        &previous_local_model,
        &persisted.sensevoice.local_model,
    )?;

    Ok(persisted)
}

#[cfg(target_os = "macos")]
fn apply_macos_dock_visibility(app: &tauri::AppHandle, hide_dock_icon: bool) -> Result<(), String> {
    app.set_dock_visibility(!hide_dock_icon)
        .map_err(|err| err.to_string())
}

#[cfg(not(target_os = "macos"))]
fn apply_macos_dock_visibility(
    _app: &tauri::AppHandle,
    _hide_dock_icon: bool,
) -> Result<(), String> {
    Ok(())
}

/// 从文本处理 API 基础地址拉取可用模型列表，供前端模型输入框展示下拉选项。
#[tauri::command]
async fn list_text_models(
    state: State<'_, AppState>,
    provider: TextProcessingProvider,
    api_base: String,
    api_key: String,
) -> Result<Vec<String>, String> {
    let settings = state.settings_store.load().map_err(|err| err.to_string())?;
    privacy::ensure_url_allowed(&settings.privacy, &api_base, "模型列表")
        .map_err(|err| err.to_string())?;
    let text_settings = TextSettings {
        api_base,
        api_key,
        ..TextSettings::default()
    };
    tauri::async_runtime::spawn_blocking(move || {
        openai::list_text_models(provider, &text_settings)
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}

#[tauri::command]
fn get_sensevoice_settings(state: State<AppState>) -> Result<SenseVoiceSettings, String> {
    state
        .settings_store
        .load_sensevoice()
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn update_sensevoice_settings(
    app: tauri::AppHandle,
    state: State<AppState>,
    sensevoice: SenseVoiceSettings,
) -> Result<(), String> {
    let previous = state
        .settings_store
        .load_sensevoice()
        .map_err(|err| err.to_string())?;
    let previous_local_model = previous.local_model.clone();

    state
        .settings_store
        .save_sensevoice_editable(&sensevoice)
        .map_err(|err| err.to_string())?;

    maybe_restart_local_runtime_if_switched(
        &app,
        &state,
        &previous_local_model,
        &sensevoice.local_model,
    )
}

fn maybe_restart_local_runtime_if_switched(
    app: &tauri::AppHandle,
    state: &State<AppState>,
    previous_local_model: &str,
    next_local_model: &str,
) -> Result<(), String> {
    if sensevoice::model::normalize_local_model(previous_local_model)
        == sensevoice::model::normalize_local_model(next_local_model)
    {
        return Ok(());
    }

    let mut manager = state
        .sensevoice_manager
        .lock()
        .map_err(|_| "failed to lock SenseVoice manager".to_string())?;

    if !manager.has_running_runtime() {
        return Ok(());
    }

    manager
        .stop_service(app, &state.settings_store)
        .map_err(|err| err.to_string())?;
    // 新模型文件尚未下载时不再自动加载，交由 UI 引导用户下载
    if !sensevoice::selected_model_ready(app, &state.settings_store) {
        return Ok(());
    }
    manager
        .start_service_async(app, &state.settings_store)
        .map_err(|err| err.to_string())?;
    Ok(())
}

#[tauri::command]
fn export_settings(state: State<AppState>, path: String) -> Result<(), String> {
    let settings = state.settings_store.load().map_err(|err| err.to_string())?;
    let data = serde_json::to_string_pretty(&settings).map_err(|err| err.to_string())?;
    fs::write(path, data).map_err(|err| err.to_string())?;
    Ok(())
}

#[tauri::command]
fn import_settings(state: State<AppState>, path: String) -> Result<Settings, String> {
    let data = fs::read_to_string(path).map_err(|err| err.to_string())?;
    let settings: Settings = serde_json::from_str(&data).map_err(|err| err.to_string())?;
    let persisted = state
        .settings_store
        .save_user_settings(&settings)
        .map_err(|err| err.to_string())?;
    Ok(persisted)
}

#[tauri::command]
fn start_recording(state: State<AppState>) -> Result<(), String> {
    let settings = state.settings_store.load().map_err(|err| err.to_string())?;
    let input_device_name = if settings.recording.input_device_name.trim().is_empty() {
        None
    } else {
        Some(settings.recording.input_device_name.clone())
    };
    let mut session_slot = state
        .streaming_session
        .lock()
        .map_err(|_| "流式识别状态不可用".to_string())?;
    // 已有会话说明录音仍在进行（重复触发开始），保持原会话不变
    let (tap, session) = if session_slot.is_some() {
        (None, None)
    } else {
        match sensevoice::streaming::try_start(&settings) {
            Some((tap, session)) => (Some(tap), Some(session)),
            None => (None, None),
        }
    };
    sensevoice::native_runtime::keep_warm_async(&settings);
    let should_capture_context = settings.text_processing.smart_context.enabled
        && settings
            .triggers
            .iter()
            .any(|card| card.enabled && card.uses_smart_context());
    let context_handle = if should_capture_context {
        Some(context_capture::start_async_capture(
            settings.text_processing.smart_context.clone(),
        ))
    } else {
        None
    };
    state
        .recorder
        .start(input_device_name, tap)
        .map_err(|err| err.to_string())?;
    if session.is_some() {
        *session_slot = session;
    }
    if let Ok(mut pending) = state.pending_context_capture.lock() {
        *pending = context_handle;
    }
    processing::emit_status("recording");
    Ok(())
}

#[tauri::command]
async fn capture_context_preview(
    state: State<'_, AppState>,
    delay_ms: Option<u64>,
    capture_mode: Option<ContextCaptureMode>,
    max_context_chars: Option<u32>,
    excluded_apps: Option<Vec<String>>,
) -> Result<CapturedContext, String> {
    let mut smart_context = state
        .settings_store
        .load()
        .map(|s| s.text_processing.smart_context)
        .unwrap_or_else(|_| SmartContextSettings::default());
    if let Some(mode) = capture_mode {
        smart_context.capture_mode = mode;
    }
    if let Some(chars) = max_context_chars {
        smart_context.max_context_chars = chars.clamp(300, 4000);
    }
    if let Some(apps) = excluded_apps {
        smart_context.excluded_apps = apps;
    }
    let delay = delay_ms.unwrap_or(0).min(10_000);
    tauri::async_runtime::spawn_blocking(move || {
        if delay > 0 {
            std::thread::sleep(std::time::Duration::from_millis(delay));
        }
        context_capture::capture_context_blocking(&smart_context)
    })
    .await
    .map_err(|err| err.to_string())
}

#[tauri::command]
fn list_audio_input_devices() -> Result<Vec<AudioInputDevice>, String> {
    recorder::list_input_devices().map_err(|err| err.to_string())
}

#[tauri::command]
fn get_microphone_permission_status() -> MicrophonePermissionStatus {
    recorder::microphone_permission_status()
}

#[tauri::command]
fn request_microphone_permission() -> MicrophonePermissionStatus {
    recorder::request_microphone_permission()
}

#[tauri::command]
fn get_macos_permission_status() -> MacosPermissionStatus {
    permissions::macos_permission_status()
}

#[tauri::command]
async fn request_macos_permission(
    permission_id: String,
    guide_copy: Option<permissions::PermissionGuideCopy>,
    open_guide_always: Option<bool>,
) -> Result<MacosPermissionStatus, String> {
    let open_always = open_guide_always.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        permissions::request_macos_permission(&permission_id, guide_copy, open_always)
    })
    .await
    .map_err(|err| format!("请求权限任务异常: {err}"))
}

#[tauri::command]
fn dismiss_macos_permission_guide() {
    permissions::dismiss_permission_guide();
}

#[tauri::command]
fn test_audio_input_device(
    input_device_name: String,
    duration_ms: Option<u64>,
) -> Result<AudioInputTestResult, String> {
    let selected = input_device_name
        .trim()
        .is_empty()
        .then_some(None)
        .unwrap_or(Some(input_device_name.as_str()));
    recorder::test_input_device(selected, duration_ms.unwrap_or(200)).map_err(|err| err.to_string())
}

#[tauri::command]
fn stop_recording(state: State<AppState>) -> Result<(), String> {
    let streaming = take_streaming_session(&state);
    if let Some(session) = streaming.as_ref() {
        session.mark_stopped();
    }
    let audio = state.recorder.stop().map_err(|err| err.to_string())?;
    let captured_context = take_pending_context_capture(&state)
        .and_then(context_capture::ContextCaptureHandle::wait_or_skip);
    processing::emit_status("transcribing");
    state
        .transcription_dispatcher
        .enqueue(audio, streaming, captured_context)?;
    Ok(())
}

#[tauri::command]
fn abort_recording(state: State<AppState>) -> Result<bool, String> {
    // 丢弃会话即取消：后台识别线程不再刷新浮窗，也不会产出文字
    drop(take_streaming_session(&state));
    drop(take_pending_context_capture(&state));
    let was_recording = state.recorder.abort().map_err(|err| err.to_string())?;
    if was_recording {
        status_native::hide();
    }
    Ok(was_recording)
}

fn take_streaming_session(
    state: &State<AppState>,
) -> Option<sensevoice::streaming::StreamingSession> {
    state
        .streaming_session
        .lock()
        .ok()
        .and_then(|mut slot| slot.take())
}

fn take_pending_context_capture(
    state: &State<AppState>,
) -> Option<context_capture::ContextCaptureHandle> {
    state
        .pending_context_capture
        .lock()
        .ok()
        .and_then(|mut slot| slot.take())
}

#[tauri::command]
fn get_transcription_history(
    state: State<AppState>,
) -> Result<Vec<TranscriptionHistoryItem>, String> {
    state
        .settings_store
        .load_transcription_history()
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn clear_transcription_history(state: State<AppState>) -> Result<(), String> {
    state
        .settings_store
        .clear_transcription_history()
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn retry_transcription_history_item(
    state: State<AppState>,
    history_id: String,
) -> Result<TranscriptionHistoryItem, String> {
    state
        .transcription_dispatcher
        .retry_history_item(history_id)
}

#[tauri::command]
fn get_sensevoice_status(
    app: tauri::AppHandle,
    state: State<AppState>,
) -> Result<SenseVoiceStatus, String> {
    let mut manager = state
        .sensevoice_manager
        .lock()
        .map_err(|_| "failed to lock SenseVoice manager".to_string())?;
    manager
        .status(&app, &state.settings_store)
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn prepare_sensevoice(
    app: tauri::AppHandle,
    state: State<AppState>,
) -> Result<SenseVoiceStatus, String> {
    let settings = state.settings_store.load().map_err(|err| err.to_string())?;
    privacy::ensure_external_network_allowed(&settings.privacy, "准备本地模型")
        .map_err(|err| err.to_string())?;
    let mut manager = state
        .sensevoice_manager
        .lock()
        .map_err(|_| "failed to lock SenseVoice manager".to_string())?;
    manager
        .prepare_async(&app, &state.settings_store)
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn start_sensevoice_service(
    app: tauri::AppHandle,
    state: State<AppState>,
) -> Result<SenseVoiceStatus, String> {
    let mut manager = state
        .sensevoice_manager
        .lock()
        .map_err(|_| "failed to lock SenseVoice manager".to_string())?;
    manager
        .start_service_async(&app, &state.settings_store)
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn stop_sensevoice_service(
    app: tauri::AppHandle,
    state: State<AppState>,
) -> Result<SenseVoiceStatus, String> {
    let mut manager = state
        .sensevoice_manager
        .lock()
        .map_err(|_| "failed to lock SenseVoice manager".to_string())?;
    manager
        .stop_service(&app, &state.settings_store)
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn remove_sensevoice_model(
    app: tauri::AppHandle,
    state: State<AppState>,
) -> Result<SenseVoiceStatus, String> {
    let mut manager = state
        .sensevoice_manager
        .lock()
        .map_err(|_| "failed to lock SenseVoice manager".to_string())?;
    manager
        .remove_model(&app, &state.settings_store)
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn set_tray_menu(
    app: tauri::AppHandle,
    state: State<AppState>,
    labels: TrayLabels,
) -> Result<(), String> {
    let mut tray_state = state
        .tray_state
        .lock()
        .map_err(|_| "failed to lock tray state".to_string())?;

    if tray_state.tray.is_none() {
        let show_item = MenuItemBuilder::with_id("show", labels.show_settings)
            .build(&app)
            .map_err(|err| err.to_string())?;
        let quit_item = MenuItemBuilder::with_id("quit", labels.quit)
            .build(&app)
            .map_err(|err| err.to_string())?;
        let menu = MenuBuilder::new(&app)
            .items(&[&show_item, &quit_item])
            .build()
            .map_err(|err| err.to_string())?;
        let icon = app
            .default_window_icon()
            .ok_or_else(|| "missing default window icon".to_string())?
            .clone();

        let tray = TrayIconBuilder::new()
            .icon(icon)
            .menu(&menu)
            .show_menu_on_left_click(true)
            .on_menu_event(|app, event| match event.id().as_ref() {
                "show" => {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
                "quit" => {
                    let state = app.state::<AppState>();
                    if let Ok(mut manager) = state.sensevoice_manager.lock() {
                        manager.pause_runtime_for_exit(app);
                    }
                    if updater::maybe_install_on_quit(app, &state.settings_store).unwrap_or(false) {
                        return;
                    }
                    app.exit(0);
                }
                _ => {}
            })
            .build(&app)
            .map_err(|err| err.to_string())?;

        tray_state.tray = Some(tray);
        tray_state.show_item = Some(show_item);
        tray_state.quit_item = Some(quit_item);
        return Ok(());
    }

    if let Some(show_item) = tray_state.show_item.as_ref() {
        show_item
            .set_text(labels.show_settings)
            .map_err(|err| err.to_string())?;
    }
    if let Some(quit_item) = tray_state.quit_item.as_ref() {
        quit_item
            .set_text(labels.quit)
            .map_err(|err| err.to_string())?;
    }

    Ok(())
}

#[tauri::command]
fn get_update_status(app: AppHandle) -> Result<updater::UpdateStatusPayload, String> {
    updater::get_status(&app)
}

#[tauri::command]
fn install_downloaded_update(app: AppHandle, state: State<AppState>) -> Result<(), String> {
    if let Ok(mut manager) = state.sensevoice_manager.lock() {
        manager.pause_runtime_for_exit(&app);
    }
    updater::install_downloaded_update(&app)
}

#[tauri::command]
fn dismiss_update_error(app: AppHandle) -> Result<(), String> {
    updater::dismiss_error(&app)
}

#[tauri::command]
fn retry_update_check(app: AppHandle, state: State<AppState>) -> Result<(), String> {
    updater::schedule_update_check(app, state.settings_store.clone(), true);
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct PlatformCapabilities {
    /// Running in a Wayland session: global shortcuts go through the XDG portal.
    wayland_session: bool,
    /// The native status overlay is available; otherwise notifications are used.
    status_overlay: bool,
    /// Apple Silicon macOS 26+ native CohereMetal GPU engine is available.
    cohere_metal: bool,
}

#[tauri::command]
fn get_platform_capabilities() -> PlatformCapabilities {
    #[cfg(target_os = "linux")]
    let wayland_session = linux_input::is_wayland_session();
    #[cfg(not(target_os = "linux"))]
    let wayland_session = false;
    PlatformCapabilities {
        wayland_session,
        status_overlay: status_native::is_available(),
        cohere_metal: sensevoice::cohere_metal::is_available(),
    }
}

#[cfg(target_os = "linux")]
#[tauri::command]
async fn register_wayland_shortcut(
    app: AppHandle,
    accelerator: String,
) -> Result<wayland_shortcuts::WaylandShortcutInfo, String> {
    wayland_shortcuts::register(app, accelerator).await
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
async fn register_wayland_shortcut(_accelerator: String) -> Result<(), String> {
    Err("Wayland shortcuts are only available on Linux".to_string())
}

#[tauri::command]
async fn unregister_wayland_shortcut() {
    #[cfg(target_os = "linux")]
    wayland_shortcuts::unregister().await;
}

/// Command-line flag that toggles recording in the running instance. Lets users
/// bind a desktop shortcut where the GlobalShortcuts portal is unavailable.
const TOGGLE_RECORDING_ARG: &str = "--toggle-recording";

fn handle_second_instance(app: &AppHandle, args: &[String]) {
    if args.iter().any(|arg| arg == TOGGLE_RECORDING_ARG) {
        // A press immediately followed by a release behaves like a short tap (toggle).
        let _ = app.emit(
            "recording-shortcut",
            serde_json::json!({ "state": "Pressed" }),
        );
        let _ = app.emit(
            "recording-shortcut",
            serde_json::json!({ "state": "Released" }),
        );
        return;
    }
    // A duplicate autostart launch should stay in the background.
    if args.iter().any(|arg| arg == "--autostart") {
        return;
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn get_app_info() -> serde_json::Value {
    serde_json::json!({
        "buildDate": env!("BUILD_DATE"),
        "platform": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "toggleCommand": toggle_recording_command(),
    })
}

/// Shell command that toggles recording, for binding in desktop shortcut settings.
/// AppImages run from a temporary mount, so prefer the stable `$APPIMAGE` path.
fn toggle_recording_command() -> String {
    let program = std::env::var_os("APPIMAGE")
        .map(std::path::PathBuf::from)
        .or_else(|| std::env::current_exe().ok())
        .map(|path| path.to_string_lossy().into_owned())
        .unwrap_or_else(|| "vtt-keyboard".to_string());
    let program = if program.contains(char::is_whitespace) {
        format!("\"{program}\"")
    } else {
        program
    };
    format!("{program} {TOGGLE_RECORDING_ARG}")
}

/// Remember size/position/maximized only; visibility follows autostart and
/// decorations are forced off at startup on non-macOS platforms.
fn window_state_flags() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Linux initializes the GTK overlay inside `setup`, once Tauri owns the GTK main thread.
    #[cfg(not(target_os = "linux"))]
    if !status_native::init() {
        dev_eprintln!("warning: failed to initialize native status overlay");
    }

    tauri::Builder::default()
        // Must be registered first so a second launch exits before initializing anything.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            handle_second_instance(app, &args);
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window_state_flags())
                .build(),
        )
        .setup(|app| {
            // `setup` runs on the main thread, where GTK has already been initialized.
            #[cfg(target_os = "linux")]
            if !status_native::init() {
                dev_eprintln!("warning: native status overlay unavailable, using notifications");
            }

            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())
                .map_err(|err| err.to_string())?;

            #[cfg(desktop)]
            if let Err(_err) = app.handle().plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec!["--autostart"]),
            )) {
                dev_eprintln!("failed to initialize autostart plugin: {_err}");
            }

            let app_handle = app.handle();
            status_native::set_notification_app(app_handle.clone());
            #[cfg(target_os = "linux")]
            if let Ok(dir) = app_handle.path().app_local_data_dir() {
                linux_input::init(dir);
            }
            let store = SettingsStore::new(app_handle.clone());
            let startup_settings = store.load().ok();
            if let Some(settings) = startup_settings.as_ref() {
                if let Err(_err) =
                    apply_macos_dock_visibility(&app_handle, settings.startup.hide_dock_icon)
                {
                    dev_eprintln!("failed to apply macOS Dock visibility: {_err}");
                }
            }
            let startup_store = store.clone();
            let startup_app = app_handle.clone();
            let is_autostart_launch = std::env::args().any(|arg| arg == "--autostart");
            let current_version = app.package_info().version.to_string();

            app.manage(AppState {
                recorder: RecorderService::new(),
                streaming_session: Mutex::new(None),
                pending_context_capture: Mutex::new(None),
                transcription_dispatcher: TranscriptionDispatcher::new(
                    app_handle.clone(),
                    store.clone(),
                ),
                settings_store: store,
                sensevoice_manager: Mutex::new(SenseVoiceManager::new()),
                tray_state: Mutex::new(TrayState::default()),
                updater_manager: Mutex::new(UpdateManager::new(current_version)),
            });

            let (overlay_action_tx, overlay_action_rx) = std::sync::mpsc::channel();
            status_native::set_action_sender(overlay_action_tx);
            permissions::init_permission_guide(app_handle.clone());
            let overlay_action_app = app_handle.clone();
            std::thread::spawn(move || {
                while let Ok(action) = overlay_action_rx.recv() {
                    let state = overlay_action_app.state::<AppState>();
                    let result = match action {
                        status_native::OverlayAction::Retry => {
                            state.transcription_dispatcher.retry_active()
                        }
                        status_native::OverlayAction::Cancel => {
                            state.transcription_dispatcher.cancel_active_retry()
                        }
                    };
                    if let Err(_err) = result {
                        dev_eprintln!("failed to handle native status action: {_err}");
                    }
                }
            });

            if let Some(window) = app.get_webview_window("main") {
                #[cfg(not(target_os = "macos"))]
                {
                    let _ = window.set_decorations(false);
                }

                if is_autostart_launch {
                    let _ = window.hide();
                }
                let window_clone = window.clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        dev_eprintln!("close requested, hiding window to tray instead");
                        let state = window_clone.app_handle().state::<AppState>();
                        if let Ok(mut slot) = state.streaming_session.lock() {
                            drop(slot.take());
                        }
                        if let Ok(mut slot) = state.pending_context_capture.lock() {
                            drop(slot.take());
                        }
                        match state.recorder.abort() {
                            Ok(true) => status_native::hide(),
                            Ok(false) => {}
                            Err(_err) => {
                                dev_eprintln!("failed to abort recording on window close: {_err}");
                            }
                        }
                        // Hiding to tray never fires the plugin's exit-time save, so persist now.
                        let _ = window_clone
                            .app_handle()
                            .save_window_state(window_state_flags());
                        let _ = window_clone.hide();
                    }
                });
            }

            updater::schedule_update_check(app_handle.clone(), startup_store.clone(), false);

            std::thread::spawn(move || {
                let settings = match startup_store.load() {
                    Ok(value) => value,
                    Err(_err) => {
                        dev_eprintln!("failed to read settings on startup: {_err}");
                        return;
                    }
                };
                if settings.provider != TranscriptionProvider::Sensevoice {
                    return;
                }
                let model_ready = sensevoice::selected_model_ready(&startup_app, &startup_store);
                if !model_ready {
                    if !is_autostart_launch {
                        let _ = startup_app.emit("sensevoice-startup-download-required", ());
                    }
                    return;
                }
                if !settings.sensevoice.enabled {
                    return;
                }
                // 一次调用即可触发模型后台加载
                let state = startup_app.state::<AppState>();
                let Ok(mut manager) = state.sensevoice_manager.lock() else {
                    dev_eprintln!("failed to lock SenseVoice manager on startup");
                    return;
                };
                if let Err(_err) = manager.start_service_async(&startup_app, &state.settings_store)
                {
                    dev_eprintln!("failed to auto start SenseVoice on startup: {_err}");
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            list_text_models,
            capture_context_preview,
            get_sensevoice_settings,
            update_sensevoice_settings,
            export_settings,
            import_settings,
            start_recording,
            stop_recording,
            abort_recording,
            list_audio_input_devices,
            get_microphone_permission_status,
            request_microphone_permission,
            get_macos_permission_status,
            request_macos_permission,
            dismiss_macos_permission_guide,
            test_audio_input_device,
            get_transcription_history,
            clear_transcription_history,
            retry_transcription_history_item,
            get_sensevoice_status,
            prepare_sensevoice,
            start_sensevoice_service,
            stop_sensevoice_service,
            remove_sensevoice_model,
            set_tray_menu,
            get_update_status,
            install_downloaded_update,
            dismiss_update_error,
            retry_update_check,
            get_app_info,
            get_platform_capabilities,
            register_wayland_shortcut,
            unregister_wayland_shortcut
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");

    permissions::cleanup_permission_guide();
    status_native::cleanup();
}

#[cfg(test)]
mod native_status_overlay_tests {
    const MACOS_OVERLAY: &str = include_str!("../native/status_overlay_macos.swift");
    const WINDOWS_OVERLAY: &str = include_str!("../native/status_overlay_win.cpp");
    const LINUX_OVERLAY: &str = include_str!("../native/status_overlay_linux.c");

    #[test]
    fn native_overlay_platforms_use_expected_language_stacks() {
        assert!(WINDOWS_OVERLAY.contains("#include <windows.h>"));
        assert!(WINDOWS_OVERLAY.contains("#include <gdiplus.h>"));
        assert!(WINDOWS_OVERLAY.contains("CreateWindowExW"));
        assert!(!WINDOWS_OVERLAY.contains("using System"));

        assert!(LINUX_OVERLAY.contains("#include <gtk/gtk.h>"));
        assert!(LINUX_OVERLAY.contains("#include <cairo.h>"));
        assert!(LINUX_OVERLAY.contains("gtk_window_new"));
        assert!(!LINUX_OVERLAY.contains("class "));
    }

    #[test]
    fn native_overlay_visual_tokens_are_aligned() {
        for source in [MACOS_OVERLAY, WINDOWS_OVERLAY, LINUX_OVERLAY] {
            assert!(source.contains("420"));
            assert!(source.contains("40"));
            assert!(source.contains("48"));
            assert!(source.contains("8"));
            assert!(source.contains("14"));
            assert!(source.contains("0.08") || source.contains("20, 20, 20"));
            assert!(source.contains("0.88") || source.contains("224, 20, 20, 20"));
            assert!(source.contains("0.12") || source.contains("31, 255, 255, 255"));
        }
    }

    #[test]
    fn macos_overlay_follows_active_space() {
        assert!(MACOS_OVERLAY.contains(".canJoinAllSpaces"));
        assert!(MACOS_OVERLAY.contains("isOnActiveSpace"));
        assert!(MACOS_OVERLAY.contains("activeSpaceDidChangeNotification"));
        assert!(MACOS_OVERLAY.contains("removeObserver"));
        assert!(MACOS_OVERLAY.contains("NSEvent.mouseLocation"));
    }

    #[test]
    fn native_overlay_topmost_behavior_is_reapplied_on_show() {
        assert!(MACOS_OVERLAY.contains("NSWindow.Level.statusBar"));
        assert!(MACOS_OVERLAY.contains(".fullScreenAuxiliary"));
        assert!(MACOS_OVERLAY.contains("panel.orderFrontRegardless()"));
        assert!(MACOS_OVERLAY.contains("asyncAfter"));

        assert!(WINDOWS_OVERLAY.contains("WS_EX_TOPMOST"));
        assert!(WINDOWS_OVERLAY.contains("HWND_TOPMOST"));
        assert!(WINDOWS_OVERLAY.contains("SWP_NOACTIVATE | SWP_SHOWWINDOW"));
        assert!(WINDOWS_OVERLAY.contains("ShowWindow(g_hwnd, SW_SHOWNOACTIVATE)"));

        assert!(LINUX_OVERLAY.contains("gtk_window_set_keep_above(GTK_WINDOW(g_window), TRUE)"));
        assert!(LINUX_OVERLAY.contains("gtk_window_present(GTK_WINDOW(g_window))"));
        assert!(LINUX_OVERLAY.contains("g_idle_add(show_window_callback, NULL)"));
    }

    #[test]
    fn native_overlay_actions_are_available_on_all_platforms() {
        for source in [MACOS_OVERLAY, WINDOWS_OVERLAY, LINUX_OVERLAY] {
            assert!(source.contains("status_overlay_show_actions"));
            assert!(source.contains("status_overlay_set_action_callback"));
            assert!(source.contains("重试"));
            assert!(source.contains("取消"));
        }

        assert!(MACOS_OVERLAY.contains("mouseUp(with event"));
        assert!(WINDOWS_OVERLAY.contains("WM_LBUTTONUP"));
        assert!(LINUX_OVERLAY.contains("button-release-event"));
    }
}
