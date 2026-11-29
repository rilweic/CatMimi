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

## 3. Windows 输入钩子未在本机类型检查

- **现状**：`src-tauri/src/input_hook.rs` 的 Windows 分支是 `#[cfg(target_os = "windows")]`，在 macOS 上 `cargo check` 不会编译它；本机也没有安装 MSVC target，因此这部分改动只经过人工审阅。
- **影响**：Windows 侧编译错误无法在 macOS 上提前暴露。
- **做法**：发 Windows 包前，先在 Windows 机器上执行一次 `cargo check`（或直接 `cargo tauri build`）。
