# VTT Keyboard

**Language:** [English](#english) | [简体中文](#simplified-chinese)

<a id="english"></a>

## English

VTT Keyboard is a desktop voice-to-text keyboard tool built with Tauri. It combines a React frontend with a Rust backend, supports cloud transcription providers and local model runtimes, and is designed for quickly turning speech into text from a desktop app.

## Requirements

- Rust toolchain
- Bun

## Local Speech Recognition (sherpa-onnx)

Local mode runs ONNX models in-process via sherpa-onnx, with no external runtime required.

1. Open the app settings and choose `Local Model` as the provider.
2. Pick a model in the `Local Model` dropdown — the model package is downloaded automatically after selection.
3. Click `Load Model` to load it into memory, or just start recording: the model is loaded on demand.

## Local Models

All local models are pre-packaged ONNX archives published by the sherpa-onnx project (GitHub Releases, with a ModelScope mirror fallback):

- `SenseVoice-Small` — Chinese, English, Japanese, Korean, Cantonese, with punctuation and inverse text normalization. Sizes: int8 (default, ~155MB) / fp32 (~1GB)
- `Paraformer-zh` — Chinese-focused. Sizes: small (~74MB) / large int8 (~217MB) / large fp32 (~784MB)
- `FireRedASR` — Chinese/English with dialect support. Sizes: ASR2-CTC int8 (~497MB) / Large AED int8 (~1.4GB, slower)
- `Fun-ASR-Nano` — newest high-quality Chinese model, slower on CPU. Sizes: int8 (~803MB) / fp32 (~1.3GB)
- `Parakeet TDT` — NVIDIA Parakeet TDT 0.6B v3, high accuracy for English and 25 European languages; no Chinese. Size: int8 (~465MB, about 2GB RAM while loaded)
- `Moonshine` — English only, very fast and small. Sizes: tiny (~28MB) / base (~106MB). Long recordings are split into segments of at most 20s.
- `Nemotron` — NVIDIA Nemotron Speech Streaming 0.6B. Streaming: while you hold the shortcut, recognized text appears live in the status overlay, and the final text is ready about 0.2s after release. Sizes: English (~442MB) / 3.5 multilingual including Chinese (~453MB). Live text needs the model to be loaded before recording starts; otherwise the recording is transcribed after release.
- `Cohere Transcribe 2` — Cohere Transcribe 2.0 (14 languages including Chinese, English, Japanese, Korean, and major European languages) with automatic language detection and `clean` / `verbatim` transcript modes. On Apple Silicon Macs with macOS 26+, runs natively on the GPU via Metal 4 (`Nano 8-bit` ~490MB / `2.15B 4-bit` ~1.32GB, pre-exported Hugging Face bundles with `hf-mirror.com` fallback); on other platforms and older macOS versions, runs via sherpa-onnx CPU (`Nano int8` ~492MB / `Nano fp32` ~613MB). Long recordings are split into segments of at most 35s.

Pick the model family first, then its size; each size is downloaded separately.

Recordings longer than the segment length (Settings → Recording, at most 20s for Moonshine and 35s for Cohere Transcribe 2) are split at the quietest point before the limit, so words are not cut in half.

Downloads are stored under the app local data `sensevoice/models` directory. Switching back to a previously downloaded model reuses the local files without re-downloading.

## Desktop app icons

Desktop packages use the light icon by default. To package the dark icon, run `bun tauri build --config src-tauri/tauri.dark-icon.conf.json`. The desktop variant is selected at build time, and the browser tab icon follows the system appearance. The 1024 × 1024 masters are in `src-tauri/icons/source/`.

## Release and Updater Signing

GitHub Actions release builds require updater signing secrets:

- `TAURI_SIGNING_PRIVATE_KEY`: updater private key content or a path available in CI
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: password matching that private key

The workflow runs a small `tauri signer sign` smoke test before `tauri build`, so secret mismatches fail fast instead of failing only after packaging completes.

Release CI also pre-downloads the `sherpa-onnx` native static archive and exposes it through `SHERPA_ONNX_ARCHIVE_DIR`, so `sherpa-onnx-sys` does not need to fetch prebuilt libraries during its own build script.

If a local build hits upstream GitHub release instability, you can reuse the same fallback:

- Set `SHERPA_ONNX_ARCHIVE_DIR` to a directory containing the expected `sherpa-onnx` archive for your target.
- Or set `SHERPA_ONNX_LIB_DIR` to an already extracted `lib` directory for that target.

The app links Sherpa-ONNX statically on supported desktop targets, so Windows installers do not need to ship `sherpa-onnx-c-api.dll` separately at runtime.

## Linux Support

| Desktop | Global shortcut | Auto paste | Status overlay |
|---|---|---|---|
| X11 (any) | ✅ | ✅ | ✅ |
| KDE Plasma 6 (Wayland) | ✅ portal | ✅ portal | ✅ needs `gtk-layer-shell` |
| GNOME 48+ (Wayland) | ✅ portal | ✅ portal | notifications |
| GNOME ≤47 (Wayland) | `--toggle-recording` | ✅ portal | notifications |
| Hyprland / sway | `--toggle-recording` | needs `wtype` or `ydotool` | ✅ needs `gtk-layer-shell` |

- On Wayland, shortcuts and key simulation go through XDG Desktop Portals. The first auto paste asks for remote-input permission once; the grant is remembered.
- If the desktop cannot register app shortcuts, bind `vtt-keyboard --toggle-recording` to a key in the system settings or compositor config (tap-to-toggle only). For AppImage installs use the AppImage path instead of `vtt-keyboard`; the Shortcut page shows the exact command.
- If no paste backend is available, the result stays on the clipboard and a notification asks you to paste manually.
- `General > Paste shortcut` (Linux only) selects Ctrl+V, Ctrl+Shift+V or Shift+Insert. Shift+Insert works in terminals and also fills the middle-click selection.
- Optional runtime packages: `gtk-layer-shell` (Wayland overlay), `wtype` or `ydotool` (paste on wlroots compositors).

## Runtime Notes

- Model cache directory: app local data `sensevoice/models`

## Code Structure

```text
.
├─ src/                          # React UI layer
│  ├─ components/                # Reusable UI components
│  ├─ hooks/                     # UI state and side-effect hooks
│  ├─ i18n/                      # i18n bootstrap and locale resources
│  │  └─ locales/
│  ├─ types/                     # Shared TypeScript types
│  ├─ App.tsx                    # Main app entry component
│  └─ main.tsx                   # Frontend bootstrap
├─ src-tauri/                    # Tauri/Rust backend
│  ├─ src/
│  │  ├─ main.rs                 # Tauri app startup
│  │  ├─ lib.rs                  # Command registration and app wiring
│  │  ├─ settings.rs             # Persistent settings management
│  │  ├─ recorder.rs             # Audio capture
│  │  ├─ processing.rs           # Audio processing pipeline
│  │  ├─ transcription_dispatcher.rs # Transcription routing
│  │  ├─ openai.rs               # OpenAI provider integration
│  │  ├─ volcengine.rs           # Volcengine provider integration
│  │  └─ sensevoice/             # Local ASR model manager/client (sherpa-onnx)
│  ├─ native/                    # Platform-specific native overlay code
│  ├─ capabilities/              # Tauri capability definitions
│  └─ tauri.conf.json            # Tauri app config
├─ public/                       # Static assets
└─ package.json                  # Frontend scripts/dependencies
```

## Development

```bash
bun install
bun run tauri dev
```

## Validation

```bash
bun run build
cd src-tauri
cargo check
```

<a id="simplified-chinese"></a>

## 简体中文

VTT Keyboard 是一款桌面语音转文字键盘工具，基于 Tauri 构建。项目使用 React 作为前端、Rust 作为后端，支持云端转写服务和本地模型运行时，适合在桌面端快速把语音转换成文本。

## 环境要求

- Rust toolchain
- Bun

## 本地语音识别（sherpa-onnx）

本地模式通过 sherpa-onnx 在进程内运行 ONNX 模型，无需任何外部运行时。

1. 打开应用设置，将转写引擎切换为“本地模型”。
2. 在“本地模型”下拉中选择模型 —— 选中后会自动下载对应的模型包。
3. 点击“加载模型”将其载入内存，或直接开始录音：模型会按需自动加载。

## 本地模型

所有本地模型均为 sherpa-onnx 项目官方预打包的 ONNX 归档（主用 GitHub Releases，失败时回退 ModelScope 镜像）：

- `SenseVoice-Small`——支持中/英/日/韩/粤语，自带标点与数字规范化。规模：int8（默认，约 155MB）/ fp32（约 1GB）
- `Paraformer-zh`——中文模型。规模：small（约 74MB）/ large int8（约 217MB）/ large fp32（约 784MB）
- `FireRedASR`——中英文并支持多种方言。规模：ASR2-CTC int8（约 497MB）/ Large AED int8（约 1.4GB，较慢）
- `Fun-ASR-Nano`——最新的高质量中文模型，CPU 上较慢。规模：int8（约 803MB）/ fp32（约 1.3GB）
- `Parakeet TDT`——NVIDIA Parakeet TDT 0.6B v3，英文和 25 种欧洲语言准确率高，不支持中文。规模：int8（约 465MB，加载后内存约 2GB）
- `Moonshine`——仅英文，体积小、速度极快。规模：tiny（约 28MB）/ base（约 106MB）。长录音会切成不超过 20 秒的段。
- `Nemotron`——NVIDIA Nemotron Speech Streaming 0.6B，流式模型：按住快捷键说话时，识别文字会实时显示在状态浮窗中，松开后约 0.2 秒得到最终结果。规模：英文（约 442MB）/ 3.5 多语言含中文（约 453MB）。实时显示要求录音开始前模型已加载，否则松开后再整段识别。
- `Cohere Transcribe 2`——Cohere Transcribe 2.0（支持 14 种语言含中/英/日/韩及常见欧洲语种、自动语种检测，以及精简口语 `clean` / 逐字保留 `verbatim` 双风格）。在 macOS 26+ Apple Silicon 上自动启用原生 Metal 4 GPU 引擎（`2.0 Nano 8-bit` 约 490MB / `2.0 2.15B 4-bit` 约 1.32GB，Hugging Face 主源并支持 `hf-mirror.com` 回退）；其余平台与旧版 macOS 自动使用 sherpa-onnx CPU（`Nano int8` 约 492MB / `Nano fp32` 约 613MB）。长录音会切成不超过 35 秒的段。

先选择模型系列，再选择规模；每个规模单独下载。

超过分段时长（录音设置中的分段秒数，Moonshine 最多 20 秒、Cohere Transcribe 2 最多 35 秒）的录音会在上限前最安静的位置切开，避免把一个字切成两半。

模型下载后存放在应用本地数据目录的 `sensevoice/models` 下。切换回已下载过的模型会直接复用本地文件，无需重新下载。

## 桌面应用图标

桌面安装包默认使用白色图标。运行 `bun tauri build --config src-tauri/tauri.dark-icon.conf.json` 可打包深色版本。桌面图标在打包时选定，浏览器标签图标跟随系统外观。两款 1024 × 1024 母版位于 `src-tauri/icons/source/`。

## 发布与更新器签名

GitHub Actions 发布构建需要配置更新器签名密钥：

- `TAURI_SIGNING_PRIVATE_KEY`：更新器私钥内容，或 CI 中可访问的私钥路径
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：与该私钥匹配的密码

工作流会在 `tauri build` 之前运行一个小型 `tauri signer sign` 冒烟测试。因此签名密钥不匹配时会更早失败，而不是等到打包结束后才报错。

发布 CI 也会预下载 `sherpa-onnx` 原生静态归档文件，并通过 `SHERPA_ONNX_ARCHIVE_DIR` 暴露给构建流程。这样 `sherpa-onnx-sys` 在自己的构建脚本中不需要再拉取预编译库。

如果本地构建遇到上游 GitHub release 不稳定，可以使用同样的 fallback：

- 将 `SHERPA_ONNX_ARCHIVE_DIR` 设置为一个包含目标平台所需 `sherpa-onnx` 归档文件的目录。
- 或者将 `SHERPA_ONNX_LIB_DIR` 设置为已经解压好的目标平台 `lib` 目录。

应用会在受支持的桌面平台上静态链接 Sherpa-ONNX，因此 Windows 安装包运行时不需要额外携带 `sherpa-onnx-c-api.dll`。

## Linux 支持

| 桌面环境 | 全局快捷键 | 自动粘贴 | 状态浮窗 |
|---|---|---|---|
| X11（任意） | ✅ | ✅ | ✅ |
| KDE Plasma 6（Wayland） | ✅ Portal | ✅ Portal | ✅ 需要 `gtk-layer-shell` |
| GNOME 48+（Wayland） | ✅ Portal | ✅ Portal | 系统通知 |
| GNOME ≤47（Wayland） | `--toggle-recording` | ✅ Portal | 系统通知 |
| Hyprland / sway | `--toggle-recording` | 需要 `wtype` 或 `ydotool` | ✅ 需要 `gtk-layer-shell` |

- Wayland 下快捷键和按键模拟都通过 XDG Desktop Portal 实现。首次自动粘贴时系统会请求一次远程输入授权，之后会记住。
- 如果桌面不支持应用注册快捷键，请在系统设置或合成器配置中为 `vtt-keyboard --toggle-recording` 绑定按键（仅支持短按切换）。AppImage 安装时请把 `vtt-keyboard` 换成 AppImage 的完整路径，快捷键页面会显示具体命令。
- 没有可用的粘贴方式时，结果会保留在剪贴板中，并通过通知提示手动粘贴。
- “常规 > 粘贴组合键”（仅 Linux）可选 Ctrl+V、Ctrl+Shift+V 或 Shift+Insert。Shift+Insert 适用于终端，并会同时写入鼠标中键选区。
- 可选运行时依赖：`gtk-layer-shell`（Wayland 浮窗）、`wtype` 或 `ydotool`（wlroots 合成器下粘贴）。

## 运行时说明

- 模型缓存目录：应用本地数据目录下的 `sensevoice/models`

## 代码结构

```text
.
├─ src/                          # React UI 层
│  ├─ components/                # 可复用 UI 组件
│  ├─ hooks/                     # UI 状态与副作用 hooks
│  ├─ i18n/                      # i18n 初始化与语言资源
│  │  └─ locales/
│  ├─ types/                     # 共享 TypeScript 类型
│  ├─ App.tsx                    # 应用主入口组件
│  └─ main.tsx                   # 前端启动入口
├─ src-tauri/                    # Tauri/Rust 后端
│  ├─ src/
│  │  ├─ main.rs                 # Tauri 应用启动
│  │  ├─ lib.rs                  # 命令注册与应用装配
│  │  ├─ settings.rs             # 持久化设置管理
│  │  ├─ recorder.rs             # 音频采集
│  │  ├─ processing.rs           # 音频处理流程
│  │  ├─ transcription_dispatcher.rs # 转写路由
│  │  ├─ openai.rs               # OpenAI provider 集成
│  │  ├─ volcengine.rs           # Volcengine provider 集成
│  │  └─ sensevoice/             # 本地 ASR 模型管理器/客户端（sherpa-onnx）
│  ├─ native/                    # 平台相关原生 overlay 代码
│  ├─ capabilities/              # Tauri capability 定义
│  └─ tauri.conf.json            # Tauri 应用配置
├─ public/                       # 静态资源
└─ package.json                  # 前端脚本与依赖
```

## 开发

```bash
bun install
bun run tauri dev
```

## 验证

```bash
bun run build
cd src-tauri
cargo check
```
