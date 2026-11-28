# Use Tauri v2 with a Rust Backend for Cross-Platform Desktop Pet

We chose Tauri v2 (Rust backend + TypeScript/Canvas frontend) over Electron and Go/Wails for the macOS + Windows desktop pet. As an all-day corner companion, low idle memory footprint and reliable OS-level integration (transparent non-activating click-through windows, macOS Spaces and `CGEventTap`, Win32 hooks, and Windows UI Automation COM) outweigh the convenience of the already-installed Node/Go toolchains.

## Considered Options

- **Electron (Node + Chromium)**: Fast frontend iteration with existing Node toolchain, but ~150–250 MB idle RAM is excessive for a corner pet and still requires custom C++/ObjC native addons for hooks, Spaces, and password-field detection.
- **Go + Wails**: Existing Go toolchain available, but weaker built-in click-through/Spaces primitives and painful `cgo`/COM maintenance for macOS arm64 hooks and Windows UI Automation.
