use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter};

static HOOK_STARTED: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModifierFlagsPayload {
    pub meta: bool,
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum InputKind {
    KeyDown,
    KeyUp,
    MouseMove,
    MouseDown,
    MouseUp,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalInputPayload {
    pub kind: InputKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub modifiers: Option<ModifierFlagsPayload>,
    pub is_secure_input: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub button: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub y: Option<f64>,
}

impl GlobalInputPayload {
    fn keyboard(
        kind: InputKind,
        code: String,
        key: Option<String>,
        modifiers: Option<ModifierFlagsPayload>,
        is_secure_input: bool,
    ) -> Self {
        // ADR-0002: when secure input is active the character must never leave this process.
        // The webview only needs `code` to place the paw animation; the label is suppressed by
        // `is_secure_input`, so drop `key` here instead of trusting the frontend to ignore it.
        let key = if is_secure_input { None } else { key };
        Self {
            kind,
            code: Some(code),
            key,
            modifiers,
            is_secure_input,
            button: None,
            x: None,
            y: None,
        }
    }

    fn pointer(kind: InputKind, button: Option<&str>, position: Option<(f64, f64)>) -> Self {
        Self {
            kind,
            code: None,
            key: None,
            modifiers: None,
            is_secure_input: false,
            button: button.map(str::to_owned),
            x: position.map(|(x, _)| x),
            y: position.map(|(_, y)| y),
        }
    }
}

pub fn is_input_monitoring_granted() -> bool {
    #[cfg(target_os = "macos")]
    {
        macos::is_permission_granted()
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

pub fn request_input_monitoring_permission() {
    #[cfg(target_os = "macos")]
    {
        macos::request_permission();
    }
}

pub fn start_global_hook_if_permitted(app: AppHandle) -> bool {
    if !is_input_monitoring_granted() {
        return false;
    }
    if HOOK_STARTED.swap(true, Ordering::SeqCst) {
        return true;
    }

    #[cfg(target_os = "macos")]
    {
        if !macos::spawn_hook_thread(app) {
            HOOK_STARTED.store(false, Ordering::SeqCst);
            return false;
        }
        true
    }

    #[cfg(target_os = "windows")]
    {
        if !windows_impl::spawn_hook_thread(app) {
            HOOK_STARTED.store(false, Ordering::SeqCst);
            return false;
        }
        true
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = app;
        false
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use core_foundation::runloop::{kCFRunLoopCommonModes, CFRunLoop};
    use core_graphics::display::CGDisplay;
    use core_graphics::event::{
        CGEvent, CGEventFlags, CGEventTap, CGEventTapLocation, CGEventTapOptions,
        CGEventTapPlacement, CGEventType, EventField,
    };
    use core_foundation::base::TCFType;
    use core_foundation::mach_port::CFMachPort;
    use std::cell::{Cell, RefCell};
    use std::collections::HashSet;
    use std::ffi::c_void;
    use std::process::Command;
    use std::rc::Rc;
    use std::time::{Duration, Instant};

    thread_local! {
        static HELD_MOD_KEYCODES: RefCell<HashSet<u16>> = RefCell::new(HashSet::new());
        static LAST_MOUSE_MOVE_EMIT: Cell<Option<Instant>> = const { Cell::new(None) };
    }

    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn IsSecureEventInputEnabled() -> bool;
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGPreflightListenEventAccess() -> bool;
        fn CGRequestListenEventAccess() -> bool;
        fn CGEventTapEnable(tap: *mut c_void, enable: bool);
    }

    pub fn is_permission_granted() -> bool {
        // Input Monitoring and Accessibility are separate TCC grants. Only ListenEvent allows
        // creating the HID event tap, so checking AXIsProcessTrusted() here would report
        // "granted" while CGEventTap::new keeps failing.
        unsafe { CGPreflightListenEventAccess() }
    }

    pub fn request_permission() {
        unsafe {
            let _ = CGRequestListenEventAccess();
        }
        let _ = Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent")
            .spawn();
    }

    pub fn spawn_hook_thread(app: AppHandle) -> bool {
        let (tx, rx) = std::sync::mpsc::channel::<bool>();

        std::thread::Builder::new()
            .name("cat-pet-macos-hook".to_string())
            .spawn(move || {
                let events = vec![
                    CGEventType::KeyDown,
                    CGEventType::KeyUp,
                    CGEventType::FlagsChanged,
                    CGEventType::MouseMoved,
                    CGEventType::LeftMouseDown,
                    CGEventType::LeftMouseUp,
                    CGEventType::RightMouseDown,
                    CGEventType::RightMouseUp,
                    CGEventType::OtherMouseDown,
                    CGEventType::OtherMouseUp,
                    CGEventType::LeftMouseDragged,
                    CGEventType::RightMouseDragged,
                ];

                let app_handle = app.clone();
                // The window server disables taps whose callback is too slow and never re-enables
                // them; keep a handle to the mach port so TapDisabledByTimeout can be recovered.
                let tap_port: Rc<RefCell<Option<CFMachPort>>> = Rc::new(RefCell::new(None));
                let port_for_callback = Rc::clone(&tap_port);
                let tap_result = CGEventTap::new(
                    CGEventTapLocation::HID,
                    CGEventTapPlacement::HeadInsertEventTap,
                    CGEventTapOptions::ListenOnly,
                    events,
                    move |_proxy, event_type, event| {
                        match event_type {
                            CGEventType::TapDisabledByTimeout
                            | CGEventType::TapDisabledByUserInput => {
                                if let Some(port) = port_for_callback.borrow().as_ref() {
                                    unsafe {
                                        CGEventTapEnable(
                                            port.as_concrete_TypeRef() as *mut c_void,
                                            true,
                                        )
                                    };
                                }
                            }
                            _ => handle_cg_event(&app_handle, event_type, event),
                        }
                        None
                    },
                );

                let Ok(tap) = tap_result else {
                    let _ = tx.send(false);
                    return;
                };
                *tap_port.borrow_mut() = Some(tap.mach_port.clone());

                let Ok(loop_source) = tap.mach_port.create_runloop_source(0) else {
                    let _ = tx.send(false);
                    return;
                };

                unsafe {
                    let run_loop = CFRunLoop::get_current();
                    run_loop.add_source(&loop_source, kCFRunLoopCommonModes);
                    tap.enable();
                }
                let _ = tx.send(true);
                CFRunLoop::run_current();
            })
            .ok();

        rx.recv().unwrap_or(false)
    }

    fn handle_cg_event(app: &AppHandle, event_type: CGEventType, event: &CGEvent) {
        let is_secure = unsafe { IsSecureEventInputEnabled() };
        let flags = event.get_flags();
        let modifiers = ModifierFlagsPayload {
            meta: flags.contains(CGEventFlags::CGEventFlagCommand),
            ctrl: flags.contains(CGEventFlags::CGEventFlagControl),
            alt: flags.contains(CGEventFlags::CGEventFlagAlternate),
            shift: flags.contains(CGEventFlags::CGEventFlagShift),
        };

        match event_type {
            CGEventType::KeyDown => {
                let keycode =
                    event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE) as u16;
                let is_repeat =
                    event.get_integer_value_field(EventField::KEYBOARD_EVENT_AUTOREPEAT) != 0;
                if is_repeat {
                    return;
                }
                let (code, key) = map_macos_keycode(keycode);
                let _ = app.emit(
                    "global-input",
                    GlobalInputPayload::keyboard(
                        InputKind::KeyDown,
                        code,
                        Some(key),
                        Some(modifiers),
                        is_secure,
                    ),
                );
            }
            CGEventType::KeyUp => {
                let keycode =
                    event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE) as u16;
                let (code, _) = map_macos_keycode(keycode);
                let _ = app.emit(
                    "global-input",
                    GlobalInputPayload::keyboard(
                        InputKind::KeyUp,
                        code,
                        None,
                        None,
                        is_secure,
                    ),
                );
            }
            CGEventType::FlagsChanged => {
                let keycode =
                    event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE) as u16;
                let (code, key) = map_macos_keycode(keycode);
                let flag_active = match code.as_str() {
                    "ShiftLeft" | "ShiftRight" => modifiers.shift,
                    "ControlLeft" | "ControlRight" => modifiers.ctrl,
                    "AltLeft" | "AltRight" => modifiers.alt,
                    "MetaLeft" | "MetaRight" => modifiers.meta,
                    _ => return,
                };

                // Track per-physical-keycode state so releasing Left Shift while Right Shift is
                // still held emits key_up for Left Shift instead of re-emitting key_down!
                let pressed = HELD_MOD_KEYCODES.with(|cell| {
                    let mut held = cell.borrow_mut();
                    if !flag_active {
                        held.remove(&keycode);
                        false
                    } else if held.contains(&keycode) {
                        held.remove(&keycode);
                        false
                    } else {
                        held.insert(keycode);
                        true
                    }
                });

                let _ = app.emit(
                    "global-input",
                    GlobalInputPayload::keyboard(
                        if pressed { InputKind::KeyDown } else { InputKind::KeyUp },
                        code,
                        if pressed { Some(key) } else { None },
                        if pressed { Some(modifiers) } else { None },
                        is_secure,
                    ),
                );
            }
            CGEventType::MouseMoved
            | CGEventType::LeftMouseDragged
            | CGEventType::RightMouseDragged => {
                // Cap cursor traffic at ~60Hz: the tap is global and every emit crosses the IPC
                // boundary, so forwarding 100+Hz moves just burns CPU and risks a slow-tap disable.
                let should_emit = LAST_MOUSE_MOVE_EMIT.with(|cell| {
                    let now = Instant::now();
                    let due = cell
                        .get()
                        .is_none_or(|last| now.duration_since(last) >= Duration::from_millis(16));
                    if due {
                        cell.set(Some(now));
                    }
                    due
                });
                if !should_emit {
                    return;
                }
                let (nx, ny) = normalize_macos_point(event);
                let _ = app.emit(
                    "global-input",
                    GlobalInputPayload::pointer(InputKind::MouseMove, None, Some((nx, ny))),
                );
            }
            CGEventType::LeftMouseDown
            | CGEventType::RightMouseDown
            | CGEventType::OtherMouseDown => {
                let (nx, ny) = normalize_macos_point(event);
                let button = match event_type {
                    CGEventType::LeftMouseDown => "left",
                    CGEventType::RightMouseDown => "right",
                    _ => "other",
                };
                let _ = app.emit(
                    "global-input",
                    GlobalInputPayload::pointer(
                        InputKind::MouseDown,
                        Some(button),
                        Some((nx, ny)),
                    ),
                );
            }
            CGEventType::LeftMouseUp
            | CGEventType::RightMouseUp
            | CGEventType::OtherMouseUp => {
                let button = match event_type {
                    CGEventType::LeftMouseUp => "left",
                    CGEventType::RightMouseUp => "right",
                    _ => "other",
                };
                let _ = app.emit(
                    "global-input",
                    GlobalInputPayload::pointer(InputKind::MouseUp, Some(button), None),
                );
            }
            _ => {}
        }
    }

    fn normalize_macos_point(event: &CGEvent) -> (f64, f64) {
        let loc = event.location();
        // Find the active display containing the cursor so multi-monitor setups don't clamp
        if let Ok(displays) = CGDisplay::active_displays() {
            for id in displays {
                let bounds = CGDisplay::new(id).bounds();
                if loc.x >= bounds.origin.x
                    && loc.x <= bounds.origin.x + bounds.size.width
                    && loc.y >= bounds.origin.y
                    && loc.y <= bounds.origin.y + bounds.size.height
                {
                    let w = bounds.size.width.max(1.0);
                    let h = bounds.size.height.max(1.0);
                    return (
                        ((loc.x - bounds.origin.x) / w).clamp(0.0, 1.0),
                        ((loc.y - bounds.origin.y) / h).clamp(0.0, 1.0),
                    );
                }
            }
        }
        let bounds = CGDisplay::main().bounds();
        let w = bounds.size.width.max(1.0);
        let h = bounds.size.height.max(1.0);
        (
            ((loc.x - bounds.origin.x) / w).clamp(0.0, 1.0),
            ((loc.y - bounds.origin.y) / h).clamp(0.0, 1.0),
        )
    }

    fn map_macos_keycode(code: u16) -> (String, String) {
        let mapped = match code {
            0 => ("KeyA", "a"),
            1 => ("KeyS", "s"),
            2 => ("KeyD", "d"),
            3 => ("KeyF", "f"),
            4 => ("KeyH", "h"),
            5 => ("KeyG", "g"),
            6 => ("KeyZ", "z"),
            7 => ("KeyX", "x"),
            8 => ("KeyC", "c"),
            9 => ("KeyV", "v"),
            11 => ("KeyB", "b"),
            12 => ("KeyQ", "q"),
            13 => ("KeyW", "w"),
            14 => ("KeyE", "e"),
            15 => ("KeyR", "r"),
            16 => ("KeyY", "y"),
            17 => ("KeyT", "t"),
            18 => ("Digit1", "1"),
            19 => ("Digit2", "2"),
            20 => ("Digit3", "3"),
            21 => ("Digit4", "4"),
            22 => ("Digit6", "6"),
            23 => ("Digit5", "5"),
            24 => ("Equal", "="),
            25 => ("Digit9", "9"),
            26 => ("Digit7", "7"),
            27 => ("Minus", "-"),
            28 => ("Digit8", "8"),
            29 => ("Digit0", "0"),
            30 => ("BracketRight", "]"),
            31 => ("KeyO", "o"),
            32 => ("KeyU", "u"),
            33 => ("BracketLeft", "["),
            34 => ("KeyI", "i"),
            35 => ("KeyP", "p"),
            36 => ("Enter", "Enter"),
            37 => ("KeyL", "l"),
            38 => ("KeyJ", "j"),
            39 => ("Quote", "'"),
            40 => ("KeyK", "k"),
            41 => ("Semicolon", ";"),
            42 => ("Backslash", "\\"),
            43 => ("Comma", ","),
            44 => ("Slash", "/"),
            45 => ("KeyN", "n"),
            46 => ("KeyM", "m"),
            47 => ("Period", "."),
            48 => ("Tab", "Tab"),
            49 => ("Space", " "),
            50 => ("Backquote", "`"),
            51 => ("Backspace", "Backspace"),
            53 => ("Escape", "Escape"),
            54 => ("MetaRight", "Meta"),
            55 => ("MetaLeft", "Meta"),
            56 => ("ShiftLeft", "Shift"),
            57 => ("CapsLock", "CapsLock"),
            58 => ("AltLeft", "Alt"),
            59 => ("ControlLeft", "Control"),
            60 => ("ShiftRight", "Shift"),
            61 => ("AltRight", "Alt"),
            62 => ("ControlRight", "Control"),
            96 => ("F5", "F5"),
            97 => ("F6", "F6"),
            98 => ("F7", "F7"),
            99 => ("F3", "F3"),
            100 => ("F8", "F8"),
            101 => ("F9", "F9"),
            103 => ("F11", "F11"),
            109 => ("F10", "F10"),
            111 => ("F12", "F12"),
            117 => ("Delete", "Delete"),
            118 => ("F4", "F4"),
            120 => ("F2", "F2"),
            122 => ("F1", "F1"),
            123 => ("ArrowLeft", "ArrowLeft"),
            124 => ("ArrowRight", "ArrowRight"),
            125 => ("ArrowDown", "ArrowDown"),
            126 => ("ArrowUp", "ArrowUp"),
            _ => return (format!("KeyCode{code}"), String::new()),
        };
        (mapped.0.to_string(), mapped.1.to_string())
    }
}

#[cfg(target_os = "windows")]
mod windows_impl {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashSet;
    use windows::core::PWSTR;
    use windows::Win32::Foundation::{CloseHandle, LPARAM, LRESULT, POINT, WPARAM};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::Accessibility::{CUIAutomation, IUIAutomation};
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_LCONTROL, VK_LMENU, VK_LSHIFT, VK_LWIN, VK_MENU,
        VK_RCONTROL, VK_RMENU, VK_RSHIFT, VK_RWIN, VK_SHIFT,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GetForegroundWindow, GetMessageW, GetSystemMetrics,
        GetWindowThreadProcessId, SetWindowsHookExW, TranslateMessage, KBDLLHOOKSTRUCT, MSG,
        MSLLHOOKSTRUCT, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN,
        SM_YVIRTUALSCREEN, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_KEYUP, WM_LBUTTONDOWN,
        WM_LBUTTONUP, WM_MOUSEMOVE, WM_RBUTTONDOWN, WM_RBUTTONUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
    };

    const SENSITIVE_PROCESSES: &[&str] = &[
        "1password.exe",
        "bitwarden.exe",
        "keepass.exe",
        "keepassxc.exe",
        "enpass.exe",
        "dashlane.exe",
        "lastpass.exe",
        "roboform.exe",
        "credentialuibroker.exe",
        "windowsterminal.exe",
        "wt.exe",
        "cmd.exe",
        "powershell.exe",
        "pwsh.exe",
        "putty.exe",
        "wezterm-gui.exe",
        "alacritty.exe",
        "mintty.exe",
    ];

    thread_local! {
        static APP_HANDLE: RefCell<Option<AppHandle>> = const { RefCell::new(None) };
        static UIA: RefCell<Option<IUIAutomation>> = const { RefCell::new(None) };
        static HELD_VKS: RefCell<HashSet<u32>> = RefCell::new(HashSet::new());
    }

    /// Installs both low-level hooks and reports whether they actually attached, so the caller
    /// can keep showing the permission banner instead of pretending the hook is running.
    pub fn spawn_hook_thread(app: AppHandle) -> bool {
        let (tx, rx) = std::sync::mpsc::channel::<bool>();
        let spawned = std::thread::Builder::new()
            .name("cat-pet-win-hook".to_string())
            .spawn(move || unsafe {
                let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                let uia: Option<IUIAutomation> =
                    CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok();
                APP_HANDLE.with(|cell| *cell.borrow_mut() = Some(app));
                UIA.with(|cell| *cell.borrow_mut() = uia);

                let _kb_hook = match SetWindowsHookExW(WH_KEYBOARD_LL, Some(kb_proc), None, 0) {
                    Ok(hook) => hook,
                    Err(_) => {
                        let _ = tx.send(false);
                        return;
                    }
                };
                let _ms_hook = match SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), None, 0) {
                    Ok(hook) => hook,
                    Err(_) => {
                        let _ = tx.send(false);
                        return;
                    }
                };
                let _ = tx.send(true);

                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
                // Hook thread is gone (message loop exited) — let a later permission check retry.
                HOOK_STARTED.store(false, Ordering::SeqCst);
            });

        spawned.is_ok() && rx.recv().unwrap_or(false)
    }

    fn is_key_down(vk: i32) -> bool {
        unsafe { (GetAsyncKeyState(vk) as u16 & 0x8000) != 0 }
    }

    fn is_sensitive_foreground_process() -> bool {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return false;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 {
                // Cannot identify the foreground process — fail closed rather than leak labels.
                return true;
            }
            let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
                // Typically an elevated/protected foreground app; we must not show its keystrokes.
                return true;
            };
            let mut buf = [0u16; 260];
            let mut size = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut size,
            );
            let _ = CloseHandle(handle);
            if ok.is_err() || size == 0 {
                return true;
            }
            let path = String::from_utf16_lossy(&buf[..size as usize]).to_ascii_lowercase();
            let exe = path.rsplit('\\').next().unwrap_or(&path);
            SENSITIVE_PROCESSES.iter().any(|&p| p == exe)
        }
    }

    fn is_secure_input_active() -> bool {
        if is_sensitive_foreground_process() {
            return true;
        }
        UIA.with(|cell| {
            let binding = cell.borrow();
            // Fail closed: if UI Automation is unavailable we cannot prove the focused control is
            // not a password box, so treat the input as sensitive instead of showing raw keys.
            let Some(uia) = binding.as_ref() else {
                return true;
            };
            unsafe {
                let Ok(el) = uia.GetFocusedElement() else {
                    return true;
                };
                el.CurrentIsPassword().map(|b| b.as_bool()).unwrap_or(true)
            }
        })
    }

    unsafe extern "system" fn kb_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 && lparam.0 != 0 {
            let kb = *(lparam.0 as *const KBDLLHOOKSTRUCT);
            let msg = wparam.0 as u32;
            let is_down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
            let is_up = msg == WM_KEYUP || msg == WM_SYSKEYUP;

            if is_down || is_up {
                // Filter out OS auto-repeat key_down while key is held down
                let should_emit = HELD_VKS.with(|cell| {
                    let mut held = cell.borrow_mut();
                    if is_down {
                        held.insert(kb.vkCode)
                    } else {
                        held.remove(&kb.vkCode);
                        true
                    }
                });

                if !should_emit {
                    return CallNextHookEx(None, code, wparam, lparam);
                }

                let (dom_code, key_str) = map_win_vk(kb.vkCode);
                let modifiers = ModifierFlagsPayload {
                    meta: is_key_down(VK_LWIN.0 as i32) || is_key_down(VK_RWIN.0 as i32),
                    ctrl: is_key_down(VK_CONTROL.0 as i32)
                        || is_key_down(VK_LCONTROL.0 as i32)
                        || is_key_down(VK_RCONTROL.0 as i32),
                    alt: is_key_down(VK_MENU.0 as i32)
                        || is_key_down(VK_LMENU.0 as i32)
                        || is_key_down(VK_RMENU.0 as i32),
                    shift: is_key_down(VK_SHIFT.0 as i32)
                        || is_key_down(VK_LSHIFT.0 as i32)
                        || is_key_down(VK_RSHIFT.0 as i32),
                };
                // Sample on key_up too: if focus moved into a password field while a key was
                // held, the key_up must still report secure so the frontend clears stale bubbles.
                let is_secure = is_secure_input_active();
                APP_HANDLE.with(|cell| {
                    if let Some(app) = cell.borrow().as_ref() {
                        let _ = app.emit(
                            "global-input",
                            GlobalInputPayload::keyboard(
                                if is_down { InputKind::KeyDown } else { InputKind::KeyUp },
                                dom_code,
                                if is_down { Some(key_str) } else { None },
                                if is_down { Some(modifiers) } else { None },
                                is_secure,
                            ),
                        );
                    }
                });
            }
        }
        CallNextHookEx(None, code, wparam, lparam)
    }

    unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 && lparam.0 != 0 {
            let ms = *(lparam.0 as *const MSLLHOOKSTRUCT);
            let msg = wparam.0 as u32;
            let (nx, ny) = normalize_win_point(ms.pt);

            let payload = match msg {
                WM_MOUSEMOVE => Some((InputKind::MouseMove, None)),
                WM_LBUTTONDOWN => Some((InputKind::MouseDown, Some("left"))),
                WM_LBUTTONUP => Some((InputKind::MouseUp, Some("left"))),
                WM_RBUTTONDOWN => Some((InputKind::MouseDown, Some("right"))),
                WM_RBUTTONUP => Some((InputKind::MouseUp, Some("right"))),
                _ => None,
            };

            if let Some((kind, button)) = payload {
                let position = match kind {
                    InputKind::MouseUp => None,
                    _ => Some((nx, ny)),
                };
                APP_HANDLE.with(|cell| {
                    if let Some(app) = cell.borrow().as_ref() {
                        let _ = app.emit(
                            "global-input",
                            GlobalInputPayload::pointer(kind, button, position),
                        );
                    }
                });
            }
        }
        CallNextHookEx(None, code, wparam, lparam)
    }

    unsafe fn normalize_win_point(pt: POINT) -> (f64, f64) {
        let vx = GetSystemMetrics(SM_XVIRTUALSCREEN) as f64;
        let vy = GetSystemMetrics(SM_YVIRTUALSCREEN) as f64;
        let vw = GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1) as f64;
        let vh = GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1) as f64;
        (((pt.x as f64 - vx) / vw).clamp(0.0, 1.0), ((pt.y as f64 - vy) / vh).clamp(0.0, 1.0))
    }

    fn map_win_vk(vk: u32) -> (String, String) {
        let mapped = match vk {
            0x41..=0x5A => {
                let ch = (vk as u8) as char;
                return (format!("Key{ch}"), ch.to_ascii_lowercase().to_string());
            }
            0x30..=0x39 => {
                let ch = (vk as u8) as char;
                return (format!("Digit{ch}"), ch.to_string());
            }
            0x70..=0x7B => {
                let n = vk - 0x70 + 1;
                return (format!("F{n}"), format!("F{n}"));
            }
            0x08 => ("Backspace", "Backspace"),
            0x09 => ("Tab", "Tab"),
            0x0D => ("Enter", "Enter"),
            0x1B => ("Escape", "Escape"),
            0x20 => ("Space", " "),
            0x25 => ("ArrowLeft", "ArrowLeft"),
            0x26 => ("ArrowUp", "ArrowUp"),
            0x27 => ("ArrowRight", "ArrowRight"),
            0x28 => ("ArrowDown", "ArrowDown"),
            0x2E => ("Delete", "Delete"),
            0xA0 => ("ShiftLeft", "Shift"),
            0xA1 => ("ShiftRight", "Shift"),
            0xA2 => ("ControlLeft", "Control"),
            0xA3 => ("ControlRight", "Control"),
            0xA4 => ("AltLeft", "Alt"),
            0xA5 => ("AltRight", "Alt"),
            0x5B => ("MetaLeft", "Meta"),
            0x5C => ("MetaRight", "Meta"),
            0xBA => ("Semicolon", ";"),
            0xBB => ("Equal", "="),
            0xBC => ("Comma", ","),
            0xBD => ("Minus", "-"),
            0xBE => ("Period", "."),
            0xBF => ("Slash", "/"),
            0xC0 => ("Backquote", "`"),
            0xDB => ("BracketLeft", "["),
            0xDC => ("Backslash", "\\"),
            0xDD => ("BracketRight", "]"),
            0xDE => ("Quote", "'"),
            _ => return (format!("VK{vk}"), String::new()),
        };
        (mapped.0.to_string(), mapped.1.to_string())
    }
}
