use crate::context_capture::{prompt as context_prompt, CapturedContext};
use crate::openai::{self, OpenAiError};
use crate::settings::{Settings, TriggerCard, TriggerMatch, TriggerMatchMode};
use regex::Regex;
use std::collections::HashMap;

const VALUE_PLACEHOLDER: &str = "{value}";
const SENTENCE_DELIMITERS: [char; 12] = [
    ',', '，', '。', '.', '!', '！', '?', '？', ';', '；', ':', '：',
];

pub struct TriggerResult {
    pub output: String,
    pub triggered: bool,
    pub triggered_by_keyword: bool,
    pub trigger_matches: Vec<TriggerMatch>,
    pub context_applied: bool,
}

/// 预编译的正则缓存，避免每次调用都重新编译
struct RegexCache {
    patterns: HashMap<String, Regex>,
}

impl RegexCache {
    fn new() -> Self {
        Self {
            patterns: HashMap::new(),
        }
    }

    fn get_or_compile(&mut self, pattern: &str) -> Option<&Regex> {
        if !self.patterns.contains_key(pattern) {
            if let Ok(regex) = Regex::new(pattern) {
                self.patterns.insert(pattern.to_string(), regex);
            }
        }
        self.patterns.get(pattern)
    }
}

pub fn apply_triggers(
    settings: &Settings,
    input: &str,
    captured_context: Option<&CapturedContext>,
    _log: &dyn Fn(&str),
    status_reporter: &dyn Fn(&str),
) -> Result<TriggerResult, OpenAiError> {
    let sentences = split_sentences(input);
    let mut output = input.to_string();
    let mut triggered = false;
    let mut triggered_by_keyword = false;
    let mut context_applied = false;
    let mut trigger_matches = Vec::new();
    let mut cache = RegexCache::new();
    let usable_context = captured_context.filter(|ctx| ctx.has_usable_context());

    for card in settings.triggers.iter().filter(|card| card.enabled) {
        let matched = match_card(card, &sentences, &mut cache).or_else(|| {
            if card.auto_apply {
                first_non_empty_variable(card).map(|value| (value, false))
            } else {
                None
            }
        });

        if let Some((value, matched_by_keyword)) = matched {
            let should_attach_context = settings.text_processing.smart_context.enabled
                && card.uses_smart_context()
                && usable_context.is_some();
            if should_attach_context {
                status_reporter(&format!("{} · 智能上下文", card.title));
            } else {
                status_reporter(&card.title);
            }
            #[cfg(debug_assertions)]
            {
                _log(&format!(
                    "触发卡片 {} (id: {}), value: {}, mode: {}, context: {}",
                    card.title,
                    card.id,
                    value,
                    if matched_by_keyword {
                        "keyword"
                    } else {
                        "auto"
                    },
                    should_attach_context
                ));
            }
            let cleaned = if matched_by_keyword {
                remove_trigger_phrase(&output, &card.keyword, &mut cache)
            } else {
                output.clone()
            };
            let prompt = card
                .prompt_template
                .replace("{value}", &value)
                .replace("{language}", &value)
                .replace("{style}", &value);
            let base_instructions = settings
                .text_processing
                .provider
                .text_settings(&settings.text_processing)
                .instructions
                .trim();
            let (generation_input, instructions) =
                build_card_generation_payload(&prompt, &cleaned, base_instructions, settings, should_attach_context.then_some(usable_context).flatten());
            output =
                openai::generate_text_for_settings(settings, &generation_input, &instructions)?;
            #[cfg(debug_assertions)]
            {
                _log(&format!("触发卡片 {} 结果: {}", card.id, output));
            }
            if matched_by_keyword {
                triggered_by_keyword = true;
            }
            if should_attach_context {
                context_applied = true;
            }
            trigger_matches.push(TriggerMatch {
                trigger_id: card.id.clone(),
                trigger_title: card.title.clone(),
                keyword: card.keyword.clone(),
                matched_value: value,
                mode: if matched_by_keyword {
                    TriggerMatchMode::Keyword
                } else {
                    TriggerMatchMode::Auto
                },
            });
            triggered = true;
        }
    }

    Ok(TriggerResult {
        output,
        triggered,
        triggered_by_keyword,
        trigger_matches,
        context_applied,
    })
}

fn build_card_generation_payload(
    prompt: &str,
    cleaned_source: &str,
    base_instructions: &str,
    settings: &Settings,
    context: Option<&CapturedContext>,
) -> (String, String) {
    if let Some(context) = context {
        let input = context_prompt::build_context_enriched_input(prompt, cleaned_source, context);
        let instructions = context_prompt::build_context_instructions(
            base_instructions,
            &settings.text_processing.smart_context.custom_instructions,
        );
        return (input, instructions);
    }

    (
        build_trigger_generation_input(prompt, cleaned_source),
        base_instructions.to_string(),
    )
}

