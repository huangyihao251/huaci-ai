# <img src="docs/huaci.png" width="36" height="36" alt="蓝紫色 A 文图标"> 划词 AI · HuaCi 3.0.1 安装与使用

选中一句话，或翻译整本书。支持 **划词即译、网页双语对照、截图识别、整本 PDF 翻译排版、视频字幕翻译** 以及 **Windows 全局划词**。可用浏览器本地翻译、免密钥的 MyMemory，或自选 DeepSeek / OpenAI / Gemini / Ollama 等 AI 模型。

**[下载划词 AI 3.0.1 完整安装包（ZIP）](https://github.com/huangyihao251/huaci-ai/releases/download/v3.0.1/HuaCi-3.0.1.zip)** · [查看 Release 发布页与更新说明](https://github.com/huangyihao251/huaci-ai/releases/tag/v3.0.1)

> **v3.0.1 重点修复**：重构 PDF 整本翻译与排版引擎（消除 PPT 阴影重影、中英叠字、下划线划穿、多阅读器缺字、孤立标点与缺字叉叉框，支持居中/窄框段落合并与对齐还原），并全面修复网页端 `flex/div` 双语排版、划词按钮防抖、SPA 切页、AI JSON 拆批容错、改设置免刷新及视频字幕防抖。详情见 [v3.0.1 Release 说明](https://github.com/huangyihao251/huaci-ai/releases/tag/v3.0.1)。

> 从微信点进来？先点右上角 **…**，选「在浏览器打开」。解压 `HuaCi-3.0.1.zip` 后，按设备选一项即可开始（安装包内附带 `安装指南.html`、`使用说明.txt` 与 `隐私说明.txt`）。

- **[Windows 和 Mac](#windows-和-mac)** · Chrome（125+）或 Edge，加载 `电脑扩展` 文件夹。
- **[Windows 全局划词（可选）](#windows-全局划词按需连接)** · 运行 `Windows助手/HuaCiSelection.exe`，在其他应用中按 `Ctrl + Alt + Q` 划词。
- **[安卓](#安卓)** · Firefox + Violentmonkey，导入 `手机/HuaCi-Android.zip`（无需解压）。
- **[iPhone 和 iPad](#iphone-和-ipad)** · Safari + Userscripts，载入 `手机/HuaCi.user.js`。

[常用操作与快捷键](#常用操作与快捷键) · [翻译整份 PDF](#翻译完整-pdf) · [选择翻译服务](#选择翻译服务) · [隐私与授权](#隐私与授权说明)

---

## Windows 和 Mac

1. **完整解压**：将 `HuaCi-3.0.1.zip` 完整解压到一个以后不会移动的文件夹（不要在压缩包内直接加载）。如果之前装过 1.0 或 2.0，请先在扩展管理页**停用原扩展**（保留原文件夹和配置即可），避免两个版本争用快捷键。
2. **加载扩展**：在浏览器地址栏输入下列地址并回车，开启「开发者模式 / 开发人员模式」：
   - **Chrome**：输入 `chrome://extensions/` → 点「加载已解压的扩展程序」
   - **Edge**：输入 `edge://extensions/` → 点「加载解压缩的扩展」
3. **选择目录**：选中整个 **`电脑扩展`** 文件夹（确认该层能直接看到 `manifest.json`）。安装后请保留该目录，不要移动或删除。
4. **配置服务**：在自动打开的设置页选择翻译服务并保存；建议将「划词 AI」图标固定到浏览器工具栏。升级后请刷新原来打开的网页。

> 不同加载路径会产生不同扩展 ID，密钥和记录可能需要重新设置。

## 常用操作与快捷键

| 功能 | Windows | Mac |
| --- | --- | --- |
| 选中文字后立即翻译 / 打开划词小窗 | `Alt + Shift + Q` | `⌥ Option + Shift + Q` |
| 翻译整页 / 切换原文 | `Alt + Q` | `⌥ Option + Q` |
| 截取当前网页可见区域并框选 | `Alt + Shift + S` | `⌥ Option + Shift + S` |
| Windows 全局划词（需注册助手） | `Ctrl + Alt + Q` | — |
| 文件、设置、划词小窗与字幕翻译 | **右键点击扩展图标** | **右键 / Control + 点击扩展图标** |

- **划词优先**：选中文字后按 `Alt + Shift + Q` 或右键选「划词即译」；在设置中开启「选中文字后显示翻译按钮」并刷新网页，即可在选区旁一键翻译、解释、润色或总结，AI 服务还支持对已有结果连续追问。
- **整页双语对照**：按 `Alt + Q` 翻译整页，再按切回原文；在悬浮面板可切换「双语 / 仅译文」，下拉加载新内容后点「补翻」。
- **截图识别与读图提问**：按 `Alt + Shift + S` 截取当前网页可见区域，在扩展内拖动框选后本机 OCR 识别文字；如需理解图表，可选择支持图像的 AI 模型，在确认后发送图片或框选区域提问。
- **网页视频字幕翻译**：先开启视频原字幕，再右键扩展图标开启字幕翻译。只读取网页提供的字幕，不监听音频；再次点击或点 `×` 关闭。

## 翻译完整 PDF

1. 右键扩展图标 → 选择 **「读图与 PDF」** → 选择本机 PDF 文件（最大 40 MB）。
2. 点击左侧 **「翻译全部 N 页」**，确认服务与费用后开始翻译。翻译过程中可暂停；完成后点击 **「下载中文 PDF」**（保持当前窗口开启可续译，切换文件或关闭窗口会清空进度）。
3. 导出为新的中文 PDF：保留原页数与页面背景，在原文位置排入高清中文译文并叠加透明可搜索/可复制文字层，原文件保持不变（书签、超链接、表单、签名及可编辑矢量图不保留）。
4. **本地 OCR**：无文字层的纯扫描页自动调用本机 OCR；同时包含扫描图和少量文字的混合页建议勾选「每页都用 OCR」。默认中英混合，可在页面预览下方切换英文或简体中文。
5. **整份 PDF 提问**：右侧提问区与左侧整本翻译分开，按页发送可提取文字（最多 500 页、90,000 字符，受模型上下文限制）；扫描件可使用单页识别或发原图提问。

## 选择翻译服务

- **浏览器本地翻译（默认）**：新装默认项。在支持的浏览器中点击「准备语言包」（首次下载需联网），自动识别中、英、日、韩、俄，其他语言可手动选择。
- **MyMemory（免密钥在线）**：免配置 API 密钥，适合公开资料，有每日配额限制；遇限流时可保留原窗口，在设置页切换服务后继续。
- **AI 服务**：支持 **DeepSeek、OpenAI、Gemini、Ollama** 及 **自定义 OpenAI 兼容接口**。
  - 自定义地址填写 HTTPS 服务根路径（通常到 `/v1`），不要在网址中写密钥；本机可使用 `http://localhost` 或 `http://127.0.0.1`。
  - Ollama 默认连接本机 `11434` 端口，需提前启动服务并拉取对应模型。
  - 需要读图提问时，请选择支持图像输入的模型。
- **密钥与历史**：历史记录默认关闭；密钥默认仅在当前浏览器会话生效，如需长期保留可在输入时勾选加密保存（请勿在公共设备保存）。

## Windows 全局划词（按需连接）

只使用浏览器内翻译可跳过此步。

1. 保持 **`Windows助手`** 文件夹位置不变，双击运行 `HuaCiSelection.exe`（程序未做商业签名，仅写当前用户的 Native Messaging 注册项）。
2. 在助手中选择浏览器，粘贴扩展设置页底部显示的 **扩展 ID** 并注册。
3. 返回扩展设置页，开启 **「连接本机划词助手」** 并保存。
4. 保持浏览器运行，在微信、Word 等其他应用中选中文字后按 `Ctrl + Alt + Q`，即可在共享服务与历史的小窗中处理（若快捷键冲突请先退出旧版桌面程序；部分应用不支持读取选区，可手动粘贴）。
5. 停用时先在扩展中关闭连接并保存，再打开助手选择原浏览器解除注册后删除文件。Chrome 与 Edge 配置彼此独立。

## 手机端（精简脚本）

手机端支持选区小窗、整页双语与补翻，可在普通 HTTPS 网页点击悬浮「A 文」选择 **MyMemory**，或在 [DeepSeek 手机设置入口](https://api-docs.deepseek.com/zh-cn/#huaci-setup) 配置自己的 DeepSeek 密钥（电脑端的多服务、追问、文件、截图、字幕、历史和全局划词不包含在手机脚本内）。

### 安卓

1. 用 [安卓版 Firefox](https://support.mozilla.org/zh-CN/kb/find-and-install-add-ons-firefox-android) 安装并启用 [Violentmonkey（暴力猴）](https://addons.mozilla.org/zh-CN/firefox/addon/violentmonkey/)。
2. 打开 Violentmonkey 管理面板 → 「设置｜备份」→ **从 ZIP 导入**（Import from zip）。
3. 选择解压后的 **`手机/HuaCi-Android.zip`**（内层 ZIP 保持原样）。导入后确认已启用即可使用。

<details>
<summary>查看 Violentmonkey 导入按钮位置</summary>

![Violentmonkey 管理面板的 Settings 和 Backup 页面，Import from zip 位于 Backup and maintenance 下方。](docs/violentmonkey-import.png)

</details>

### iPhone 和 iPad

1. 在「文件」App 中解压安装包，找到 `手机/HuaCi.user.js`。
2. 从 App Store 安装 **Userscripts**，在 Safari 扩展设置中启用并指定存放脚本的文件夹，将 `HuaCi.user.js` 放入该目录即可。

<details>
<summary>查看手机划词效果示例</summary>

<img src="docs/mobile-selection.png" width="300" alt="手机选中一句英文后，在划词小窗中查看简体中文译文，右侧可复制结果">

</details>

---

## 隐私与授权说明

- 本包不含预置用户密钥、统计 SDK 或自建中转服务。翻译服务完全由你选择。
- 浏览器内置翻译在本地执行；Ollama 默认连接本机 `127.0.0.1`；PDF 解析、图片 OCR 和译本排版均在本机完成。
- 使用第三方在线服务仅在主动触发操作时发送所需文字（MyMemory 使用 GET 请求）；开启字幕翻译期间会连续发送网页字幕但不录音；发图提问需单独确认后才发送图像。
- Windows 助手无联网接口、不保存选区，仅连接已注册的本机扩展 ID。
- 勾选记住密钥后，密钥在扩展的 IndexedDB 中加密保存；历史记录默认关闭（开启后本机最多保存 50 条）。请勿向在线服务发送密码、密钥或敏感隐私资料。

> 历史版本归档：如需 2.0.0 旧版，仍可在仓库根目录找到 [`HuaCi-AI-v2.0.0.zip`](HuaCi-AI-v2.0.0.zip)。
