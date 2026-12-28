<div align="center">

<img src="src-tauri/icons/128x128.png" alt="VTT Keyboard 图标" width="84" height="84" />

# VTT Keyboard

**在任意软件中按下快捷键，张口即说，文字自动上屏。**

一款跨平台桌面语音输入与 AI 助理：内置离线本地模型与云端引擎，支持 AI 语音指令卡片、屏幕上下文智能润色与隐私模式。

[English](./README.md) · **简体中文**

![macOS](https://img.shields.io/badge/macOS-11%2B-black?logo=apple)
![Windows](https://img.shields.io/badge/Windows-10%2F11-0078D6?logo=windows)
![Linux](https://img.shields.io/badge/Linux-X11%20%2F%20Wayland-FCC624?logo=linux&logoColor=black)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

</div>

---

## 它是怎么工作的？

VTT Keyboard 平时安静驻留在系统托盘 / 菜单栏中，随时待命。无论你正在使用编辑器、浏览器、聊天软件还是终端：

1. **按下全局快捷键** —— 长按说话松开停止，或短按切换开始/结束录音。
2. **轻量浮窗无感提示** —— 屏幕边缘悬浮展示录音、转写或实时出字状态，不抢占当前输入框焦点。
3. **文字自动输入到光标处** —— 识别结果自动粘贴上屏，还可以按需完成翻译、润色或按自定义提示词改写。

---

## 核心功能

### 1. 内置离线语音识别 + 多家云端引擎

支持**完全免费、断网可用、开箱即用的内置本地模型**（无需安装 Python、Docker 或任何外部环境），也支持随时切换云端转写服务。

![语音转写与本地模型设置界面](docs/screenshots/zh-speech.png)

#### 内置本地模型一览

在 **语音输入 → 转写** 中选择「本地模型」，挑好模型系列与规模后会自动下载并缓存在本地，后续切换无需重复下载。

| 模型系列 | 支持语种 | 约占体积 | 适用场景 |
| --- | --- | --- | --- |
| **Cohere Transcribe 2** | 14 种语言（含中/英/日/韩及常见欧洲语种）+ 自动语种检测 | 约 490 MB – 1.32 GB | 高精度多语种输入，支持「精简口语 / 逐字保留」双风格；Apple Silicon（macOS 26+）自动启用原生 GPU 加速 |
| **SenseVoice-Small** | 中文、英文、日语、韩语、粤语 | 约 155 MB（int8）/ 1 GB（fp32） | 日常中英多语种首选，速度快，自带标点与数字规范化 |
| **Nemotron 流式** | 英文 / 3.5 多语言（含中文） | 约 442 MB – 453 MB | **实时流式出字** —— 按住说话时浮窗实时显示识别文字，松手约 0.2 秒即可上屏 |
| **Paraformer-zh** | 中文 | 约 74 MB – 784 MB | 轻量高速、准确率稳定的纯中文识别 |
| **FireRedASR** | 中英文 + 多种方言 | 约 497 MB – 1.4 GB | 中英混说与常见方言场景 |
| **Fun-ASR-Nano** | 中文 | 约 803 MB – 1.3 GB | 高质量中文转写 |
| **Parakeet TDT** | 英文 + 25 种欧洲语言 | 约 465 MB | 高精度英文及欧洲语种输入 |
| **Moonshine** | 英文 | 约 28 MB（Tiny）/ 106 MB（Base） | 极致轻量、响应飞快的纯英文输入 |

#### 云端语音服务

如果偏好云端识别，可随时切换：
- **OpenAI**（支持 `gpt-4o-transcribe`、Whisper、自定义 API 地址、流式输出、提示词与说话人信息）
- **火山引擎**（支持标准、流式与极速模式，覆盖简繁中文、英语、日语、韩语）
- **阿里云**（支持阿里云 ASR 与 Paraformer，提供北京/新加坡地域与热词表）

---

### 2. AI 触发词卡片 —— 边说话边下指令

不只是原样转写，你可以把常用 AI 操作做成**触发词卡片**，说一句触发词就能直接把处理后的结果输入到光标处。

![AI 触发词规则界面](docs/screenshots/zh-triggers.png)

- **内置「翻译 / 润色」预设**：例如按住快捷键说“**翻译成英文：今天下午三点开会。**”，光标处会直接输入流畅的英文译文；或者启用 Polish 自动把口语整理为通顺书面语。
- **关键词触发 / 每次自动执行**：既可以按关键词按需触发，也可以勾选「默认启用」，让每次语音输入都自动走 AI 润色。
- **高度可定制**：支持自由添加多张卡片、调整执行顺序、自定义关键词、`{value}` 变量范围与提示词模板（如写邮件、写 Commit Message、代码注释、摘要整理等）。
- **独立文本模型配置**：文本处理支持 **OpenAI** 与 **Anthropic**，可独立配置 API、自动拉取可用模型列表，并支持思考模式开关。

---

### 3. 智能上下文匹配（macOS）

在不同软件里打字，语气和术语往往不同。开启 **智能上下文匹配** 后，录音时应用会自动读取当前窗口与输入框周边内容，交给 AI 结合上下文润色，让输出更贴合当下语境。

![macOS 智能上下文匹配界面](docs/screenshots/zh-text-context.png)

- **默认联动 Polish 预设**：可配合关键词触发，或一键开启「每次输入自动执行 Polish」。
- **内置隐私保护**：始终自动跳过系统密码框以及 1Password、Bitwarden、钥匙串访问等常见密码管理器，也支持手动添加排除应用。
- **采集深度可控 + 3 秒实测**：支持「均衡深度」与「轻量模式」切换、限制最大上下文字符数，并在设置页内直接实测目标软件的采集效果。

---

### 4. 全局快捷键、录音控制与历史记录

- **短按 / 长按双操作**：支持按住说话松开停止，也支持短按开始、再按结束，顺手切换。
- **长录音静音智能切分**：较长口述会在分段上限前最安静的停顿处自动切开，避免把一句话从中间截断。
- **麦克风选择与实时音量测试**：支持跟随系统默认或固定指定麦克风，内置一键测麦音量反馈。
- **转写历史与一键重试**：随时回看原始转写文本、AI 最终结果、触发详情与耗时；遇到网络波动或识别失败时，一键重新转写，无需重说。
- **macOS 权限可视化引导**：一键检测麦克风与辅助功能权限，授权时自动在系统设置窗口下方浮出可拖入小窗，省去手动翻找应用的麻烦。

---

### 5. 隐私模式、日夜主题与日常细节

![夜间模式与通用隐私设置界面](docs/screenshots/zh-general-dark.png)

- **一键隐私模式**：开启后禁止一切公网访问，仅允许本机或局域网内的本地模型运行，并自动关闭联网更新检查与模型下载。
- **日间 / 夜间 / 跟随系统主题**：精致克制的现代化界面，完整支持简体中文与英文切换。
- **轻巧省心**：支持开机自启并隐藏到托盘、macOS 隐藏 Dock 图标（仅留菜单栏）、单行输出（自动移除换行）、配置一键导入导出，以及自动检查 GitHub Release 新版本。

---

## 快速开始

1. 前往 [GitHub Releases](https://github.com/youtonghy/VTT-keyboard/releases) 下载对应系统的安装包：macOS（`.dmg`）、Windows（`.exe`）或 Linux（`.AppImage`）。
2. 打开设置 → **转写**：选择「本地模型」（如 `SenseVoice` 或 `Cohere Transcribe 2`）即可离线免配置使用，或填入你的云端服务 API Key。
3. **macOS 首次授权**：在 **权限** 页面按引导完成「麦克风」与「辅助功能」（用于自动粘贴）授权。
4. **开始语音输入**：把光标放到任意输入框中，按下快捷键（默认 `⌘⇧Space` / `Ctrl+Shift+Space`），说完松开即可看到文字自动输入。

---

## 平台使用说明

### macOS
- 需要 **macOS 11.0 及以上版本**（Apple Silicon 设备在 macOS 26+ 上运行 Cohere Transcribe 2 会自动启用原生 Metal 4 GPU 加速）。
- 更新版本后如遇辅助功能权限失效，点击权限页的「去授权」即可使用下方浮出的拖入小窗快速覆盖授权。

### Linux

| 桌面环境 | 全局快捷键 | 自动粘贴 | 状态浮窗 |
| --- | --- | --- | --- |
| X11（任意） | ✅ | ✅ | ✅ |
| KDE Plasma 6（Wayland） | ✅ Portal | ✅ Portal | ✅（需 `gtk-layer-shell`） |
| GNOME 48+（Wayland） | ✅ Portal | ✅ Portal | 系统通知 |
| GNOME ≤47（Wayland） | `--toggle-recording` | ✅ Portal | 系统通知 |
| Hyprland / sway | `--toggle-recording` | 需 `wtype` 或 `ydotool` | ✅（需 `gtk-layer-shell`） |

- 若当前 Wayland 桌面不支持应用直接注册快捷键，可在系统设置中为 `vtt-keyboard --toggle-recording`（AppImage 请填写完整路径）绑定按键，**快捷键**页面会直接展示对应命令。
- 在 **通用 → 粘贴组合键**（仅 Linux）中可按习惯选择 `Ctrl+V`、`Ctrl+Shift+V` 或 `Shift+Insert`（终端更友好）。
- 若环境缺少可用的自动粘贴后端，识别结果会自动保留在剪贴板并通过通知提示手动粘贴。

---

<details>
<summary><strong>从源码构建与开发者说明</strong></summary>

### 环境要求
- [Rust](https://www.rust-lang.org/tools/install) 工具链
- [Bun](https://bun.sh/)

### 运行与打包

```bash
bun install
bun run tauri dev     # 启动开发模式
bun run tauri build   # 打包桌面安装包
```

### 其他说明
- **深色图标打包**：`bun run tauri build --config src-tauri/tauri.dark-icon.conf.json`
- **本地模型缓存目录**：位于应用本地数据目录下的 `sensevoice/models`。
- **离线预编译库回退**：若本地构建时拉取 GitHub Releases 不稳定，可配置 `SHERPA_ONNX_ARCHIVE_DIR`（预下载归档目录）或 `SHERPA_ONNX_LIB_DIR`（已解压的 `lib` 目录）。
- **发布更新器签名**：GitHub Actions 发布流程需配置 `TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。
- **本地验证**：`bun test && bun run build && (cd src-tauri && cargo check && cargo test)`

</details>

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