fn split_sentences(input: &str) -> Vec<String> {
    input
        .split(SENTENCE_DELIMITERS)
        .map(|part| part.trim().to_string())
        .filter(|part| !part.is_empty())
        .collect()
}

fn match_card(
    card: &TriggerCard,
    sentences: &[String],
    cache: &mut RegexCache,
) -> Option<(String, bool)> {
    let sentence = find_keyword_sentence(card, sentences, cache)?;
    let value = match_variable_in_sentence(sentence, &card.variables)
        .or_else(|| first_non_empty_variable(card))?;
    Some((value, true))
}

fn find_keyword_sentence<'a>(
    card: &TriggerCard,
    sentences: &'a [String],
    cache: &mut RegexCache,
) -> Option<&'a str> {
    let keyword = card.keyword.trim();
    if keyword.is_empty() {
        return None;
    }

    if let Some((prefix, suffix)) = split_keyword(keyword) {
        return sentences
            .iter()
            .find(|sentence| match_sentence(sentence, prefix, suffix, cache).is_some())
            .map(String::as_str);
    }

    let normalized_keyword = normalize_for_compare(keyword);
    if normalized_keyword.is_empty() {
        return None;
    }
    sentences
        .iter()
        .find(|sentence| normalize_for_compare(sentence).contains(&normalized_keyword))
        .map(String::as_str)
}

fn match_variable_in_sentence(sentence: &str, variables: &[String]) -> Option<String> {
    let normalized_sentence = normalize_for_compare(sentence);
    if normalized_sentence.is_empty() {
        return None;
    }

    variables
        .iter()
        .filter_map(|variable| {
            let trimmed = variable.trim();
            if trimmed.is_empty() {
                return None;
            }
            let normalized_variable = normalize_for_compare(trimmed);
            if normalized_variable.is_empty() {
                return None;
            }
            let start = normalized_sentence.find(&normalized_variable)?;
            let length = normalized_variable.chars().count();
            Some((start, length, trimmed.to_string()))
        })
        // 优先匹配最早出现的，长度相同则取更长的匹配
        .min_by_key(|(start, length, _)| (*start, std::cmp::Reverse(*length)))
        .map(|(_, _, value)| value)
}

fn first_non_empty_variable(card: &TriggerCard) -> Option<String> {
    card.variables
        .iter()
        .find_map(|value| (!value.trim().is_empty()).then(|| value.trim().to_string()))
}

fn remove_trigger_phrase(input: &str, keyword: &str, cache: &mut RegexCache) -> String {
    let keyword = keyword.trim();
    if keyword.is_empty() {
        return input.trim().to_string();
    }

    let pattern = if let Some((prefix, suffix)) = split_keyword(keyword) {
        build_trigger_pattern(prefix, suffix)
    } else {
        let keyword_pattern = normalize_for_pattern(keyword);
        if keyword_pattern.is_empty() {
            return input.trim().to_string();
        }
        format!("(?i){}", keyword_pattern)
    };
    let cleaned = cache
        .get_or_compile(&pattern)
        .map(|re| re.replace(input, ""))
        .unwrap_or_else(|| input.into());
    cleaned.trim().to_string()
}

fn split_keyword(keyword: &str) -> Option<(&str, &str)> {
    let mut parts = keyword.split(VALUE_PLACEHOLDER);
    let prefix = parts.next()?;
    let suffix = parts.next()?;
    if parts.next().is_some() {
        return None;
    }
    Some((prefix, suffix))
}

fn match_sentence(
    sentence: &str,
    prefix: &str,
    suffix: &str,
    cache: &mut RegexCache,
) -> Option<String> {
    let pattern = build_trigger_pattern(prefix, suffix);
    let regex = cache.get_or_compile(&pattern)?;
    let captures = regex.captures(sentence)?;
    let value = captures
        .name("value")
        .map(|value| value.as_str().to_string())?;
    Some(normalize_for_value(&value))
}

fn build_trigger_pattern(prefix: &str, suffix: &str) -> String {
    let prefix_pattern = normalize_for_pattern(prefix);
    let suffix_pattern = normalize_for_pattern(suffix);
    let value_pattern = if suffix_pattern.is_empty() {
        r"[^,，。！？!?.;；:：]+"
    } else {
        r"[^,，。！？!?.;；:：]+?"
    };
    format!(
        "(?i){}\\s*(?P<value>{})\\s*{}",
        prefix_pattern, value_pattern, suffix_pattern
    )
}

fn normalize_for_pattern(text: &str) -> String {
    let mut pattern = String::new();
    for ch in text.chars().filter_map(normalize_match_char) {
        if !pattern.is_empty() {
            pattern.push_str(r"\s*");
        }
        pattern.push_str(&regex::escape(&ch.to_string()));
    }
    pattern
}

fn normalize_for_compare(text: &str) -> String {
    text.chars().filter_map(normalize_match_char).collect()
}

