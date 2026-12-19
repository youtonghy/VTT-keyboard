mod macos;
pub mod prompt;

use crate::settings::{ContextCaptureMode, ContextUsageSummary, SmartContextSettings};
use serde::{Deserialize, Serialize};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

const DEFAULT_AX_CAPTURE_TIMEOUT_MS: u32 = 220;
const STOP_RECORDING_WAIT_TIMEOUT: Duration = Duration::from_millis(160);

const BUILTIN_EXCLUDED_BUNDLE_PREFIXES: &[&str] = &[
    "com.agilebits.onepassword",
    "com.1password.",
    "com.bitwarden.",
    "com.apple.keychainaccess",
    "com.apple.passwords",
    "org.keepassxc.",
    "com.lastpass.",
    "com.dashlane.",
    "com.enpass.",
];

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CapturedContext {
    pub supported: bool,
    pub permission_granted: bool,
    pub skipped_reason: Option<String>,
    pub app_name: String,
    pub bundle_id: String,
    pub pid: i32,
    pub window_title: String,
    pub document_url: String,
    pub focused_role: String,
    pub focused_subrole: String,
    pub focused_label: String,
    pub focused_placeholder: String,
    pub selected_text: String,
    pub text_before_cursor: String,
    pub text_after_cursor: String,
    pub nearby_texts: Vec<String>,
    pub main_content_texts: Vec<String>,
    pub max_depth_level: String,
    pub elapsed_ms: u64,
    pub visited_nodes: u32,
    pub timed_out: bool,
    pub manual_accessibility_enabled: bool,
}

impl CapturedContext {
    #[allow(dead_code)]
    pub fn unsupported() -> Self {
        Self {
            supported: false,
            permission_granted: false,
            skipped_reason: Some("unsupported_platform".to_string()),
            max_depth_level: "none".to_string(),
            ..Self::default()
        }
    }

    pub fn skipped(reason: &str) -> Self {
        Self {
            supported: cfg!(target_os = "macos"),
            permission_granted: true,
            skipped_reason: Some(reason.to_string()),
            max_depth_level: "none".to_string(),
            ..Self::default()
        }
    }

    pub fn has_usable_context(&self) -> bool {
        if !self.supported || !self.permission_granted || self.skipped_reason.is_some() {
            return false;
        }
        !self.app_name.is_empty()
            || !self.window_title.is_empty()
            || !self.document_url.is_empty()
            || !self.selected_text.is_empty()
            || !self.text_before_cursor.is_empty()
            || !self.text_after_cursor.is_empty()
            || !self.nearby_texts.is_empty()
            || !self.main_content_texts.is_empty()
    }

    pub fn total_text_chars(&self) -> usize {
        self.app_name.chars().count()
            + self.window_title.chars().count()
            + self.document_url.chars().count()
            + self.focused_label.chars().count()
            + self.focused_placeholder.chars().count()
            + self.selected_text.chars().count()
            + self.text_before_cursor.chars().count()
            + self.text_after_cursor.chars().count()
            + self
                .nearby_texts
                .iter()
                .map(|s| s.chars().count())
                .sum::<usize>()
            + self
                .main_content_texts
                .iter()
                .map(|s| s.chars().count())
                .sum::<usize>()
    }

    pub fn to_usage_summary(&self, applied: bool) -> Option<ContextUsageSummary> {
        if !self.has_usable_context() {
            return None;
        }
        Some(ContextUsageSummary {
            app_name: self.app_name.clone(),
            max_depth_level: self.max_depth_level.clone(),
            char_count: self.total_text_chars(),
            applied,
        })
    }
}

/// Handle for an asynchronous AX capture spawned when recording starts.
pub struct ContextCaptureHandle {
    receiver: mpsc::Receiver<CapturedContext>,
}

impl ContextCaptureHandle {
    pub fn wait_or_skip(self) -> Option<CapturedContext> {
        match self.receiver.recv_timeout(STOP_RECORDING_WAIT_TIMEOUT) {
            Ok(context) if context.has_usable_context() => Some(context),
            _ => None,
        }
    }
}

/// Spawns a non-blocking background capture at recording start so microphone capture is never delayed.
pub fn start_async_capture(settings: SmartContextSettings) -> ContextCaptureHandle {
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let captured = capture_context_blocking(&settings);
        let _ = tx.send(captured);
    });
    ContextCaptureHandle { receiver: rx }
}

