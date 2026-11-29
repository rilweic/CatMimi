# 已知限制

本文件记录「评审时已确认、但决定暂不处理」的问题，避免它们在后续迭代中被误当成已修复。每条都写清现状、触发条件与正确修法。

## 1. 点击猫咪会抢占前台焦点（macOS）

- **现状**：`src-tauri/src/lib.rs` 只在启动时设置 `ActivationPolicy::Accessory`，`tauri.conf.json` 只设了 `focus: false`；窗口本身是普通 NSWindow，被点击时系统会激活 Cat Pet，正在输入的应用随之失焦。
- **与 ADR 的差距**：`docs/adr/0001-tauri-v2-rust-backend.md` 要求的「transparent non-activating click-through windows」中的 non-activating 尚未实现。
- **正确修法**：把窗口换成 macOS NSPanel（`NSWindowStyleMaskNonactivatingPanel`，配合 `becomesKeyOnlyIfNeeded`），可用社区 `tauri-nspanel` 或直接经 `ns_window()` 走 objc2。代价是 macOS-only 依赖、unsafe 代码，且拖拽/悬浮/输入事件都需回归。
- **决定**：2026-11-29 评审后先记录为已知限制，发版前由人工确认能否接受。

## 2. 托盘猫名单写死在 Rust

- **现状**：`src-tauri/src/tray.rs` 的 `ROSTER` 常量写死三只内置猫的 id 与名字（siamese / orange-tabby / tuxedo）。托盘菜单与右键菜单都从它生成，而前端菜单读的是 pack 加载结果。
- **触发条件**：新增第 4 个 pack 时，前端菜单能看到它，托盘里永远只有这三只。
- **正确修法**：前端加载完 packs 后通过命令把 roster 推给 Rust，Rust 用 `TrayIcon::set_menu` 重建菜单；当前 `app.manage` 的单实例 `PetMenu` 需要改成可替换，勾选态要跨重建同步。
- **决定**：2026-11-29 评审后保留现状，等真的有自定义 pack 需求再做。

## 3. Windows 输入钩子未实机验证

- **现状**：Release 工作流会在 `windows-latest` 上编译 Windows 分支，但 macOS 本机开发环境无法进行 Windows 系统级运行验证。
- **影响**：编译错误会由 CI 暴露，但全局键鼠同步、隐私规则和系统兼容性仍需实机确认。
- **做法**：发布 Windows 包后，在 Windows 机器上验证键鼠同步、密码输入隐私规则和隐私静音。

## 4. Windows 安全判定在低级钩子回调内同步执行

- **现状**：`src-tauri/src/input_hook.rs` 的 `kb_proc` 在 WH_KEYBOARD_LL 回调里直接调用 `is_secure_input_active()`，其中包含 `GetFocusedElement()` 等跨进程 UI Automation 查询。
- **影响**：单次耗时超过 `LowLevelHooksTimeout`（默认 300ms）时 Windows 会静默摘掉钩子，键位同步与脱敏一起失效；应用无法感知。
- **正确修法**：钩子回调只把事件入队，另起线程按前台窗口采样并缓存 secure 状态（窗口切换时失效），回调里只读缓存。
- **决定**：2026-11-29 复审后记录；本轮只做到「UIA 不可用/查询失败按敏感处理（失败即屏蔽）」与 key_up 采样。

## 5. 安装包未签名、未公证

- **现状**：`src-tauri/tauri.conf.json` 没有签名配置，Release 工作流也没有 macOS `APPLE_CERTIFICATE` / Windows 签名相关 secrets。
- **影响**：macOS 首次打开需右键「打开」绕过 Gatekeeper，Windows 会弹 SmartScreen，与安全叙事不符。
- **正确修法**：配置 Developer ID + `notarytool` 公证、Windows EV/OV 证书，并在 CI 注入 secrets。
- **决定**：等有发布证书后再做；README 与 Release 说明已注明未签名。

## 6. WebView 未设置 CSP

- **现状**：`src-tauri/tauri.conf.json` 的 `security.csp` 仍为 `null`（已把 `withGlobalTauri` 关掉，前端只走 `@tauri-apps/api` 包）。
- **影响**：若将来引入远程内容或第三方脚本，缺少第二道注入防线；按键字符已在 Rust 侧脱敏，不再是「注入即可读密码」。
- **正确修法**：设置 `default-src 'self'; img-src 'self' data:; media-src 'self' data:; style-src 'self' 'unsafe-inline'` 等策略，并在真机上回归猫包加载与音频播放。
- **决定**：本地素材场景下风险低，先记录；改 CSP 需要真机验证，避免静默白屏。

## 7. Release 工作流仍使用可变 action tag

- **现状**：`.github/workflows/release.yml` 使用 `actions/checkout@v7`、`pnpm/action-setup@v4`、`actions/setup-node@v6`、`dtolnay/rust-toolchain@stable`、`swatinem/rust-cache@v2`、`tauri-apps/tauri-action@v1`、`actions/github-script@v7` 等可变引用。
- **影响**：上游 tag 被移动或账户被攻破时，发布流水线会在 `contents: write` 权限下执行任意代码。
- **正确修法**：把每个 action pin 到 commit SHA 并加 `# vX.Y.Z` 注释，配合 Dependabot 定期升级；构建与发布拆成两个 job，发布 job 才拿 `contents: write`。
- **决定**：本轮只拆出了 `create-release` job 并用 `releaseId` 复用同一条 release、关闭 `persist-credentials`；SHA 固定留待后续统一处理。
