#[cfg(target_os = "macos")]
use std::ffi::{c_char, CString};
#[cfg(target_os = "macos")]
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use tauri::Emitter;

#[cfg(target_os = "macos")]
use crate::recorder;

#[cfg(target_os = "macos")]
const PERMISSION_KIND_ACCESSIBILITY: i32 = 0;
#[cfg(target_os = "macos")]
const PERMISSION_KIND_MICROPHONE: i32 = 1;

#[cfg(target_os = "macos")]
static PERMISSION_APP: OnceLock<tauri::AppHandle> = OnceLock::new();

#[cfg(target_os = "macos")]
extern "C" {
    fn macos_accessibility_permission_status_code() -> i32;
    fn macos_request_accessibility_permission_code() -> i32;
    fn macos_open_permission_settings(permission_kind: i32);
    fn macos_permission_guide_show(
        permission_kind: i32,
        draggable: i32,
        title: *const c_char,
        body: *const c_char,
        drag_hint: *const c_char,
        reveal_label: *const c_char,
        close_label: *const c_char,
    );
    fn macos_permission_guide_hide();
    fn macos_permission_guide_cleanup();
    fn macos_permission_guide_set_status_callback(callback: Option<extern "C" fn(i32, i32)>);
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MacosPermissionItem {
    pub id: &'static str,
    pub status: &'static str,
    pub required: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MacosPermissionStatus {
    pub supported: bool,
    pub microphone: MacosPermissionItem,
    pub accessibility: MacosPermissionItem,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PermissionGuideCopy {
    pub title: String,
    pub body: String,
    pub drag_hint: String,
    pub reveal_label: String,
    pub close_label: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PermissionGuidePlan {
    AccessibilityDragGuide,
    MicrophoneSettingsGuide,
}

pub fn guide_plan_for_permission(permission_id: &str) -> Option<PermissionGuidePlan> {
    match permission_id {
        "accessibility" => Some(PermissionGuidePlan::AccessibilityDragGuide),
        "microphone" => Some(PermissionGuidePlan::MicrophoneSettingsGuide),
        _ => None,
    }
}

pub fn default_guide_copy(permission_id: &str) -> PermissionGuideCopy {
    match permission_id {
        "microphone" => PermissionGuideCopy {
            title: "请在上方系统设置中开启麦克风权限".to_string(),
            body: "在“隐私与安全性 > 麦克风”列表中找到 VTT Keyboard 并打开开关。如果列表中已有旧条目导致异常，请先移除或重新勾选后重启应用。".to_string(),
            drag_hint: "拖入上方列表".to_string(),
            reveal_label: "在访达中显示".to_string(),
            close_label: "关闭引导".to_string(),
        },
        _ => PermissionGuideCopy {
            title: "直接将当前应用拖入上方「辅助功能」列表".to_string(),
            body: "按住左侧 VTT Keyboard 图标拖到上方系统设置列表中。如果列表中已经存在旧条目，请先选中并点击左下角「-」删除，再拖入新应用覆盖。".to_string(),
            drag_hint: "拖入上方列表".to_string(),
            reveal_label: "在访达中显示".to_string(),
            close_label: "关闭引导".to_string(),
        },
    }
}

#[cfg(target_os = "macos")]
extern "C" fn handle_permission_guide_status(_permission_kind: i32, _approved: i32) {
    if let Some(app) = PERMISSION_APP.get() {
        let status = macos_permission_status();
        let _ = app.emit("macos-permission-status-changed", status);
    }
}

pub fn init_permission_guide(app: tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    {
        let _ = PERMISSION_APP.set(app);
        unsafe {
            macos_permission_guide_set_status_callback(Some(handle_permission_guide_status));
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
    }
}

pub fn dismiss_permission_guide() {
    #[cfg(target_os = "macos")]
    unsafe {
        macos_permission_guide_hide();
    }
}

pub fn cleanup_permission_guide() {
    #[cfg(target_os = "macos")]
    unsafe {
        macos_permission_guide_set_status_callback(None);
        macos_permission_guide_cleanup();
    }
}

pub fn macos_permission_status() -> MacosPermissionStatus {
    #[cfg(target_os = "macos")]
    {
        return MacosPermissionStatus {
            supported: true,
            microphone: microphone_permission_item(false),
            accessibility: accessibility_permission_item(false),
        };
    }

    #[cfg(not(target_os = "macos"))]
    {
        MacosPermissionStatus {
            supported: false,
            microphone: unsupported_item("microphone"),
            accessibility: unsupported_item("accessibility"),
        }
    }
}

pub fn request_macos_permission(
    permission_id: &str,
    guide_copy: Option<PermissionGuideCopy>,
    open_guide_always: bool,
) -> MacosPermissionStatus {
    #[cfg(target_os = "macos")]
    {
        let copy = guide_copy.unwrap_or_else(|| default_guide_copy(permission_id));

        match guide_plan_for_permission(permission_id) {
            Some(PermissionGuidePlan::MicrophoneSettingsGuide) => {
                let current = microphone_permission_item(false);
                if current.status == "notDetermined" {
                    let _ = recorder::request_microphone_permission();
                }
                let updated = microphone_permission_item(false);
                if !is_approved(updated.status) || open_guide_always {
                    open_settings_and_show_guide(
                        PERMISSION_KIND_MICROPHONE,
                        false,
                        &copy,
                    );
                } else {
                    dismiss_permission_guide();
                }
            }
            Some(PermissionGuidePlan::AccessibilityDragGuide) => {
                let updated = accessibility_permission_item(true);
                if !is_approved(updated.status) || open_guide_always {
                    open_settings_and_show_guide(
                        PERMISSION_KIND_ACCESSIBILITY,
                        true,
                        &copy,
                    );
                } else {
                    dismiss_permission_guide();
                }
            }
            None => {}
        }

        return macos_permission_status();
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (permission_id, guide_copy, open_guide_always);
        macos_permission_status()
    }
}

#[cfg(target_os = "macos")]
fn open_settings_and_show_guide(
    permission_kind: i32,
    draggable: bool,
    copy: &PermissionGuideCopy,
) {
    let title = CString::new(copy.title.as_str()).unwrap_or_default();
    let body = CString::new(copy.body.as_str()).unwrap_or_default();
    let drag_hint = CString::new(copy.drag_hint.as_str()).unwrap_or_default();
    let reveal_label = CString::new(copy.reveal_label.as_str()).unwrap_or_default();
    let close_label = CString::new(copy.close_label.as_str()).unwrap_or_default();

    unsafe {
        macos_open_permission_settings(permission_kind);
        macos_permission_guide_show(
            permission_kind,
            i32::from(draggable),
            title.as_ptr(),
            body.as_ptr(),
            drag_hint.as_ptr(),
            reveal_label.as_ptr(),
            close_label.as_ptr(),
        );
    }
}

#[cfg(target_os = "macos")]
pub fn missing_recording_permission_message() -> Option<String> {
    let item = microphone_permission_item(false);
    if is_approved(item.status) {
        return None;
    }
    Some(match item.status {
        "notDetermined" => {
            "麦克风权限尚未批准，请先在 macOS 权限页面允许麦克风访问后再开始录音".to_string()
        }
        "restricted" => "macOS 当前限制了麦克风访问，无法开始录音".to_string(),
        "denied" => "麦克风权限未批准，请在“系统设置 > 隐私与安全性 > 麦克风”中允许 VTT Keyboard"
            .to_string(),
        _ => "无法确认麦克风权限状态，请先检查 macOS 权限页面".to_string(),
    })
}

pub fn missing_accessibility_permission_message() -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let item = accessibility_permission_item(false);
        if is_approved(item.status) {
            return None;
        }
        return Some(
            "辅助功能权限未批准，已复制文本但不会自动粘贴。请先在 macOS 权限页面允许辅助功能访问"
                .to_string(),
        );
    }

    #[cfg(not(target_os = "macos"))]
    {
        None
    }
}

#[cfg(any(target_os = "macos", test))]
pub fn is_approved(status: &str) -> bool {
    status == "authorized" || status == "approved"
}

#[cfg(target_os = "macos")]
fn microphone_permission_item(request: bool) -> MacosPermissionItem {
    let status = if request {
        recorder::request_microphone_permission().status
    } else {
        recorder::microphone_permission_status().status
    };
    MacosPermissionItem {
        id: "microphone",
        status: microphone_status_name(&status),
        required: true,
    }
}

#[cfg(target_os = "macos")]
fn accessibility_permission_item(request: bool) -> MacosPermissionItem {
    let code = if request {
        unsafe { macos_request_accessibility_permission_code() }
    } else {
        unsafe { macos_accessibility_permission_status_code() }
    };
    MacosPermissionItem {
        id: "accessibility",
        status: accessibility_status_name(code),
        required: true,
    }
}

#[cfg(target_os = "macos")]
fn microphone_status_name(status: &str) -> &'static str {
    match status {
        "notDetermined" => "notDetermined",
        "restricted" => "restricted",
        "denied" => "denied",
        "authorized" => "authorized",
        _ => "unknown",
    }
}

#[cfg(target_os = "macos")]
fn accessibility_status_name(status: i32) -> &'static str {
    match status {
        0 => "denied",
        1 => "approved",
        _ => "unknown",
    }
}

#[cfg(not(target_os = "macos"))]
fn unsupported_item(id: &'static str) -> MacosPermissionItem {
    MacosPermissionItem {
        id,
        status: "unsupported",
        required: false,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        default_guide_copy, guide_plan_for_permission, is_approved, PermissionGuidePlan,
    };

    #[test]
    fn approved_status_accepts_microphone_and_accessibility_values() {
        assert!(is_approved("authorized"));
        assert!(is_approved("approved"));
        assert!(!is_approved("denied"));
        assert!(!is_approved("notDetermined"));
        assert!(!is_approved("unknown"));
    }

    #[test]
    fn guide_plan_maps_known_macos_permissions() {
        assert_eq!(
            guide_plan_for_permission("accessibility"),
            Some(PermissionGuidePlan::AccessibilityDragGuide)
        );
        assert_eq!(
            guide_plan_for_permission("microphone"),
            Some(PermissionGuidePlan::MicrophoneSettingsGuide)
        );
        assert_eq!(guide_plan_for_permission("unknown"), None);
    }

    #[test]
    fn default_accessibility_guide_copy_mentions_remove_existing_and_replace() {
        let copy = default_guide_copy("accessibility");
        assert!(copy.body.contains("删除"));
        assert!(copy.body.contains("覆盖"));
        assert!(!copy.drag_hint.is_empty());
        assert!(!copy.reveal_label.is_empty());
    }
}
