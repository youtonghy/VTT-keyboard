use super::model::{metal_file_download_urls, spec_for_local_model, LocalModelSpec};
use super::sherpa::{
    normalize_language, normalize_transcript_mode, read_wav_as_mono_f32, SherpaResult,
};
use crate::sensevoice::SenseVoiceError;
use reqwest::blocking::Client;
use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

const TARGET_SAMPLE_RATE: u32 = 16_000;

static LOADED_MODEL_DIR: OnceLock<Mutex<Option<PathBuf>>> = OnceLock::new();

fn loaded_slot() -> &'static Mutex<Option<PathBuf>> {
    LOADED_MODEL_DIR.get_or_init(|| Mutex::new(None))
}

#[cfg(cohere_metal_enabled)]
mod ffi {
    use std::ffi::{c_char, c_float, c_int};

    extern "C" {
        pub fn cohere_metal_is_available() -> c_int;
        pub fn cohere_metal_load(model_dir: *const c_char, err_out: *mut *mut c_char) -> c_int;
        pub fn cohere_metal_unload();
        pub fn cohere_metal_keep_warm() -> c_int;
        pub fn cohere_metal_transcribe(
            model_dir: *const c_char,
            samples: *const c_float,
            sample_count: c_int,
            language: *const c_char,
            mode: *const c_char,
            text_out: *mut *mut c_char,
            err_out: *mut *mut c_char,
        ) -> c_int;
        pub fn cohere_metal_free_c_string(pointer: *mut c_char);
    }
}

/// 当前运行环境是否支持 CohereMetal GPU 推理（Apple Silicon + macOS 26+ + Metal 设备可用）。
pub fn is_available() -> bool {
    #[cfg(cohere_metal_enabled)]
    {
        unsafe { ffi::cohere_metal_is_available() != 0 }
    }
    #[cfg(not(cohere_metal_enabled))]
    {
        false
    }
}

pub fn runtime_model_dir(models_root: &Path, spec: &LocalModelSpec) -> PathBuf {
    models_root.join(spec.model_id)
}

pub fn model_is_ready(models_root: &Path, spec: &LocalModelSpec) -> bool {
    let model_dir = runtime_model_dir(models_root, spec);
    spec.required_files.iter().all(|file| {
        let path = model_dir.join(file);
        fs::metadata(&path).map(|m| m.is_file() && m.len() > 0).unwrap_or(false)
    })
}

pub fn loaded_model_dir() -> Option<PathBuf> {
    loaded_slot()
        .lock()
        .ok()
        .and_then(|slot| slot.clone())
}

pub fn is_loaded(models_root: &Path, local_model: &str) -> bool {
    let spec = spec_for_local_model(local_model);
    loaded_model_dir()
        .map(|dir| dir == runtime_model_dir(models_root, spec))
        .unwrap_or(false)
}

/// 下载 CohereMetal 权重目录所需的全部文件（Hugging Face 主源 + hf-mirror 回退）。
pub fn prepare_model<F>(
    models_root: &Path,
    local_model: &str,
    mut on_progress: F,
) -> Result<(), SenseVoiceError>
where
    F: FnMut(&str, Option<u8>, Option<u64>, Option<u64>),
{
    if !is_available() {
        return Err(SenseVoiceError::Config(
            "Cohere Metal GPU 模型需要 Apple Silicon 与 macOS 26 及以上系统".to_string(),
        ));
    }

    let spec = spec_for_local_model(local_model);
    if model_is_ready(models_root, spec) {
        return Ok(());
    }

    let model_dir = runtime_model_dir(models_root, spec);
    fs::create_dir_all(&model_dir).map_err(|err| SenseVoiceError::Io(err.to_string()))?;

    for file_name in spec.required_files {
        let dest_path = model_dir.join(file_name);
        if fs::metadata(&dest_path)
            .map(|m| m.is_file() && m.len() > 0)
            .unwrap_or(false)
        {
            continue;
        }
        on_progress(
            &format!("Downloading {}/{}", spec.model_id, file_name),
            Some(0),
            Some(0),
            None,
        );
        download_file_with_fallback(&dest_path, spec, file_name, &mut on_progress)?;
    }

    if !model_is_ready(models_root, spec) {
        return Err(SenseVoiceError::Io("Cohere Metal 模型文件下载后不完整".to_string()));
    }
    Ok(())
}

