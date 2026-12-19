use super::CapturedContext;

#[cfg(target_os = "macos")]
use std::ffi::{c_char, CStr};

#[cfg(target_os = "macos")]
extern "C" {
    fn macos_capture_ax_context_json(
        include_main_content: i32,
        max_context_chars: i32,
        timeout_ms: i32,
    ) -> *mut c_char;
    fn macos_free_c_string(pointer: *mut c_char);
}

#[cfg(target_os = "macos")]
pub(super) fn capture_platform_ax_context(
    include_main_content: bool,
    max_context_chars: usize,
    timeout_ms: u32,
) -> CapturedContext {
    let raw_ptr = unsafe {
        macos_capture_ax_context_json(
            i32::from(include_main_content),
            max_context_chars.min(i32::MAX as usize) as i32,
            timeout_ms.min(i32::MAX as u32) as i32,
        )
    };
    if raw_ptr.is_null() {
        return CapturedContext::skipped("capture_failed");
    }

    let json = unsafe {
        let result = CStr::from_ptr(raw_ptr).to_string_lossy().into_owned();
        macos_free_c_string(raw_ptr);
        result
    };

    serde_json::from_str::<CapturedContext>(&json)
        .unwrap_or_else(|_| CapturedContext::skipped("parse_failed"))
}

#[cfg(not(target_os = "macos"))]
pub(super) fn capture_platform_ax_context(
    _include_main_content: bool,
    _max_context_chars: usize,
    _timeout_ms: u32,
) -> CapturedContext {
    CapturedContext::unsupported()
}
