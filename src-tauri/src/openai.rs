use crate::privacy;
use crate::settings::{
    OpenAiSettings, Settings, TextProcessingProvider, TextSettings, ThinkingMode,
};
use reqwest::blocking::{multipart, Client};
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum OpenAiError {
    #[error("OpenAI 请求失败: {0}")]
    Request(String),
    #[error("OpenAI 响应解析失败: {0}")]
    Parse(String),
    #[error("OpenAI 配置缺失: {0}")]
    Config(String),
    #[error("无法读取音频: {0}")]
    Io(String),
}

#[derive(Serialize)]
struct ResponseRequest<'a> {
    model: &'a str,
    input: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    instructions: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_output_tokens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    temperature: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    top_p: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reasoning: Option<ReasoningConfig<'a>>,
}

#[derive(Serialize)]
struct ReasoningConfig<'a> {
    effort: &'a str,
}

#[derive(Serialize)]
struct MessagesRequest<'a> {
    model: &'a str,
    max_tokens: u32,
    messages: Vec<MessagesMessage<'a>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    system: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    temperature: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    top_p: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    thinking: Option<AnthropicThinking>,
}

#[derive(Serialize)]
struct MessagesMessage<'a> {
    role: &'a str,
    content: &'a str,
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum AnthropicThinking {
    Enabled { budget_tokens: u32 },
    Disabled,
}

/// Anthropic 扩展思考的最小预算（官方要求 >= 1024）。
const ANTHROPIC_THINKING_BUDGET: u32 = 1024;
const ANTHROPIC_API_VERSION: &str = "2023-06-01";

#[derive(Clone, Copy)]
enum TextEndpoint {
    Responses,
    Messages,
}

impl TextEndpoint {
    fn path(self) -> &'static str {
        match self {
            TextEndpoint::Responses => "responses",
            TextEndpoint::Messages => "messages",
        }
    }
}

#[derive(Deserialize)]
struct TranscriptionResponse {
    text: String,
}

pub fn transcribe_audio(settings: &Settings, audio_path: &Path) -> Result<String, OpenAiError> {
    ensure_auth(&settings.openai)?;
    privacy::ensure_url_allowed(&settings.privacy, &settings.openai.api_base, "OpenAI 转写")
        .map_err(|err| OpenAiError::Config(err.to_string()))?;
    let file_bytes = fs::read(audio_path).map_err(|err| OpenAiError::Io(err.to_string()))?;
    let file_name = audio_path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("recording.wav");
    let form = build_transcription_form(&settings.openai, file_name, file_bytes)?;
    let client = Client::new();
    let url = transcription_endpoint_url(&settings.openai.api_base);
    let response = client
        .post(&url)
        .bearer_auth(settings.openai.api_key.trim())
        .multipart(form)
        .send()
        .map_err(|err| OpenAiError::Request(err.to_string()))?;
    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().unwrap_or_default();
        return Err(OpenAiError::Request(format_transcription_error(
            status, &body, &url,
        )));
    }
    let body = response
        .text()
        .map_err(|err| OpenAiError::Parse(err.to_string()))?;
    if settings.openai.speech_to_text.stream {
        let streamed = parse_streamed_text(&body)?;
        if !streamed.is_empty() {
            return Ok(streamed);
        }
    }
    if settings.openai.speech_to_text.response_format == "text" {
        return Ok(body.trim().to_string());
    }
    let data: TranscriptionResponse =
        serde_json::from_str(&body).map_err(|err| OpenAiError::Parse(err.to_string()))?;
    Ok(data.text)
}

/// OpenAI 供应商固定使用 /responses 端点。
fn generate_text_with_responses(
    settings: &TextSettings,
    input: &str,
    instructions: &str,
) -> Result<String, OpenAiError> {
    let client = Client::new();
    let request = build_response_request(settings, input, instructions);
    let url = text_endpoint_url(&settings.api_base, TextEndpoint::Responses);
    let response = post_json(&client, &url, settings.api_key.trim(), &request)?;
    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().unwrap_or_default();
        return Err(OpenAiError::Request(format!("{status}: {body}")));
    }
    let value: Value = response
        .json()
        .map_err(|err| OpenAiError::Parse(err.to_string()))?;
    extract_output_text(&value)
}

