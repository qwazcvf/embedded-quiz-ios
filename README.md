# 嵌入式刷题 iOS（WKWebView 离线版）

把原来的单文件刷题 HTML 原样离线封装成 iPhone / iPad 应用。题库仍保留在 `Web/index.html` 内，不依赖网络。

## 手势修复

- WKWebView 的 JavaScript、`isMultipleTouchEnabled` 与滚动手势保持启用，没有添加抢占触摸的原生手势。
- `html`、`body`、`#card` 的 `touch-action` 为 `pan-y`，纵向可正常滚动。
- 横向位移必须 **严格大于 64px** 才切题；左滑下一题，右滑上一题。
- 触摸开始后任意横向拖动都会进入抑制窗口，在 `#card` 的捕获阶段拦截合成 `click`，因此滑过选项不会误选。
- `touchend`、`touchcancel` 都会复位卡片；`touchcancel` 不会切题。
- 修复了 `viewport-fit=cover` 下顶部刘海安全区，并禁止页面横向溢出。
- App 用原生 `UserDefaults` 持久化答题记录，避免 WebView 清理本地存储后丢失进度。

## 验证

本地 Chromium 可信触摸事件自动化测试：

```bash
cd tests/browser
npm install
CHROME_PATH="/path/to/chrome" npm test
```

覆盖：`pan-y`、238 道题完整、左右滑动、63/65px 临界值、纵向手势、`touchcancel`、误点抑制、正常点击、刷新后保留进度。

GitHub Actions 在 `macos-latest` 上：

1. 用 XcodeGen 生成工程；
2. 在 iOS Simulator 的 WKWebView 中执行 XCUITest：左滑 1→2、右滑 2→1、答案数保持 0；
3. 验证作答记录在终止并重启 App 后保留；
4. 编译 arm64 真机 Release `.app`，关闭签名并打包为未签名 IPA。

## 自签名安装

产物为**未签名 IPA**，需要用自己的证书签名后再安装（Sideloadly、AltStore、TrollStore 或其他自签工具）。

- Bundle ID：`com.qwazc.embeddedquiz`
- 最低系统：iOS 15.0
- 架构：arm64
- 版本：1.0.0 (1)

真实 iPhone 上最后的触摸手感与证书签名需要在目标手机上确认；模拟器测试不能替代这一项。
