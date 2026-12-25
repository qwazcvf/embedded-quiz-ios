# 嵌入式选择 iOS（WKWebView 离线版）

把原来的单文件刷题 HTML 原样离线封装成 iPhone / iPad 应用。题库仍保留在 `Web/index.html` 内，不依赖网络。

桌面图标使用与电脑“工具软件 → Science Type”一致的红 sigma 图标；主屏幕名称为“嵌入式选择”。

## 手势修复

- WKWebView 的 JavaScript、`isMultipleTouchEnabled` 与滚动手势保持启用，没有添加抢占触摸的原生手势。
- `html`、`body`、`#card` 的 `touch-action` 为 `pan-y`，纵向可正常滚动。
- 横向位移必须 **严格大于 64px** 才切题；左滑下一题，右滑上一题。
- 触摸开始后任意横向拖动都会进入抑制窗口，在 `#card` 的捕获阶段拦截合成 `click`，因此滑过选项不会误选。
- `touchend`、`touchcancel` 都会复位卡片；`touchcancel` 不会切题。
- 松手不是瞬间换题：旧卡片按滑动方向滑出并淡出，新卡片从另一侧滑入；未过阈值则用回弹曲线归位。按钮和键盘翻页也走同一套动画。
- 日间/夜间双主题：夜间为纯黑页面、白色文字、深色卡片；选择会保存并在下次启动前恢复。
- 答题卡内新增“重置记录”：可按当前章节重做、只重做错题、清空全库；二次确认，保留收藏、主题、随机设置。
- 修复了 `viewport-fit=cover` 下顶部刘海安全区，并禁止页面横向溢出。
- App 用原生 `UserDefaults` 持久化答题记录，避免 WebView 清理本地存储后丢失进度。

## 验证

本地 Chromium 可信触摸事件自动化测试：

```bash
cd tests/browser
npm install
CHROME_PATH="/path/to/chrome" npm test
```

覆盖：`pan-y`、238 道题完整、左右滑动、两段式滑出/滑入过渡事件、63/65px 临界值、纵向手势、`touchcancel`、误点抑制、正常点击、刷新后保留进度、日/夜主题切换与记忆、按章节/错题/全库重置与收藏保留。

GitHub Actions 在 `macos-15-intel` 上：

1. 用 XcodeGen 生成工程；
2. 在 iOS Simulator 的 WKWebView 中执行 XCUITest：左滑 1→2、右滑 2→1、答案数保持 0；
3. 编译 arm64 真机 Release `.app`，关闭签名并打包为未签名 IPA。

应用内答题记录通过 `WKScriptMessageHandler` 写入原生 `UserDefaults`，启动时再注入页面；本地浏览器自动化覆盖了“正常点击作答”和“刷新后保留进度”，iOS 模拟器 XCUITest 只覆盖左右滑与防误触。

## 自签名安装

产物为**未签名 IPA**，需要用自己的证书签名后再安装（Sideloadly、AltStore、TrollStore 或其他自签工具）。

- Bundle ID：`com.qwazc.embeddedquiz`
- 最低系统：iOS 15.0
- 架构：arm64
- 版本：1.0.0 (1)

真实 iPhone 上最后的触摸手感与证书签名需要在目标手机上确认；模拟器测试不能替代这一项。