/// Anthropic 供应商使用 /messages 端点（x-api-key + anthropic-version 鉴权）。
fn generate_text_with_messages(
    settings: &TextSettings,
    input: &str,
    instructions: &str,
) -> Result<String, OpenAiError> {
    let client = Client::new();
    let request = build_messages_request(settings, input, instructions);
    let url = text_endpoint_url(&settings.api_base, TextEndpoint::Messages);
    let response = client
        .post(&url)
        .header("x-api-key", settings.api_key.trim())
        .header("anthropic-version", ANTHROPIC_API_VERSION)
        .json(&request)
        .send()
        .map_err(|err| OpenAiError::Request(err.to_string()))?;
    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().unwrap_or_default();
        return Err(OpenAiError::Request(format!("{status}: {body}")));
    }
    let value: Value = response
        .json()
        .map_err(|err| OpenAiError::Parse(err.to_string()))?;
    extract_messages_text(&value)
}

pub fn generate_text_for_settings(
    settings: &Settings,
    input: &str,
    instructions: &str,
) -> Result<String, OpenAiError> {
    let provider = settings.text_processing.provider;
    let text_settings = provider.text_settings(&settings.text_processing);
    privacy::ensure_url_allowed(&settings.privacy, &text_settings.api_base, "触发词处理")
        .map_err(|err| OpenAiError::Config(err.to_string()))?;
    ensure_text_auth(text_settings)?;
    match provider {
        TextProcessingProvider::Openai => {
            generate_text_with_responses(text_settings, input, instructions)
        }
        TextProcessingProvider::Anthropic => {
            generate_text_with_messages(text_settings, input, instructions)
        }
    }
}

/// 从 API 基础地址拉取模型列表（GET {root}/models），按供应商鉴权。
pub fn list_text_models(
    provider: TextProcessingProvider,
    settings: &TextSettings,
) -> Result<Vec<String>, OpenAiError> {
    let url = format!("{}/models", text_api_root(&settings.api_base));
    let client = Client::new();
    let request = client.get(&url);
    let request = match provider {
        TextProcessingProvider::Openai => request.bearer_auth(settings.api_key.trim()),
        TextProcessingProvider::Anthropic => request
            .header("x-api-key", settings.api_key.trim())
            .header("anthropic-version", ANTHROPIC_API_VERSION),
    };
    let response = request
        .send()
        .map_err(|err| OpenAiError::Request(err.to_string()))?;
    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().unwrap_or_default();
        return Err(OpenAiError::Request(format!("{status}: {body}")));
    }
    let value: Value = response
        .json()
        .map_err(|err| OpenAiError::Parse(err.to_string()))?;
    Ok(extract_model_ids(&value))
}

/// 解析 OpenAI / Anthropic 兼容的 {"data": [{"id": ...}]} 模型列表响应。
fn extract_model_ids(value: &Value) -> Vec<String> {
    let mut ids: Vec<String> = value
        .get("data")
        .and_then(|val| val.as_array())
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.get("id").and_then(|id| id.as_str()))
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    ids.sort();
    ids.dedup();
    ids
}

fn ensure_auth(settings: &OpenAiSettings) -> Result<(), OpenAiError> {
    if settings.api_key.trim().is_empty() {
        return Err(OpenAiError::Config("API Key 不能为空".to_string()));
    }
    Ok(())
}

fn ensure_text_auth(settings: &TextSettings) -> Result<(), OpenAiError> {
    if settings.api_key.trim().is_empty() {
        return Err(OpenAiError::Config("文本处理 API Key 不能为空".to_string()));
    }
    Ok(())
}