pub fn load_runtime(models_root: &Path, local_model: &str) -> Result<(), SenseVoiceError> {
    if !is_available() {
        return Err(SenseVoiceError::Config(
            "Cohere Metal GPU 模型需要 Apple Silicon 与 macOS 26 及以上系统".to_string(),
        ));
    }
    let spec = spec_for_local_model(local_model);
    let model_dir = runtime_model_dir(models_root, spec);
    if !model_is_ready(models_root, spec) {
        return Err(SenseVoiceError::Config(format!(
            "{} 模型尚未下载",
            spec.display_name
        )));
    }

    if loaded_model_dir().as_deref() == Some(model_dir.as_path()) {
        return Ok(());
    }

    #[cfg(cohere_metal_enabled)]
    {
        use std::ffi::CString;
        let c_dir = CString::new(model_dir.to_string_lossy().as_ref())
            .map_err(|_| SenseVoiceError::Config("模型路径包含非法空字符".to_string()))?;
        let mut err_ptr: *mut std::ffi::c_char = std::ptr::null_mut();
        let ok = unsafe { ffi::cohere_metal_load(c_dir.as_ptr(), &mut err_ptr) };
        if ok == 0 {
            let msg = take_c_string(err_ptr)
                .unwrap_or_else(|| format!("加载 {} 失败", spec.display_name));
            return Err(SenseVoiceError::Process(msg));
        }
        if let Ok(mut slot) = loaded_slot().lock() {
            *slot = Some(model_dir);
        }
        Ok(())
    }

    #[cfg(not(cohere_metal_enabled))]
    {
        let _ = model_dir;
        Err(SenseVoiceError::Config(
            "当前构建未启用 Cohere Metal GPU 引擎".to_string(),
        ))
    }
}

pub fn unload_runtime() {
    #[cfg(cohere_metal_enabled)]
    unsafe {
        ffi::cohere_metal_unload();
    }
    if let Ok(mut slot) = loaded_slot().lock() {
        *slot = None;
    }
}

/// 唤醒 Apple Silicon GPU 频率，避免空闲后首条语音转写延迟升高。
pub fn keep_warm() {
    #[cfg(cohere_metal_enabled)]
    {
        if loaded_model_dir().is_some() {
            unsafe {
                let _ = ffi::cohere_metal_keep_warm();
            }
        }
    }
}

pub fn transcribe_wav(
    models_root: &Path,
    local_model: &str,
    language: &str,
    transcript_mode: &str,
    audio_path: &Path,
) -> Result<SherpaResult, SenseVoiceError> {
    if !is_available() {
        return Err(SenseVoiceError::Config(
            "Cohere Metal GPU 模型需要 Apple Silicon 与 macOS 26 及以上系统".to_string(),
        ));
    }
    let spec = spec_for_local_model(local_model);
    let model_dir = runtime_model_dir(models_root, spec);
    if !model_is_ready(models_root, spec) {
        return Err(SenseVoiceError::Config(format!(
            "{} 模型尚未下载",
            spec.display_name
        )));
    }

    let (samples, sample_rate) = read_wav_as_mono_f32(audio_path)?;
    let samples_16k = resample_linear(&samples, sample_rate, TARGET_SAMPLE_RATE);
    let normalized_language = normalize_language(spec, language);
    let normalized_mode = normalize_transcript_mode(transcript_mode);

    #[cfg(cohere_metal_enabled)]
    {
        use std::ffi::CString;
        let c_dir = CString::new(model_dir.to_string_lossy().as_ref())
            .map_err(|_| SenseVoiceError::Config("模型路径包含非法空字符".to_string()))?;
        let c_lang = CString::new(normalized_language.as_str())
            .map_err(|_| SenseVoiceError::Config("语言参数包含非法字符".to_string()))?;
        let c_mode = CString::new(normalized_mode)
            .map_err(|_| SenseVoiceError::Config("转写风格参数包含非法字符".to_string()))?;

        let count = i32::try_from(samples_16k.len())
            .map_err(|_| SenseVoiceError::Io("音频片段过长".to_string()))?;
        let mut text_ptr: *mut std::ffi::c_char = std::ptr::null_mut();
        let mut err_ptr: *mut std::ffi::c_char = std::ptr::null_mut();

        let ok = unsafe {
            ffi::cohere_metal_transcribe(
                c_dir.as_ptr(),
                samples_16k.as_ptr(),
                count,
                c_lang.as_ptr(),
                c_mode.as_ptr(),
                &mut text_ptr,
                &mut err_ptr,
            )
        };
        if ok == 0 {
            let msg = take_c_string(err_ptr)
                .unwrap_or_else(|| format!("{} 推理失败", spec.display_name));
            return Err(SenseVoiceError::Process(msg));
        }
        if let Ok(mut slot) = loaded_slot().lock() {
            *slot = Some(model_dir);
        }
        let text = take_c_string(text_ptr).unwrap_or_default();
        Ok(SherpaResult {
            text,
            alignment: None,
        })
    }

    #[cfg(not(cohere_metal_enabled))]
    {
        let _ = (model_dir, samples_16k, normalized_language, normalized_mode);
        Err(SenseVoiceError::Config(
            "当前构建未启用 Cohere Metal GPU 引擎".to_string(),
        ))
    }
}