/// Synchronously captures and sanitizes context from the frontmost application.
pub fn capture_context_blocking(settings: &SmartContextSettings) -> CapturedContext {
    let include_main_content = settings.capture_mode == ContextCaptureMode::Balanced;
    let max_chars = clamp_max_context_chars(settings.max_context_chars);
    let raw = macos::capture_platform_ax_context(
        include_main_content,
        max_chars,
        DEFAULT_AX_CAPTURE_TIMEOUT_MS,
    );
    apply_filters_and_budget(raw, settings)
}

pub fn clamp_max_context_chars(value: u32) -> usize {
    (value as usize).clamp(300, 4000)
}

pub fn is_excluded_app(app_name: &str, bundle_id: &str, excluded_apps: &[String]) -> bool {
    let bundle_lower = bundle_id.trim().to_ascii_lowercase();
    let app_lower = app_name.trim().to_ascii_lowercase();

    if BUILTIN_EXCLUDED_BUNDLE_PREFIXES
        .iter()
        .any(|prefix| !bundle_lower.is_empty() && bundle_lower.starts_with(prefix))
    {
        return true;
    }

    excluded_apps.iter().any(|entry| {
        let rule = entry.trim().to_ascii_lowercase();
        if rule.is_empty() {
            return false;
        }
        (!bundle_lower.is_empty() && (bundle_lower == rule || bundle_lower.contains(&rule)))
            || (!app_lower.is_empty() && (app_lower == rule || app_lower.contains(&rule)))
    })
}

pub fn apply_filters_and_budget(
    mut context: CapturedContext,
    settings: &SmartContextSettings,
) -> CapturedContext {
    if !context.supported || !context.permission_granted || context.skipped_reason.is_some() {
        return context;
    }

    if is_excluded_app(&context.app_name, &context.bundle_id, &settings.excluded_apps) {
        return CapturedContext {
            supported: context.supported,
            permission_granted: context.permission_granted,
            skipped_reason: Some("excluded_app".to_string()),
            app_name: context.app_name,
            bundle_id: context.bundle_id,
            pid: context.pid,
            max_depth_level: "none".to_string(),
            elapsed_ms: context.elapsed_ms,
            visited_nodes: context.visited_nodes,
            timed_out: context.timed_out,
            manual_accessibility_enabled: context.manual_accessibility_enabled,
            ..CapturedContext::default()
        };
    }

    if settings.capture_mode == ContextCaptureMode::Focused {
        context.main_content_texts.clear();
    }

    enforce_char_budget(&mut context, clamp_max_context_chars(settings.max_context_chars));
    recompute_depth_level(&mut context);
    context
}

fn enforce_char_budget(context: &mut CapturedContext, max_chars: usize) {
    let mut remaining = max_chars;

    // Preserve L1 metadata first (compact and high signal)
    truncate_in_place(&mut context.app_name, remaining.min(80), false);
    remaining = remaining.saturating_sub(context.app_name.chars().count());
    truncate_in_place(&mut context.window_title, remaining.min(180), false);
    remaining = remaining.saturating_sub(context.window_title.chars().count());
    truncate_in_place(&mut context.document_url, remaining.min(200), false);
    remaining = remaining.saturating_sub(context.document_url.chars().count());

    // Preserve L2 focused input details (cursor surroundings are highest value)
    truncate_in_place(&mut context.focused_label, remaining.min(100), false);
    remaining = remaining.saturating_sub(context.focused_label.chars().count());
    truncate_in_place(&mut context.focused_placeholder, remaining.min(100), false);
    remaining = remaining.saturating_sub(context.focused_placeholder.chars().count());

    let selected_cap = remaining.min(350);
    truncate_in_place(&mut context.selected_text, selected_cap, false);
    remaining = remaining.saturating_sub(context.selected_text.chars().count());

    let before_cap = remaining.min(600);
    truncate_in_place(&mut context.text_before_cursor, before_cap, true);
    remaining = remaining.saturating_sub(context.text_before_cursor.chars().count());

    let after_cap = remaining.min(200);
    truncate_in_place(&mut context.text_after_cursor, after_cap, false);
    remaining = remaining.saturating_sub(context.text_after_cursor.chars().count());

    // Preserve L3 nearby texts, then L4 main content texts with remaining budget
    trim_snippet_list(&mut context.nearby_texts, &mut remaining);
    trim_snippet_list(&mut context.main_content_texts, &mut remaining);
}

fn trim_snippet_list(items: &mut Vec<String>, remaining: &mut usize) {
    let mut kept = Vec::new();
    for item in items.drain(..) {
        let trimmed = item.trim();
        if trimmed.is_empty() || *remaining < 12 {
            continue;
        }
        let mut snippet = trimmed.to_string();
        truncate_in_place(&mut snippet, *remaining, false);
        let len = snippet.chars().count();
        if len > 0 {
            *remaining = remaining.saturating_sub(len);
            kept.push(snippet);
        }
    }
    *items = kept;
}