fn reasoning_effort(mode: ThinkingMode) -> Option<&'static str> {
    match mode {
        ThinkingMode::Default => None,
        ThinkingMode::On => Some("high"),
        ThinkingMode::Off => Some("none"),
    }
}

fn build_response_request<'a>(
    settings: &'a TextSettings,
    input: &'a str,
    instructions: &'a str,
) -> ResponseRequest<'a> {
    let instructions = instructions.trim();
    let reasoning_effort = reasoning_effort(settings.thinking);
    ResponseRequest {
        model: &settings.model,
        input,
        instructions: if instructions.is_empty() {
            None
        } else {
            Some(instructions)
        },
        max_output_tokens: Some(settings.max_output_tokens),
        temperature: Some(settings.temperature),
        top_p: Some(settings.top_p),
        reasoning: reasoning_effort.map(|effort| ReasoningConfig { effort }),
    }
}

fn build_messages_request<'a>(
    settings: &'a TextSettings,
    input: &'a str,
    instructions: &'a str,
) -> MessagesRequest<'a> {
    let instructions = instructions.trim();
    let messages = vec![MessagesMessage {
        role: "user",
        content: input,
    }];

    // 开启扩展思考时，Anthropic 要求 max_tokens > budget_tokens，
    // 且不接受 temperature / top_p。
    let (thinking, max_tokens, temperature, top_p) = match settings.thinking {
        ThinkingMode::Default => (
            None,
            settings.max_output_tokens,
            Some(settings.temperature),
            Some(settings.top_p),
        ),
        ThinkingMode::On => (
            Some(AnthropicThinking::Enabled {
                budget_tokens: ANTHROPIC_THINKING_BUDGET,
            }),
            settings.max_output_tokens.max(ANTHROPIC_THINKING_BUDGET + 1),
            None,
            None,
        ),
        ThinkingMode::Off => (
            Some(AnthropicThinking::Disabled),
            settings.max_output_tokens,
            Some(settings.temperature),
            Some(settings.top_p),
        ),
    };

    MessagesRequest {
        model: &settings.model,
        max_tokens,
        messages,
        system: if instructions.is_empty() {
            None
        } else {
            Some(instructions)
        },
        temperature,
        top_p,
        thinking,
    }
}

fn post_json<T: Serialize + ?Sized>(
    client: &Client,
    url: &str,
    api_key: &str,
    request: &T,
) -> Result<reqwest::blocking::Response, OpenAiError> {
    client
        .post(url)
        .bearer_auth(api_key)
        .json(request)
        .send()
        .map_err(|err| OpenAiError::Request(err.to_string()))
}

fn text_api_root(api_base: &str) -> &str {
    let base = api_base.trim().trim_end_matches('/');
    base.strip_suffix("/chat/completions")
        .or_else(|| base.strip_suffix("/responses"))
        .or_else(|| base.strip_suffix("/messages"))
        .unwrap_or(base)
        .trim_end_matches('/')
}

fn text_endpoint_url(api_base: &str, endpoint: TextEndpoint) -> String {
    format!("{}/{}", text_api_root(api_base), endpoint.path())
}

fn transcription_endpoint_url(api_base: &str) -> String {
    let base = api_base.trim().trim_end_matches('/');
    let root = base
        .strip_suffix("/audio/transcriptions")
        .or_else(|| base.strip_suffix("/audio/translations"))
        .or_else(|| base.strip_suffix("/chat/completions"))
        .or_else(|| base.strip_suffix("/responses"))
        .or_else(|| base.strip_suffix("/messages"))
        .or_else(|| base.strip_suffix("/completions"))
        .or_else(|| base.strip_suffix("/embeddings"))
        .unwrap_or(base)
        .trim_end_matches('/');

    format!("{root}/audio/transcriptions")
}