fn normalize_for_value(value: &str) -> String {
    let trimmed = value.trim();
    let trimmed = trimmed.trim_matches(|ch: char| matches!(ch, '-' | '_' | '.' | ','));
    trimmed.trim().to_string()
}

fn normalize_match_char(ch: char) -> Option<char> {
    let normalized = match ch {
        '\u{3000}' => ' ',
        '\u{FF01}'..='\u{FF5E}' => char::from_u32((ch as u32).saturating_sub(0xFEE0)).unwrap_or(ch),
        _ => ch,
    };
    if normalized.is_whitespace() {
        None
    } else {
        Some(normalized.to_ascii_lowercase())
    }
}

fn build_trigger_generation_input(prompt: &str, source_text: &str) -> String {
    let prompt = prompt.trim();
    let source_text = source_text.trim();

    if prompt.is_empty() {
        return source_text.to_string();
    }
    if source_text.is_empty() {
        return prompt.to_string();
    }

    format!("{prompt}\n\nSource text:\n{source_text}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_card(keyword: &str, variables: &[&str]) -> TriggerCard {
        TriggerCard {
            id: "test".to_string(),
            title: "Test".to_string(),
            enabled: true,
            auto_apply: false,
            locked: false,
            keyword: keyword.to_string(),
            prompt_template: "template {value}".to_string(),
            variables: variables.iter().map(|value| value.to_string()).collect(),
            use_context: None,
        }
    }

    #[test]
    fn split_sentences_supports_full_and_half_width_punctuation() {
        let sentences = split_sentences("请润色：这句话；翻译，英文。谢谢!");
        assert_eq!(sentences, vec!["请润色", "这句话", "翻译", "英文", "谢谢"]);
    }

    #[test]
    fn plain_keyword_matches_by_contains() {
        let card = build_card("润色", &["口语"]);
        let sentences = split_sentences("请帮我润色这句话");
        let mut cache = RegexCache::new();
        let matched = find_keyword_sentence(&card, &sentences, &mut cache);
        assert_eq!(matched, Some("请帮我润色这句话"));
    }

    #[test]
    fn variable_match_prefers_earliest_position() {
        let sentence = "请润色为书面，再补充口语版本";
        let matched = match_variable_in_sentence(
            sentence,
            &["口语".to_string(), "书面".to_string(), "书面版".to_string()],
        );
        assert_eq!(matched.as_deref(), Some("书面"));
    }

    #[test]
    fn match_card_falls_back_to_first_variable_when_missing() {
        let card = build_card("润色", &["口语", "书面"]);
        let sentences = split_sentences("请帮我润色一下");
        let mut cache = RegexCache::new();
        let matched = match_card(&card, &sentences, &mut cache);
        assert_eq!(matched, Some(("口语".to_string(), true)));
    }

    #[test]
    fn placeholder_keyword_is_still_supported() {
        let card = build_card("翻译为{value}", &["英文", "日文"]);
        let sentences = split_sentences("帮我翻译为日文");
        let mut cache = RegexCache::new();
        let matched = match_card(&card, &sentences, &mut cache);
        assert_eq!(matched, Some(("日文".to_string(), true)));
    }

    #[test]
    fn trigger_generation_input_keeps_prompt_and_source_together() {
        let input = build_trigger_generation_input("整理为书面话", "我今天要确认一下方案");
        assert_eq!(input, "整理为书面话\n\nSource text:\n我今天要确认一下方案");
    }

    #[test]
    fn trigger_generation_input_uses_source_when_prompt_is_empty() {
        let input = build_trigger_generation_input("  ", "我今天要确认一下方案");
        assert_eq!(input, "我今天要确认一下方案");
    }

    #[test]
    fn card_generation_payload_injects_context_when_available() {
        let mut settings = Settings::default();
        settings.text_processing.smart_context.custom_instructions =
            "Prefer Rust terminology.".to_string();
        let context = CapturedContext {
            supported: true,
            permission_granted: true,
            skipped_reason: None,
            app_name: "Cursor".to_string(),
            bundle_id: "com.todesktop.230313mzl4w4u92".to_string(),
            window_title: "triggers.rs".to_string(),
            text_before_cursor: "let result = apply_triggers(".to_string(),
            max_depth_level: "L2".to_string(),
            ..CapturedContext::default()
        };

        let (input, instructions) = build_card_generation_payload(
            "Polish the following content into spoken style.",
            "调用 apply triggers 函数",
            "Keep concise.",
            &settings,
            Some(&context),
        );

        assert!(input.contains("<screen_context>"));
        assert!(input.contains("App: Cursor"));
        assert!(input.contains("<user_dictation>\n调用 apply triggers 函数\n</user_dictation>"));
        assert!(instructions.contains("Keep concise."));
        assert!(instructions.contains("Prefer Rust terminology."));
    }
}
