# 从 3.1.0 源码构建

使用 Node.js 24 和 npm。在代码目录执行以下命令。

```sh
npm install --ignore-scripts
node restore.cjs
node build.cjs
node tests/unit.cjs
```

GitHub 源码不重复存放字体、OCR、PDF.js 和模型文件。restore.cjs 只读取历史发布 v3.0.1 下的 HuaCi-3.0.1.zip，先比对发布资产 SHA-256，再核对 vendor-hashes.json 中的逐文件校验值。也能运行 `node restore.cjs /path/to/HuaCi-3.0.1.zip`。完整源码压缩包已经包含 vendor，核心构建仅需 Node。

- 浏览器公开版在 dist/desktop，手机脚本在 dist/phone。已有固定 ID 本地配置可用 `node build.cjs --local`，该选项使用不同的 manifest，固定 ID 和原 Windows 消息权限。不要用它替换普通商店版的配置。
- Windows 先用 PowerShell 运行 `./windows/build.ps1`，需要系统 .NET Framework 和 UI Automation。可加 -Test 验证独立 WPF 窗口选区、空选区及密码框。测试短暂激活样例窗口。
- `node native/build.cjs` 生成 dist/app。独立端和扩展共用翻译请求、OCR、PDF、划词与网页模块。开发运行可指定 Electron 45.8.2 的可执行文件并传入 dist/app 路径。安装依赖时跳过了 Electron 的下载脚本，默认打包器会按目标架构单独下载并核对官方运行时。
- Windows 执行 `node package.cjs` 生成浏览器及手机整合包和源码包，附加 --local 可另存本地扩展包。运行 `node native/package.cjs win32-x64` 生成 Windows 便携目录 ZIP。
- 在 macOS 上执行 `node native/package.cjs darwin-arm64` 或 `node native/package.cjs darwin-x64`，使用系统 ditto 和 codesign 对 .app 进行本机临时签名并验证。跨系统生成的 Mac 包保留 UNIX 文件模式与链接，但不执行签名。面向公众分发前还需要开发者账号签名与公证。
- 归档输出到 release。HUACI_OUT 可指定输出目录。ELECTRON_ZIPS 可指定预下载 Electron 官方 ZIP 的目录。运行 `node tests/release.cjs` 重新验证归档、CRC、架构、可执行位及源码与扩展内容。
- `node tests/desktop.cjs chrome msedge` 需要本机 Chrome 和 Edge。`node tests/pdf.cjs chrome`、`node tests/pdf.cjs msedge` 检查混排 PDF。`node tests/mobile.cjs` 需要 Playwright Firefox、WebKit 及 Chrome。浏览器测试使用临时配置，付费接口均由模拟服务接管。
- 桌面测试使用 `node tests/app.cjs`。ELECTRON_BINARY 指向开发运行时，HUACI_PACKAGED 可直接指向已解压的程序。使用独立配置和本机回环 HTTP 服务。快捷键被占用时需先关闭另一份 HuaCi 桌面程序。

源码目录不应包含预览截图、用户文件、配置、密钥或测试产生的浏览器资料。