fn format_transcription_error(status: StatusCode, body: &str, url: &str) -> String {
    let body = body.trim();
    if should_report_transcriptions_unsupported(status, body) {
        let detail = if body.is_empty() {
            String::new()
        } else {
            format!(" 原始响应: {body}")
        };
        return format!(
            "{status}: 当前服务不支持 OpenAI Audio Transcriptions 端点 {url}。如果正在使用 LM Studio，它的 OpenAI 兼容层通常只覆盖文本生成、模型列表和嵌入等接口；请改用支持 POST /v1/audio/transcriptions 的服务，或切换到本应用内置本地转写引擎。{detail}"
        );
    }

    format!("{status}: {body}")
}

fn should_report_transcriptions_unsupported(status: StatusCode, body: &str) -> bool {
    if matches!(
        status,
        StatusCode::NOT_FOUND | StatusCode::METHOD_NOT_ALLOWED
    ) {
        return true;
    }

    let body = body.to_ascii_lowercase();
    body.contains("audio/transcriptions")
        && (body.contains("unsupported")
            || body.contains("unsupport")
            || body.contains("not found")
            || body.contains("unknown endpoint"))
}

fn build_transcription_form(
    settings: &OpenAiSettings,
    filename: &str,
    bytes: Vec<u8>,
) -> Result<multipart::Form, OpenAiError> {
    let mut form = multipart::Form::new()
        .text("model", settings.speech_to_text.model.clone())
        .part(
            "file",
            multipart::Part::bytes(bytes).file_name(filename.to_string()),
        );

    if !settings.speech_to_text.language.trim().is_empty() {
        form = form.text("language", settings.speech_to_text.language.clone());
    }
    if !settings.speech_to_text.prompt.trim().is_empty() {
        form = form.text("prompt", settings.speech_to_text.prompt.clone());
    }
    if !settings.speech_to_text.response_format.trim().is_empty() {
        form = form.text(
            "response_format",
            settings.speech_to_text.response_format.clone(),
        );
    }
    form = form.text(
        "temperature",
        settings.speech_to_text.temperature.to_string(),
    );

    if settings.speech_to_text.stream {
        form = form.text("stream", "true");
    }
    if !settings.speech_to_text.chunking_strategy.trim().is_empty() {
        form = form.text(
            "chunking_strategy",
            settings.speech_to_text.chunking_strategy.clone(),
        );
    }
    for value in &settings.speech_to_text.include {
        form = form.text("include[]", value.clone());
    }
    for granularity in &settings.speech_to_text.timestamp_granularities {
        form = form.text("timestamp_granularities[]", granularity.clone());
    }
    for name in &settings.speech_to_text.known_speaker_names {
        form = form.text("known_speaker_names[]", name.clone());
    }
    for reference in &settings.speech_to_text.known_speaker_references {
        form = form.text("known_speaker_references[]", reference.clone());
    }

    Ok(form)
}

fn extract_output_text(value: &Value) -> Result<String, OpenAiError> {
    if let Some(text) = value
        .pointer("/output/0/content/0/text")
        .and_then(|val| val.as_str())
    {
        return Ok(text.to_string());
    }
    if let Some(text) = value.get("output_text").and_then(|val| val.as_str()) {
        return Ok(text.to_string());
    }
    Err(OpenAiError::Parse("响应中未找到文本输出".to_string()))
}

fn extract_messages_text(value: &Value) -> Result<String, OpenAiError> {
    if let Some(parts) = value.get("content").and_then(|val| val.as_array()) {
        let output = parts
            .iter()
            .filter(|part| part.get("type").and_then(|val| val.as_str()) == Some("text"))
            .filter_map(|part| part.get("text").and_then(|val| val.as_str()))
            .collect::<String>();
        if !output.is_empty() {
            return Ok(output);
        }
    }
    Err(OpenAiError::Parse("响应中未找到文本输出".to_string()))
}

