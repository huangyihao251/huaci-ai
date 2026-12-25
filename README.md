# <img src="docs/huaci.png" width="36" height="36" alt="蓝紫色 A 文图标"> 划词 AI 2.0 安装与使用

选中一句话，就能在网页小窗里翻译、解释、润色或总结。想读整篇外文时，可以把网页翻成简体中文，随时切回原文。

**[下载划词 AI 2.0.0 安装包（ZIP）](https://raw.githubusercontent.com/huangyihao251/huaci-ai/main/HuaCi-AI-v2.0.0.zip)** · [备用下载页](https://github.com/huangyihao251/huaci-ai/blob/main/HuaCi-AI-v2.0.0.zip)

从微信点进来？先点右上角 **…**，选「在浏览器打开」。若直接下载没反应，可在备用下载页点向下箭头（Download raw file）。解压 `HuaCi-AI-v2.0.0.zip` 后，按设备选一项就好。

- **[Windows 和 Mac](#windows-和-mac)** · Chrome 或 Edge，加载 `电脑扩展` 文件夹。
- **[安卓](#安卓)** · Firefox，导入 `手机/HuaCi-Android.zip`。这个内层 ZIP 不用解压。
- **[iPhone 和 iPad](#iphone-和-ipad)** · Safari，使用 `手机/HuaCi.user.js`。

**每个人都需要自己的 API 密钥。** 到 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 登录，创建并复制密钥。安装包不含密钥。翻译等功能使用 DeepSeek Flash，按[你的 API 用量计费](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)。请勿把密钥发给别人。

[装好了，试一下](#第一次翻译) · [遇到问题](#常见问题)

## Windows 和 Mac

电脑版是浏览器扩展，Windows 和 Mac 都用 Chrome（114 或更高版本）或新版 Edge。

- **Windows** 右键点击 ZIP，选择「全部提取」，解压到方便保留的位置。
- **Mac** 在「访达」中双击 ZIP，若已自动解压，直接打开解压后的文件夹。

1. 在浏览器地址栏输入下列地址，按回车。只装在你平时用的浏览器里即可。英文界面的加载按钮叫 **Load unpacked**。
   - **Chrome** 输入 `chrome://extensions/`，开启「开发者模式」，点「加载已解压的扩展程序」。[查看 Chrome 图解](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world?hl=zh-cn)
   - **Edge** 输入 `edge://extensions/`，开启「开发人员模式」，点「加载解压缩的扩展」。[查看 Edge 图解](https://learn.microsoft.com/zh-cn/microsoft-edge/extensions/getting-started/extension-sideloading)
2. 选中 **整个 `电脑扩展` 文件夹**，点「选择文件夹」或「打开」。这一层应当能直接看到 `manifest.json`。安装后请保留这个文件夹，别移动或删除。
3. 在自动打开的「连接 DeepSeek」页粘贴密钥，点 **保存密钥**，再点「检查连接」。默认退出浏览器后需重新填写。想在个人电脑上保留密钥，保存前勾选「在此浏览器记住密钥」。
4. 在浏览器右上角的扩展菜单中，把「划词 AI」固定到工具栏。看到蓝紫色 **A 文** 图标，就可以[试译一句英文](#第一次翻译)。

<details>
<summary>查看电脑设置页，找「保存密钥」和「检查连接」</summary>

![电脑设置页。左侧填写并保存密钥，右侧可离线预览和查看快捷键。](docs/desktop-settings.png)

如果设置页关了，右键点工具栏的「A 文」→「密钥与快捷键」。Mac 也可以按住 Control 点图标。想先看效果，可点右侧离线示例的「看中文译文」，不消耗 API 额度。

</details>

## 安卓

1. 用[安卓版 Firefox](https://support.mozilla.org/zh-CN/kb/find-and-install-add-ons-firefox-android) 打开 [Violentmonkey（暴力猴）扩展页](https://addons.mozilla.org/zh-CN/firefox/addon/violentmonkey/)，添加并启用扩展。
2. 在 Firefox 菜单中打开「扩展」→「Violentmonkey」→「管理面板」。进入「设置｜备份」（Settings | Backup），找到 **从 ZIP 导入**（Import from zip）。
3. 进入刚解压的 `手机` 文件夹，选择 **`HuaCi-Android.zip`**。这一层 ZIP 保持原样。导入后，确认列表里有「划词 AI · 划词与整页翻译」并且已启用。
4. 用同一个 Firefox [完成手机密钥设置](#手机密钥设置)。

<details>
<summary>找不到「从 ZIP 导入」？查看按钮位置和另一种导入方法</summary>

![Violentmonkey 管理面板的 Settings 和 Backup 页面，Import from zip 位于 Backup and maintenance 下方。](docs/violentmonkey-import.png)

上图是桌面版 Firefox 的管理面板，手机上布局可能不同。如果当前版本提供「从文件新建」（New from file），也可以用它导入 `手机/HuaCi.user.js`。两种方法只选一种，避免出现两个悬浮按钮。

</details>

## iPhone 和 iPad

1. 在「文件」App 里找到下载的 ZIP，[轻点解压](https://support.apple.com/zh-cn/102532)，打开里面的 `手机` 文件夹。
2. 从 App Store 安装 [Userscripts](https://apps.apple.com/app/userscripts/id1463298887)，打开一次，查看或指定它的[脚本文件夹](https://github.com/quoid/userscripts#ios-ipados)。建议选「我的 iPhone」或「我的 iPad」里的本地文件夹。
3. 回到「文件」，长按 **`HuaCi.user.js`** →「拷贝」，进入上一步的脚本文件夹，长按空白处 →「粘贴」。保留完整的 `.user.js` 后缀。
4. 打开「设置」→「App」→「Safari 浏览器」→「扩展」→「Userscripts」，启用扩展。也可在 Safari [页面菜单 → 管理扩展](https://support.apple.com/zh-cn/guide/iphone/iphab0432bf6/ios) 中开启。
5. 在 Safari 里允许 Userscripts 访问下方设置页和你要翻译的网站。刷新页面，在 Userscripts 列表中确认「划词 AI」已启用，然后继续下一步。

## 手机密钥设置

1. 安卓用 **Firefox**，iPhone 和 iPad 用 **Safari**，打开 [划词 AI 手机设置入口](https://api-docs.deepseek.com/zh-cn/#huaci-setup)。这是 DeepSeek 的文档页，设置小窗由已安装的脚本显示。
2. 核对地址栏的域名是 **`api-docs.deepseek.com`**。如果只看到文档，刷新后点悬浮的「A 文」→ 右上角设置。
3. 点 **输入并保存密钥**，只在自己点开后弹出的浏览器输入框里粘贴密钥并确认。输入内容可见，请勿录屏或截图。看到「已保存」后，点「检查连接」。若询问是否允许脚本连接 `api.deepseek.com`，这是请求翻译时使用的地址。

手机密钥保存在脚本管理器中，划词 AI 没有额外加密。请使用个人设备，不要分享脚本管理器的数据备份。

## 第一次翻译

试着选中下面这句英文，也可以去 [英文示例页](https://example.com/) 选一句正文。手机上请用装好脚本的浏览器，确保脚本已获准在当前网站运行。

> A slow walk can reveal details that you usually miss.

- **电脑** 用鼠标选中文字，再点工具栏的「A 文」。也可以右键选中的文字，点「划词 AI · 在小窗中处理选区」。
- **手机** 长按文字，拖动选区两端，再点网页上的「A 文」。按钮挡住正文时，可以把它拖到另一边。
- 在小窗里核对原文，点 **翻译**。结果会出现在下方，例如「慢慢走，你会注意到平时忽略的细节。」点「复制」可复制译文。要读懂术语、修改措辞或提炼重点，可以改点「解释」「润色」或「总结」。

<details>
<summary>查看手机划词效果</summary>

<img src="docs/mobile-selection.png" width="300" alt="手机选中一句英文后，在划词小窗中查看简体中文译文，右侧可复制结果">

手机触屏模拟示例，使用预设译文。实际翻译的措辞可能不同。

</details>

### 翻译整页和恢复原文

打开一篇外文文章，点网页空白处取消选区。长网页会先显示预计处理的字数，确认后开始。

- **电脑** 在没有选中文字时，点工具栏的「A 文」就会直接开始翻译整页。
- **手机** 点悬浮的「A 文」，再点「翻译整页」。


- 「看原文」和「看译文」可来回切换本页已有结果，无需再次请求。
- 下拉加载了新段落，点「补翻」。想暂停，点「停止」，再点「继续」接着翻。
- 点 **×** 关闭整页翻译并还原网页。只想暂时收起面板，点 **−**。

| 电脑默认快捷键 | Windows | Mac |
| --- | --- | --- |
| 打开划词小窗 | `Alt + Shift + Q` | `⌥ Option + Shift + Q` |
| 翻译整页或切换原文 | `Alt + Q` | `⌥ Option + Q` |

处理 Word、微信等应用里的文字时，先复制文字，再右键点电脑工具栏的「A 文」→「粘贴其他应用中的文字」。

## 常见问题

**加载时报错，找不到 manifest.json？** 请完整解压，进入能直接看到 `manifest.json` 的那层，选中整个文件夹。如果下载的是 `huaci-ai-main.zip`，还需解压里面的 `HuaCi-AI-v2.0.0.zip`。

**手机看不到「A 文」？** 换到装好脚本的浏览器，打开普通 HTTPS 文章页，检查脚本开关和该网站的访问权限，再刷新。微信内置浏览器和手机 Chrome 不能直接加载本包的电脑扩展。

**能连接却翻译失败？** 「检查连接」只查模型列表，不查余额。请按报错检查 API 余额、密钥和网络。单次划词最多 12,000 个字符，太长时请分段。

**快捷键没反应？** 右键图标 →「密钥与快捷键」查看实际按键。若显示「未分配」，到浏览器扩展管理页的「键盘快捷键」重新指定。装过旧版整页翻译的同学也可以先停用旧扩展。

**有的内容没翻译？** 图片里的字、输入框、代码和部分嵌入内容会跳过。浏览器设置页、扩展商店和内置 PDF 阅读器不适合整页翻译。能复制的文字可以粘贴到小窗处理。

**如何移除密钥？** 电脑在「密钥与快捷键」中点「移除此浏览器中的密钥」，手机在「A 文」设置里点「移除密钥」，再确认。若密钥已泄露，还需到 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 撤销它。

---

**隐私与费用**　划词时，点功能按钮才会把小窗中的文字发给 DeepSeek。整页翻译会发送网页标题和可读取的正文，补翻、重试也可能产生费用。停止后，已发出的请求仍可能计费。请避开密码、私人聊天和保密资料。

**测试范围**　2.0.0 已在 Windows 的 Chrome 和 Edge 上测试。移动界面做过触屏模拟，Mac、安卓、iPhone 和 iPad 尚未真机验证。没有用真实付费密钥做验收。安装包内另附 `安装指南.html`、`00 先读我.txt` 和 `隐私说明.txt`。