#[cfg(cohere_metal_enabled)]
fn take_c_string(ptr: *mut std::ffi::c_char) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    let result = unsafe {
        let text = std::ffi::CStr::from_ptr(ptr).to_string_lossy().into_owned();
        ffi::cohere_metal_free_c_string(ptr);
        text
    };
    Some(result)
}

fn download_file_with_fallback<F>(
    dest_path: &Path,
    spec: &LocalModelSpec,
    file_name: &str,
    on_progress: &mut F,
) -> Result<(), SenseVoiceError>
where
    F: FnMut(&str, Option<u8>, Option<u64>, Option<u64>),
{
    let urls = metal_file_download_urls(spec, file_name);
    let part_path = dest_path.with_extension(format!(
        "{}.part",
        dest_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("bin")
    ));
    let mut last_error = String::new();
    for url in &urls {
        match download_single_file(&part_path, url, file_name, on_progress) {
            Ok(()) => {
                fs::rename(&part_path, dest_path)
                    .map_err(|err| SenseVoiceError::Io(err.to_string()))?;
                return Ok(());
            }
            Err(err) => {
                let _ = fs::remove_file(&part_path);
                last_error = format!("{url}: {err}");
            }
        }
    }
    Err(SenseVoiceError::Request(format!(
        "Cohere Metal 模型文件 {file_name} 下载失败: {last_error}"
    )))
}

fn download_single_file<F>(
    part_path: &Path,
    url: &str,
    file_name: &str,
    on_progress: &mut F,
) -> Result<(), SenseVoiceError>
where
    F: FnMut(&str, Option<u8>, Option<u64>, Option<u64>),
{
    let client = Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|err| SenseVoiceError::Request(err.to_string()))?;
    let mut response = client
        .get(url)
        .send()
        .map_err(|err| SenseVoiceError::Request(err.to_string()))?;
    if !response.status().is_success() {
        return Err(SenseVoiceError::Request(format!(
            "failed to download {file_name}: {}",
            response.status()
        )));
    }

    let total = response.content_length();
    let file = File::create(part_path).map_err(|err| SenseVoiceError::Io(err.to_string()))?;
    let mut writer = BufWriter::new(file);
    let mut downloaded = 0_u64;
    let mut buf = [0_u8; 64 * 1024];
    let is_weights = file_name == "weights.bin";
    loop {
        let read = response
            .read(&mut buf)
            .map_err(|err| SenseVoiceError::Io(err.to_string()))?;
        if read == 0 {
            break;
        }
        writer
            .write_all(&buf[..read])
            .map_err(|err| SenseVoiceError::Io(err.to_string()))?;
        downloaded += read as u64;
        if is_weights {
            let percent =
                total.map(|value| ((downloaded as f64 / value as f64) * 98.0).round() as u8);
            if let Some(total) = total {
                on_progress(
                    &format!(
                        "Downloaded {} / {} MB",
                        downloaded / 1024 / 1024,
                        total / 1024 / 1024
                    ),
                    percent,
                    Some(downloaded),
                    Some(total),
                );
            } else {
                on_progress(
                    &format!("Downloaded {} MB", downloaded / 1024 / 1024),
                    None,
                    Some(downloaded),
                    None,
                );
            }
        }
    }
    writer
        .flush()
        .map_err(|err| SenseVoiceError::Io(err.to_string()))?;
    Ok(())
}