fn parse_streamed_text(body: &str) -> Result<String, OpenAiError> {
    let mut output = String::new();
    for line in body.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with("data:") {
            continue;
        }
        let payload = trimmed.trim_start_matches("data:").trim();
        if payload == "[DONE]" {
            break;
        }
        let value: Value =
            serde_json::from_str(payload).map_err(|err| OpenAiError::Parse(err.to_string()))?;
        if let Some(text) = value.get("text").and_then(|val| val.as_str()) {
            output.push_str(text);
        } else if let Some(text) = value.pointer("/delta/text").and_then(|val| val.as_str()) {
            output.push_str(text);
        }
    }
    Ok(output.trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn text_settings() -> TextSettings {
        TextSettings {
            api_base: "https://api.openai.com/v1".to_string(),
            api_key: "test-key".to_string(),
            model: "gpt-4o-mini".to_string(),
            temperature: 0.5,
            max_output_tokens: 800,
            top_p: 1.0,
            instructions: String::new(),
            thinking: ThinkingMode::Default,
        }
    }

    #[test]
    fn response_request_uses_input_and_instructions() {
        let settings = text_settings();
        let request = build_response_request(&settings, "hello", "Be concise.");
        let value = serde_json::to_value(request).expect("serialize response request");

        assert_eq!(
            value,
            json!({
                "model": "gpt-4o-mini",
                "input": "hello",
                "instructions": "Be concise.",
                "max_output_tokens": 800,
                "temperature": 0.5,
                "top_p": 1.0
            })
        );
    }

    #[test]
    fn response_request_omits_blank_instructions() {
        let settings = text_settings();
        let request = build_response_request(&settings, "hello", "  ");
        let value = serde_json::to_value(request).expect("serialize response request");

        assert!(value.get("instructions").is_none());
    }

    #[test]
    fn messages_request_uses_system_and_user_message() {
        let settings = text_settings();
        let request = build_messages_request(&settings, "hello", "Be concise.");
        let value = serde_json::to_value(request).expect("serialize messages request");

        assert_eq!(
            value,
            json!({
                "model": "gpt-4o-mini",
                "messages": [
                    { "role": "user", "content": "hello" }
                ],
                "system": "Be concise.",
                "max_tokens": 800,
                "temperature": 0.5,
                "top_p": 1.0
            })
        );
    }

    #[test]
    fn messages_request_omits_blank_system() {
        let settings = text_settings();
        let value = serde_json::to_value(build_messages_request(&settings, "hello", "  "))
            .expect("serialize messages request");
        assert!(value.get("system").is_none());
    }

    #[test]
    fn response_request_includes_reasoning_when_thinking_toggled() {
        let mut settings = text_settings();
        settings.thinking = ThinkingMode::Off;
        let value = serde_json::to_value(build_response_request(&settings, "hello", ""))
            .expect("serialize response request");
        assert_eq!(value["reasoning"]["effort"], json!("none"));

        settings.thinking = ThinkingMode::On;
        let value = serde_json::to_value(build_response_request(&settings, "hello", ""))
            .expect("serialize response request");
        assert_eq!(value["reasoning"]["effort"], json!("high"));
    }

    #[test]
    fn messages_request_omits_thinking_by_default() {
        let settings = text_settings();
        let value = serde_json::to_value(build_messages_request(&settings, "hello", ""))
            .expect("serialize messages request");

        assert!(value.get("thinking").is_none());
        assert_eq!(value["temperature"], json!(0.5));
        assert_eq!(value["top_p"], json!(1.0));
    }

    #[test]
    fn messages_request_thinking_off_sends_disabled() {
        let mut settings = text_settings();
        settings.thinking = ThinkingMode::Off;
        let value = serde_json::to_value(build_messages_request(&settings, "hello", ""))
            .expect("serialize messages request");
        assert_eq!(value["thinking"], json!({ "type": "disabled" }));
        assert_eq!(value["temperature"], json!(0.5));
    }

    #[test]
    fn messages_request_thinking_on_enables_budget_and_drops_sampling() {
        let mut settings = text_settings();
        settings.thinking = ThinkingMode::On;
        settings.max_output_tokens = 100;
        let value = serde_json::to_value(build_messages_request(&settings, "hello", ""))
            .expect("serialize messages request");
        assert_eq!(
            value["thinking"],
            json!({ "type": "enabled", "budget_tokens": 1024 })
        );
        // max_tokens 必须大于 budget_tokens
        assert!(value["max_tokens"].as_u64().expect("max_tokens") > 1024);
        // 扩展思考开启时 Anthropic 不接受 temperature / top_p
        assert!(value.get("temperature").is_none());
        assert!(value.get("top_p").is_none());
    }

    #[test]
    fn text_endpoint_url_normalizes_explicit_endpoint_paths() {
        assert_eq!(
            text_endpoint_url(
                "https://api.example.com/v1/chat/completions",
                TextEndpoint::Responses
            ),
            "https://api.example.com/v1/responses"
        );
        assert_eq!(
            text_endpoint_url(
                "https://api.example.com/v1/responses",
                TextEndpoint::Messages
            ),
            "https://api.example.com/v1/messages"
        );
        assert_eq!(
            text_endpoint_url("https://api.anthropic.com/v1/messages", TextEndpoint::Messages),
            "https://api.anthropic.com/v1/messages"
        );
    }

    #[test]
    fn transcription_endpoint_url_normalizes_explicit_endpoint_paths() {
        assert_eq!(
            transcription_endpoint_url("https://api.example.com/v1"),
            "https://api.example.com/v1/audio/transcriptions"
        );
        assert_eq!(
            transcription_endpoint_url("https://api.example.com/v1/audio/transcriptions"),
            "https://api.example.com/v1/audio/transcriptions"
        );
        assert_eq!(
            transcription_endpoint_url("http://localhost:1234/v1/chat/completions"),
            "http://localhost:1234/v1/audio/transcriptions"
        );
        assert_eq!(
            transcription_endpoint_url("http://localhost:1234/v1/responses"),
            "http://localhost:1234/v1/audio/transcriptions"
        );
    }

    #[test]
    fn transcriptions_unsupported_formats_actionable_error() {
        let error = format_transcription_error(
            StatusCode::METHOD_NOT_ALLOWED,
            r#"{"error":"UNSUPPORT"}"#,
            "http://localhost:1234/v1/audio/transcriptions",
        );

        assert!(error.contains("不支持 OpenAI Audio Transcriptions"));
        assert!(error.contains("LM Studio"));
        assert!(error.contains("POST /v1/audio/transcriptions"));
    }

    #[test]
    fn transcription_error_keeps_regular_server_error() {
        let error = format_transcription_error(
            StatusCode::BAD_REQUEST,
            r#"{"error":"missing model"}"#,
            "https://api.example.com/v1/audio/transcriptions",
        );

        assert_eq!(error, r#"400 Bad Request: {"error":"missing model"}"#);
    }

    #[test]
    fn messages_text_extracts_text_parts_and_skips_thinking() {
        let value = json!({
            "content": [
                { "type": "thinking", "thinking": "internal reasoning" },
                { "type": "text", "text": "polished " },
                { "type": "text", "text": "text" }
            ]
        });

        assert_eq!(
            extract_messages_text(&value).expect("messages text"),
            "polished text"
        );
    }

    #[test]
    fn model_ids_extract_sorts_and_dedups() {
        let value = json!({
            "data": [
                { "id": "gpt-b" },
                { "id": "gpt-a" },
                { "id": "gpt-b" },
                { "object": "model" }
            ]
        });
        assert_eq!(extract_model_ids(&value), vec!["gpt-a", "gpt-b"]);
    }

    #[test]
    fn model_ids_empty_on_unexpected_shape() {
        assert!(extract_model_ids(&json!({ "models": [] })).is_empty());
        assert!(extract_model_ids(&json!({})).is_empty());
    }

    #[test]
    fn messages_text_errors_without_text_parts() {
        let value = json!({
            "content": [ { "type": "thinking", "thinking": "only thinking" } ]
        });
        assert!(extract_messages_text(&value).is_err());
    }
}
