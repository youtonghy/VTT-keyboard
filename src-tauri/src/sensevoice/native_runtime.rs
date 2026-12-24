use super::{cohere_metal, model::spec_for_local_model, sherpa, SenseVoiceError};
use crate::settings::{Settings, TranscriptionAlignment, TranscriptionProvider};
use std::fs;
use std::path::{Path, PathBuf};

pub fn set_models_root(models_root: PathBuf) {
    sherpa::set_models_root(models_root);
}

pub fn get_models_root() -> Option<PathBuf> {
    sherpa::get_models_root()
}

/// 在指定根目录下判定模型文件是否完整就绪
pub fn model_is_ready_in(models_root: &Path, local_model: &str) -> bool {
    let spec = spec_for_local_model(local_model);
    if spec.kind.is_metal_gpu() {
        cohere_metal::model_is_ready(models_root, spec)
    } else {
        sherpa::model_is_ready(models_root, spec)
    }
}

/// 指定模型的文件是否已完整下载
pub fn model_files_ready(local_model: &str) -> bool {
    let Some(root) = get_models_root() else {
        return false;
    };
    model_is_ready_in(&root, local_model)
}

pub fn is_loaded(models_root: &Path, local_model: &str) -> bool {
    let spec = spec_for_local_model(local_model);
    if spec.kind.is_metal_gpu() {
        cohere_metal::is_loaded(models_root, spec.model_key)
    } else {
        sherpa::is_loaded(models_root, spec.model_key)
    }
}

pub fn has_loaded_runtime() -> bool {
    sherpa::loaded_model_dir().is_some() || cohere_metal::loaded_model_dir().is_some()
}

pub fn prepare_model<F>(
    local_model: &str,
    models_root: &Path,
    on_progress: F,
) -> Result<(), SenseVoiceError>
where
    F: FnMut(&str, Option<u8>, Option<u64>, Option<u64>),
{
    let spec = spec_for_local_model(local_model);
    if spec.kind.is_metal_gpu() {
        cohere_metal::prepare_model(models_root, spec.model_key, on_progress)
    } else {
        sherpa::prepare_model(models_root, spec.model_key, on_progress)
    }
}

pub fn load(local_model: &str, models_root: &Path, language: &str) -> Result<(), SenseVoiceError> {
    let spec = spec_for_local_model(local_model);
    if spec.kind.is_metal_gpu() {
        // 切入 Metal 引擎前释放 sherpa 常驻实例，避免双大模型内存峰值叠加
        sherpa::unload_runtime();
        cohere_metal::load_runtime(models_root, spec.model_key)
    } else {
        cohere_metal::unload_runtime();
        sherpa::load_runtime(models_root, spec.model_key, language)
    }
}

pub fn unload(_local_model: &str) {
    unload_all();
}

pub fn unload_all() {
    sherpa::unload_runtime();
    cohere_metal::unload_runtime();
}

/// 录音开始时异步预热 Metal GPU 频率，避免空闲降频影响松开快捷键后的首句延迟。
pub fn keep_warm_async(settings: &Settings) {
    if settings.provider != TranscriptionProvider::Sensevoice || !settings.sensevoice.enabled {
        return;
    }
    let spec = spec_for_local_model(&settings.sensevoice.local_model);
    if !spec.kind.is_metal_gpu() || cohere_metal::loaded_model_dir().is_none() {
        return;
    }
    std::thread::spawn(cohere_metal::keep_warm);
}

/// 卸载并删除指定模型的全部文件（模型目录与残留的下载包）
pub fn remove_model_files(local_model: &str) -> Result<(), SenseVoiceError> {
    unload_all();
    let Some(root) = get_models_root() else {
        return Ok(());
    };
    let spec = spec_for_local_model(local_model);
    let model_dir = if spec.kind.is_metal_gpu() {
        cohere_metal::runtime_model_dir(&root, spec)
    } else {
        sherpa::runtime_model_dir(&root, spec)
    };
    if model_dir.exists() {
        fs::remove_dir_all(&model_dir)
            .map_err(|err| SenseVoiceError::Io(format!("删除模型目录失败: {err}")))?;
    }
    if !spec.archive_name.is_empty() {
        let archive_path = root.join(spec.archive_name);
        if archive_path.exists() {
            fs::remove_file(&archive_path)
                .map_err(|err| SenseVoiceError::Io(format!("删除模型包失败: {err}")))?;
        }
    }
    Ok(())
}

pub fn transcribe_wav(
    local_model: &str,
    language: &str,
    transcript_mode: &str,
    audio_path: &Path,
) -> Result<NativeRuntimeTranscription, SenseVoiceError> {
    let models_root = get_models_root()
        .ok_or_else(|| SenseVoiceError::Config("本地模型目录尚未初始化".to_string()))?;
    let spec = spec_for_local_model(local_model);
    let result = if spec.kind.is_metal_gpu() {
        sherpa::unload_runtime();
        cohere_metal::transcribe_wav(
            &models_root,
            spec.model_key,
            language,
            transcript_mode,
            audio_path,
        )?
    } else {
        cohere_metal::unload_runtime();
        sherpa::transcribe_wav(
            &models_root,
            spec.model_key,
            language,
            transcript_mode,
            audio_path,
        )?
    };
    Ok(NativeRuntimeTranscription {
        text: result.text,
        alignment: result.alignment,
    })
}

pub struct NativeRuntimeTranscription {
    pub text: String,
    pub alignment: Option<TranscriptionAlignment>,
}