/// 将任意采样率的单声道浮点音频线性重采样到目标采样率（CohereMetal 要求 16 kHz）。
pub(crate) fn resample_linear(samples: &[f32], src_rate: u32, dst_rate: u32) -> Vec<f32> {
    if samples.is_empty() || src_rate == 0 || dst_rate == 0 || src_rate == dst_rate {
        return samples.to_vec();
    }
    let ratio = src_rate as f64 / dst_rate as f64;
    let out_len = ((samples.len() as f64) / ratio).round().max(1.0) as usize;
    let mut out = Vec::with_capacity(out_len);
    let last_index = samples.len() - 1;
    for i in 0..out_len {
        let src_pos = i as f64 * ratio;
        let idx = (src_pos.floor() as usize).min(last_index);
        let next = (idx + 1).min(last_index);
        let frac = (src_pos - idx as f64) as f32;
        let value = samples[idx] + (samples[next] - samples[idx]) * frac;
        out.push(value);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sensevoice::model::{
        spec_for_local_model, LOCAL_MODEL_COHERE_METAL_2B, LOCAL_MODEL_COHERE_METAL_NANO,
    };

    #[test]
    fn resample_linear_preserves_matching_rate_and_empty_audio() {
        let input = vec![0.1, -0.2, 0.3];
        assert_eq!(resample_linear(&input, 16_000, 16_000), input);
        assert!(resample_linear(&[], 48_000, 16_000).is_empty());
    }

    #[test]
    fn resample_linear_downsamples_48k_to_16k() {
        let input: Vec<f32> = (0..480).map(|i| i as f32 / 480.0).collect();
        let output = resample_linear(&input, 48_000, 16_000);
        assert_eq!(output.len(), 160);
        assert!((output[0] - input[0]).abs() < 1e-6);
        assert!((output[80] - input[240]).abs() < 1e-4);
    }

    #[test]
    fn metal_availability_matches_compile_cfg_on_supported_host() {
        #[cfg(not(cohere_metal_enabled))]
        assert!(!is_available());
    }

    #[test]
    fn metal_download_urls_have_hf_and_mirror() {
        for key in [LOCAL_MODEL_COHERE_METAL_NANO, LOCAL_MODEL_COHERE_METAL_2B] {
            let spec = spec_for_local_model(key);
            let urls = metal_file_download_urls(spec, "weights.bin");
            assert_eq!(urls.len(), 2);
            assert!(urls[0].starts_with("https://huggingface.co/beingpax/VoiceInk-Cohere-Metal/"));
            assert!(urls[1].starts_with("https://hf-mirror.com/beingpax/VoiceInk-Cohere-Metal/"));
            assert!(urls[0].ends_with(&format!("/{}/weights.bin", spec.model_id)));
        }
    }

    /// 真实 Metal GPU 推理基准测试（默认忽略）：
    /// VTT_MODELS_ROOT=<模型目录> VTT_TEST_WAV=<WAV 路径>
    /// VTT_TEST_MODEL=cohere-metal-nano-q8 cargo test --release --lib transcribe_with_cohere_metal_real_model -- --ignored --nocapture
    #[test]
    #[ignore]
    fn transcribe_with_cohere_metal_real_model() {
        assert!(is_available(), "CohereMetal is not available on this host");
        let root = std::path::PathBuf::from(
            std::env::var("VTT_MODELS_ROOT").expect("set VTT_MODELS_ROOT"),
        );
        let wav =
            std::path::PathBuf::from(std::env::var("VTT_TEST_WAV").expect("set VTT_TEST_WAV"));
        let model = std::env::var("VTT_TEST_MODEL")
            .unwrap_or_else(|_| LOCAL_MODEL_COHERE_METAL_NANO.to_string());
        let language = std::env::var("VTT_TEST_LANGUAGE").unwrap_or_else(|_| "auto".to_string());
        let mode =
            std::env::var("VTT_TEST_TRANSCRIPT_MODE").unwrap_or_else(|_| "clean".to_string());

        let t0 = std::time::Instant::now();
        load_runtime(&root, &model).expect("load CohereMetal model");
        let load_ms = t0.elapsed().as_secs_f64() * 1000.0;

        let t1 = std::time::Instant::now();
        let first = transcribe_wav(&root, &model, &language, &mode, &wav).expect("first pass");
        let first_ms = t1.elapsed().as_secs_f64() * 1000.0;

        let t2 = std::time::Instant::now();
        let second = transcribe_wav(&root, &model, &language, &mode, &wav).expect("warm pass");
        let warm_ms = t2.elapsed().as_secs_f64() * 1000.0;

        println!(
            "CohereMetal [{model}] lang={language} mode={mode} load={load_ms:.1}ms first={first_ms:.1}ms warm={warm_ms:.1}ms\n  text: {}",
            second.text
        );
        assert!(!first.text.trim().is_empty());
        assert_eq!(first.text, second.text);
    }
}
