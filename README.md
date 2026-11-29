# Cat Pet

轻量、跨平台（macOS + Windows）的键鼠同步桌面宠物伴侣。采用 **Tauri v2（Rust） + TypeScript / Canvas 2D** 构建，常驻桌面角落陪你打字、移动鼠标、打盹与摸鱼。

## 核心特性

- **键鼠实时同步**
  - **分区域拍爪**：按左右手键区与对应行列位置驱动猫咪左右前爪敲击，按下特定键位时键盘对应位置会微亮提示。
  - **鼠标平滑跟踪**：移动与点击鼠标时，猫咪上半身会自然前倾并伸出左前爪握住鼠标同步滑动，眼神与脑袋也会实时追随光标。
- **三只内置猫咪与击掌轮班**
  - 内置 **煤球（暹罗）**、**橘座（橘白）**、**黑煤（小黑猫）** 三套自包含 `Cat Pack`。
  - 支持按活跃时长（15 / 30 分钟）、按敲击次数（500 次）或手动切换；交棒时会从容完成「左侧走入 → 高举击掌 → 右侧走出 → 落座接班」四段式动画，打盹期间不计时，且绝不在你敲字或按住键鼠时突然打断。
- **丰富的陪伴反馈与互动**
  - **按键气泡（Key Bubble）**：在键盘对应键位上方弹出按键名或组合键，支持「全键显示 / 仅组合键与功能键 / 关闭」三档切换。
  - **安全输入脱敏**：macOS 自动检测 `IsSecureEventInputEnabled()`，Windows 结合 UI Automation（`IsPassword`）与常见密码管理器/终端进程规则屏蔽敏感字符；UI Automation 不可用或无法识别前台进程时按敏感输入处理（失败即屏蔽），并支持托盘一键「隐私静音」。
  - **轻互动与音效**：
    - **抚摸呼噜（Petting）**：鼠标在猫头或身上来回轻晃（需要至少一次折返），猫咪会闭眼蹭手、冒出小爱心并播放合成的温暖呼噜声。
    - **戳猫彩蛋（Poke）**：单击猫咪触发每只猫独有的可爱表情（星星眼冒爱心 / 吐舌头大笑 / 呆萌小问号），快速连续点击会发出真猫叫声（与上一次戳猫间隔需在 550ms 内，防刷屏）。
    - **疯狂打字彩蛋**：短时间内高速连敲键盘时，猫咪会皱眉冒 `💢` 并用尾巴一起拍打键盘。
    - **空闲小动作**：停手发呆时会自动轮播玩毛线球、伸懒腰、舔爪洗脸与犯困点头，持续无操作则进入趴睡打盹（`Zzz`）。
- **防打扰桌面体验**
  - 无边框透明置顶、不占 macOS Dock 栏、跟随所有桌面空间（Spaces）。
  - 支持直接按住猫咪拖拽移动位置、右键呼出原生系统菜单、50%–200% 整体缩放以及一键开启 **点击穿透（Click-Through Mode）**。

## 技术栈

- **前端**：TypeScript + Vite + HTML5 Canvas 2D + Web Audio API（零 UI 框架依赖）
- **桌面端**：Tauri v2 + Rust（macOS `CGEventTap` / `IsSecureEventInputEnabled`，Windows `WH_KEYBOARD_LL` / `WH_MOUSE_LL` / UI Automation）
- **测试**：Vitest

## 快速开始

### 环境要求

- Node.js 20+ & `pnpm`
- Rust 工具链（`rustup` / `cargo`，仅运行桌面端或打包时需要）

### 安装依赖

```bash
pnpm install
```

### 1. 纯前端浏览器预览（端口 `15173`）

无需启动 Rust 壳即可快速调试动画、交互、轮班与密码框脱敏：

```bash
pnpm dev
```

打开 `http://localhost:15173`。

### 2. 桌面端开发与打包

```bash
# 桌面端热重载调试
pnpm tauri dev

# 打包 macOS .app 应用包（输出至 src-tauri/target/release/bundle/macos/）
pnpm tauri build --bundles app

# 完整打包当前平台安装包（如 .dmg / .msi / .exe）
pnpm tauri build
```

> **macOS 权限说明**：首次启动桌面版时，需要在「系统设置 → 隐私与安全性 → 输入监控」中勾选 `Cat Pet`，应用内置了底部轻量引导条与自动轮询检测，授权后立即恢复全局键鼠同步。

### 3. 运行测试与构建检查

```bash
# 运行领域核心单测
pnpm test

# TypeScript 类型检查 + 前端生产构建
pnpm build
```

## Cat Pack 素材规范

所有角色素材均以标准 `Cat Pack` 存放在 `public/packs/<pack-id>/` 下（通过 `public/packs/index.json` 注册），支持自定义扩展：

- 内置猫包可通过 `pnpm generate:packs` 重新生成（脚本会保留你在 `public/packs/` 中新增的自定义猫包）。
- 每个猫包通过 `manifest.json` 定义画布尺寸、各姿态图层、头部与眼动范围、鼠标跟踪与可选按键覆写（如 `Enter` 特殊动作）。

## 文档与设计记录

- 领域术语表：[CONTEXT.md](./CONTEXT.md)
- 架构决策记录：
  - [ADR 0001：选择 Tauri v2 + Rust 后端](./docs/adr/0001-tauri-v2-rust-backend.md)
  - [ADR 0002：跨平台分层安全输入脱敏策略](./docs/adr/0002-layered-secure-input-suppression.md)