fn truncate_in_place(text: &mut String, max_chars: usize, keep_tail: bool) {
    let char_count = text.chars().count();
    if char_count <= max_chars {
        return;
    }
    if max_chars == 0 {
        text.clear();
        return;
    }
    if keep_tail {
        let skip = char_count - max_chars;
        *text = text.chars().skip(skip).collect();
    } else {
        *text = text.chars().take(max_chars).collect();
    }
}

fn recompute_depth_level(context: &mut CapturedContext) {
    context.max_depth_level = if !context.main_content_texts.is_empty() {
        "L4".to_string()
    } else if !context.nearby_texts.is_empty() {
        "L3".to_string()
    } else if !context.selected_text.is_empty()
        || !context.text_before_cursor.is_empty()
        || !context.text_after_cursor.is_empty()
        || !context.focused_label.is_empty()
        || !context.focused_placeholder.is_empty()
    {
        "L2".to_string()
    } else if !context.app_name.is_empty()
        || !context.window_title.is_empty()
        || !context.document_url.is_empty()
    {
        "L1".to_string()
    } else {
        "none".to_string()
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw_context() -> CapturedContext {
        CapturedContext {
            supported: true,
            permission_granted: true,
            skipped_reason: None,
            app_name: "Telegram".to_string(),
            bundle_id: "com.tdesktop.Telegram".to_string(),
            pid: 100,
            window_title: "Product Group".to_string(),
            document_url: String::new(),
            focused_role: "AXTextArea".to_string(),
            focused_subrole: String::new(),
            focused_label: "Message".to_string(),
            focused_placeholder: String::new(),
            selected_text: String::new(),
            text_before_cursor: "a".repeat(900),
            text_after_cursor: "b".repeat(300),
            nearby_texts: vec!["Alice: 请确认发布时间".to_string(), "Bob: 明早十点".to_string()],
            main_content_texts: vec!["长正文内容".repeat(200)],
            max_depth_level: "L4".to_string(),
            elapsed_ms: 42,
            visited_nodes: 80,
            timed_out: false,
            manual_accessibility_enabled: false,
        }
    }

    #[test]
    fn excluded_apps_blocks_builtin_password_managers_and_custom_rules() {
        assert!(is_excluded_app("1Password", "com.1password.1password", &[]));
        assert!(is_excluded_app("Keychain Access", "com.apple.keychainaccess", &[]));
        assert!(is_excluded_app(
            "Telegram",
            "com.tdesktop.Telegram",
            &["telegram".to_string()]
        ));
        assert!(!is_excluded_app(
            "Notes",
            "com.apple.Notes",
            &["telegram".to_string()]
        ));
    }

    #[test]
    fn apply_filters_drops_text_for_excluded_app() {
        let mut settings = SmartContextSettings::default();
        settings.excluded_apps = vec!["Telegram".to_string()];

        let filtered = apply_filters_and_budget(raw_context(), &settings);
        assert_eq!(filtered.skipped_reason.as_deref(), Some("excluded_app"));
        assert!(!filtered.has_usable_context());
        assert!(filtered.text_before_cursor.is_empty());
        assert!(filtered.nearby_texts.is_empty());
        assert!(filtered.main_content_texts.is_empty());
    }

    #[test]
    fn focused_mode_drops_main_content_and_updates_depth_level() {
        let mut settings = SmartContextSettings::default();
        settings.capture_mode = ContextCaptureMode::Focused;

        let filtered = apply_filters_and_budget(raw_context(), &settings);
        assert!(filtered.main_content_texts.is_empty());
        assert_eq!(filtered.max_depth_level, "L3");
    }

    #[test]
    fn budget_keeps_tail_of_text_before_cursor_and_caps_total_chars() {
        let mut raw = raw_context();
        raw.text_before_cursor = format!("{}TAIL_MARKER", "x".repeat(800));
        let mut settings = SmartContextSettings::default();
        settings.max_context_chars = 900;

        let filtered = apply_filters_and_budget(raw, &settings);
        assert!(filtered.text_before_cursor.ends_with("TAIL_MARKER"));
        assert!(filtered.total_text_chars() <= 900);
    }

    #[test]
    fn usage_summary_omits_raw_screen_text_and_reports_metadata() {
        let filtered = apply_filters_and_budget(raw_context(), &SmartContextSettings::default());
        let summary = filtered.to_usage_summary(true).expect("summary");
        assert_eq!(summary.app_name, "Telegram");
        assert_eq!(summary.max_depth_level, "L4");
        assert!(summary.char_count > 0);
        assert!(summary.applied);
    }
}
