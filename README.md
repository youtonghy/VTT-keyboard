<div align="center">

<img src="src-tauri/icons/128x128.png" alt="VTT Keyboard Icon" width="84" height="84" />

# VTT Keyboard

**Press a shortcut anywhere, speak naturally, and have text typed right at your cursor.**

Cross-platform desktop voice typing with built-in offline models, cloud engines, AI voice commands, and screen-aware polishing.

**English** · [简体中文](./README.zh-CN.md)

![macOS](https://img.shields.io/badge/macOS-11%2B-black?logo=apple)
![Windows](https://img.shields.io/badge/Windows-10%2F11-0078D6?logo=windows)
![Linux](https://img.shields.io/badge/Linux-X11%20%2F%20Wayland-FCC624?logo=linux&logoColor=black)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

</div>

---

## What It Does

VTT Keyboard sits quietly in your system tray until you need it. In any editor, browser, chat app, or terminal:

1. **Press your global shortcut** — hold to dictate and release to stop, or tap once to toggle recording.
2. **Watch the lightweight floating pill** — see live recording, transcribing, or streaming status without stealing focus from your current window.
3. **Text lands right at your cursor** — pasted automatically into whatever app you're working in, optionally cleaned up, translated, or rewritten by AI.

---

## Key Features

### 1. Built-in Offline Speech Recognition & Cloud Engines

Choose between **completely offline, free local models** (downloaded and run directly inside the app — no Python, Docker, or extra runtime needed) and **cloud speech services**.

![Speech to Text settings with Local Model enabled](docs/screenshots/en-speech.png)

#### Built-in Local Models

Pick a model family and size in **Transcription → Local Model**; downloads happen automatically and are cached locally for instant switching later.

| Model | Languages | Approximate Size | Best For |
| --- | --- | --- | --- |
| **Cohere Transcribe 2** | 14 languages (Chinese, English, Japanese, Korean, major European) + auto-detect | ~490 MB – 1.32 GB | High-accuracy multilingual dictation with `Clean` (filler removal) / `Verbatim` styles; native GPU acceleration on Apple Silicon (macOS 26+) |
| **SenseVoice-Small** | Chinese, English, Japanese, Korean, Cantonese | ~155 MB (int8) / ~1 GB (fp32) | Fast everyday multilingual typing with punctuation and number normalization |
| **Nemotron Streaming** | English / Multilingual (incl. Chinese) | ~442 MB – 453 MB | **Live streaming** — recognized words appear in the floating overlay as you speak, ready ~0.2 s after release |
| **Paraformer-zh** | Chinese | ~74 MB – 784 MB | Lightweight, accurate Chinese dictation |
| **FireRedASR** | Chinese, English + dialects | ~497 MB – 1.4 GB | Chinese/English mixed speech and regional dialects |
| **Fun-ASR-Nano** | Chinese | ~803 MB – 1.3 GB | High-accuracy Chinese recognition |
| **Parakeet TDT** | English + 25 European languages | ~465 MB | High-accuracy English and European languages |
| **Moonshine** | English | ~28 MB (tiny) / ~106 MB (base) | Ultra-lightweight, super-fast English dictation |

#### Cloud Speech Services

Prefer cloud APIs? Switch anytime between:
- **OpenAI** (`gpt-4o-transcribe`, Whisper, custom base URL, streaming, prompts, speaker hints)
- **Volcengine** (standard, streaming, and fast modes; Chinese, English, Japanese, Korean)
- **Aliyun** (ASR & Paraformer, Beijing / Singapore regions, custom vocabulary)

---

### 2. AI Trigger Cards — Speak Commands, Not Just Words

Go beyond raw dictation. Define reusable **Trigger Cards** with keywords, variable options (`{value}`), and custom prompt templates so your voice turns directly into finished output.

![AI Trigger Rules configuration](docs/screenshots/en-triggers.png)

- **Built-in Translate & Polish presets**: Say *"translate English: ..."* to dictate in your native language and immediately paste fluent English, or say *"polish"* to clean up spoken drafts.
- **Keyword mode or Auto-apply**: Trigger a card only when you speak its keyword, or turn on **Auto apply without keyword** to run it automatically on every dictation.
- **Custom cards & ordering**: Create as many cards as you want (e.g. commit messages, emails, summaries, code comments) and run them in order.
- **Flexible AI providers**: Use **OpenAI** or **Anthropic** models independently from your speech engine, with automatic model list fetching and optional thinking-mode control.

---

### 3. Screen-Aware Smart Context (macOS)

When you dictate into a document, chat, or code editor, **Smart Context Matching** can read the active app and text around your cursor so AI polishing matches your tone, terminology, and formatting automatically.

![Smart Context Matching settings on macOS](docs/screenshots/en-text-context.png)

- **Bound to Polish by default**: Works seamlessly with the Polish card (either via keyword or automatically on every dictation).
- **Privacy-first safeguards**: Password fields and common password managers (1Password, Bitwarden, Apple Keychain, KeePassXC, etc.) are **always skipped automatically**, and you can exclude any additional apps by name or Bundle ID.
- **Configurable depth & live test**: Choose between *Focused* and *Balanced* capture depth, cap max context length, and test live capture against any app right from settings.

---

### 4. Global Shortcuts, Recording Control & History

- **Push-to-talk & toggle modes**: Hold your shortcut to record and release to type, or tap to start and tap again to stop.
- **Smart long-recording segmentation**: Long dictations are automatically split at quiet pauses before the segment limit so words are never cut in half.
- **Microphone picker & live level test**: Follow the system default or lock to a specific microphone, with an instant input volume test.
- **Transcription History & one-click retry**: Browse recent dictations with raw speech vs. AI-processed text, trigger match details, and duration; retry any failed or past recording with one click.
- **Guided macOS permissions**: Built-in Microphone and Accessibility status check with a floating drag-and-drop helper right below System Settings.

---

### 5. Privacy Mode, Themes & Everyday Polish

![General settings in Dark Mode](docs/screenshots/en-general-dark.png)

- **One-click Privacy Mode**: Blocks all public internet traffic — restricts transcription and text processing to local or LAN models only, and disables automatic update checks and downloads.
- **Light, Dark & System themes**: Clean native-feeling interface in English and Simplified Chinese.
- **Stays out of your way**: Launch on boot hidden to tray, optional **Hide Dock icon** on macOS, single-line output mode (strip newlines), settings import/export, and automatic GitHub Release update checks.

---

## Quick Start

1. **Download** the latest installer for macOS (`.dmg`), Windows (`.exe`), or Linux (`.AppImage`) from [GitHub Releases](https://github.com/youtonghy/VTT-keyboard/releases).
2. **Choose a speech engine** in **Transcription** — pick a built-in Local Model (e.g. `SenseVoice` or `Cohere Transcribe 2`) for zero-config offline typing, or enter your cloud API credentials.
3. **Grant permissions (macOS)**: Open the **Permissions** tab to approve **Microphone** and **Accessibility** (required for auto-paste).
4. **Start dictating**: Focus any text input, press your shortcut (`⌘⇧Space` / `Ctrl+Shift+Space` by default), speak, and release.

---

## Platform Notes

### macOS
- Requires **macOS 11.0+** (Apple Silicon builds support native Metal 4 GPU acceleration for Cohere Transcribe 2 on macOS 26+).
- Uses a floating helper below System Settings to make granting or refreshing Accessibility permission quick after updates.

### Linux

| Desktop | Global Shortcut | Auto Paste | Status Overlay |
| --- | --- | --- | --- |
| X11 (any) | ✅ | ✅ | ✅ |
| KDE Plasma 6 (Wayland) | ✅ Portal | ✅ Portal | ✅ (with `gtk-layer-shell`) |
| GNOME 48+ (Wayland) | ✅ Portal | ✅ Portal | System notifications |
| GNOME ≤47 (Wayland) | `--toggle-recording` | ✅ Portal | System notifications |
| Hyprland / sway | `--toggle-recording` | `wtype` or `ydotool` | ✅ (with `gtk-layer-shell`) |

- If your Wayland desktop cannot register app shortcuts directly, bind `vtt-keyboard --toggle-recording` (or your AppImage path) in system settings — the **Shortcut** page displays the exact command.
- In **General → Paste shortcut** (Linux), choose `Ctrl+V`, `Ctrl+Shift+V`, or `Shift+Insert` (works in terminals).
- If no paste backend is available, the result stays in your clipboard with a desktop notification.

---

<details>
<summary><strong>Build from Source & Maintainer Notes</strong></summary>

### Prerequisites
- [Rust](https://www.rust-lang.org/tools/install) toolchain
- [Bun](https://bun.sh/)

### Run & Build

```bash
bun install
bun run tauri dev     # Run in development mode
bun run tauri build   # Build desktop installer
```

### Additional Notes
- **Dark desktop icon build**: `bun run tauri build --config src-tauri/tauri.dark-icon.conf.json`
- **Local model cache**: Stored under the app local data directory in `sensevoice/models`.
- **Offline Sherpa prebuilt fallback**: Set `SHERPA_ONNX_ARCHIVE_DIR` (prebuilt archive directory) or `SHERPA_ONNX_LIB_DIR` (extracted `lib` directory) if GitHub Releases downloads are slow during builds.
- **Release updater signing**: GitHub Actions release builds expect `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- **Validation**: `bun test && bun run build && (cd src-tauri && cargo check && cargo test)`

</details>

---

## License

This project is licensed under the [MIT License](./LICENSE).
