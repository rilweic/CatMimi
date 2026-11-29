use serde::Serialize;
use tauri::{
    menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    AppHandle, Emitter, LogicalSize, Manager, Size, WebviewWindow, Wry,
};

/// Roster shipped with the built-in starter packs; the tray/menu labels live here only.
const ROSTER: [(&str, &str); 3] = [
    ("siamese", "煤球（暹罗）"),
    ("orange-tabby", "橘座（橘白）"),
    ("tuxedo", "黑煤（小黑猫）"),
];

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ShiftPolicyKind {
    ActiveMinutes,
    Keystrokes,
    Off,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyBubbleMode {
    All,
    ShortcutsOnly,
    Off,
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum PetCommandPayload {
    SelectCat { cat_id: String },
    RotateNext,
    SetShiftPolicy {
        kind: ShiftPolicyKind,
        value: u32,
    },
    SetKeyBubbleMode {
        mode: KeyBubbleMode,
    },
    SetPrivacyMuted {
        muted: bool,
    },
    SetClickThrough {
        enabled: bool,
    },
    SetSoundEnabled {
        enabled: bool,
    },
    SetScale {
        scale: f64,
    },
}

const BASE_WINDOW_WIDTH: f64 = 420.0;
const BASE_WINDOW_HEIGHT: f64 = 300.0;
const SCALE_MIN: f64 = 0.5;
const SCALE_MAX: f64 = 2.0;

/// The single menu instance shared by the tray icon and the native right-click popup.
/// Keeping one instance means check states (Click-Through / sound / privacy mute) stay
/// in sync no matter which entry point the user clicked.
pub struct PetMenu {
    pub menu: Menu<Wry>,
    pub click_through: CheckMenuItem<Wry>,
    pub sound: CheckMenuItem<Wry>,
    pub privacy_mute: CheckMenuItem<Wry>,
}

pub fn build_pet_menu(app: &AppHandle) -> tauri::Result<PetMenu> {
    let cat_items = ROSTER
        .iter()
        .map(|(id, name)| MenuItem::with_id(app, format!("cat:{id}"), *name, true, None::<&str>))
        .collect::<tauri::Result<Vec<MenuItem<Wry>>>>()?;
    let cat_next = MenuItem::with_id(app, "cat:next", "交棒下一只 ↻", true, None::<&str>)?;
    let cat_separator = PredefinedMenuItem::separator(app)?;
    let mut cat_refs: Vec<&dyn IsMenuItem<Wry>> = cat_items
        .iter()
        .map(|item| item as &dyn IsMenuItem<Wry>)
        .collect();
    cat_refs.push(&cat_separator);
    cat_refs.push(&cat_next);
    let cat_menu = Submenu::with_items(app, "值班猫 (Roster)", true, &cat_refs)?;

    let shift_15m = MenuItem::with_id(app, "shift:15m", "每 15 分钟", true, None::<&str>)?;
    let shift_30m = MenuItem::with_id(app, "shift:30m", "每 30 分钟", true, None::<&str>)?;
    let shift_500k = MenuItem::with_id(app, "shift:500k", "每 500 键", true, None::<&str>)?;
    let shift_off = MenuItem::with_id(app, "shift:off", "关闭自动轮班", true, None::<&str>)?;
    let shift_menu = Submenu::with_items(
        app,
        "轮班策略 (Shift)",
        true,
        &[&shift_15m, &shift_30m, &shift_500k, &shift_off],
    )?;

    let bubble_all = MenuItem::with_id(app, "bubble:all", "全键显示", true, None::<&str>)?;
    let bubble_short =
        MenuItem::with_id(app, "bubble:shortcuts_only", "仅组合键与功能键", true, None::<&str>)?;
    let bubble_off = MenuItem::with_id(app, "bubble:off", "关闭气泡", true, None::<&str>)?;
    let privacy_mute = CheckMenuItem::with_id(
        app,
        "toggle:privacy_mute",
        "隐私静音（屏蔽字符）",
        true,
        false,
        None::<&str>,
    )?;
    let bubble_menu = Submenu::with_items(
        app,
        "按键气泡与隐私",
        true,
        &[
            &bubble_all,
            &bubble_short,
            &bubble_off,
            &PredefinedMenuItem::separator(app)?,
            &privacy_mute,
        ],
    )?;

    let scale_50 = MenuItem::with_id(app, "scale:0.5", "50%", true, None::<&str>)?;
    let scale_75 = MenuItem::with_id(app, "scale:0.75", "75%", true, None::<&str>)?;
    let scale_100 = MenuItem::with_id(app, "scale:1.0", "100%", true, None::<&str>)?;
    let scale_125 = MenuItem::with_id(app, "scale:1.25", "125%", true, None::<&str>)?;
    let scale_150 = MenuItem::with_id(app, "scale:1.5", "150%", true, None::<&str>)?;
    let scale_175 = MenuItem::with_id(app, "scale:1.75", "175%", true, None::<&str>)?;
    let scale_200 = MenuItem::with_id(app, "scale:2.0", "200%", true, None::<&str>)?;
    let scale_menu = Submenu::with_items(
        app,
        "整体大小",
        true,
        &[
            &scale_50,
            &scale_75,
            &scale_100,
            &scale_125,
            &scale_150,
            &scale_175,
            &scale_200,
        ],
    )?;

    let click_through = CheckMenuItem::with_id(
        app,
        "toggle:click_through",
        "点击穿透 (Click-Through)",
        true,
        false,
        None::<&str>,
    )?;
    let sound_toggle = CheckMenuItem::with_id(
        app,
        "toggle:sound",
        "抚摸呼噜与猫叫声",
        true,
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(app, "app:quit", "退出 Cat Pet", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &cat_menu,
            &shift_menu,
            &bubble_menu,
            &scale_menu,
            &PredefinedMenuItem::separator(app)?,
            &click_through,
            &sound_toggle,
            &PredefinedMenuItem::separator(app)?,
            &quit_item,
        ],
    )?;

    Ok(PetMenu {
        menu,
        click_through,
        sound: sound_toggle,
        privacy_mute,
    })
}

pub fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let state = app.state::<PetMenu>();
    let ct_handle = state.click_through.clone();
    let sound_handle = state.sound.clone();
    let privacy_handle = state.privacy_mute.clone();

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&state.menu)
        .tooltip("Cat Pet")
        .on_menu_event(move |app, event| {
            let id = event.id.as_ref();
            match id {
                "cat:next" => {
                    let _ = app.emit("pet-command", PetCommandPayload::RotateNext);
                }
                "shift:15m" => {
                    let _ = app.emit("pet-command", PetCommandPayload::SetShiftPolicy { kind: ShiftPolicyKind::ActiveMinutes, value: 15 });
                }
                "shift:30m" => {
                    let _ = app.emit("pet-command", PetCommandPayload::SetShiftPolicy { kind: ShiftPolicyKind::ActiveMinutes, value: 30 });
                }
                "shift:500k" => {
                    let _ = app.emit("pet-command", PetCommandPayload::SetShiftPolicy { kind: ShiftPolicyKind::Keystrokes, value: 500 });
                }
                "shift:off" => {
                    let _ = app.emit("pet-command", PetCommandPayload::SetShiftPolicy { kind: ShiftPolicyKind::Off, value: 0 });
                }
                "bubble:all" => {
                    let _ = app.emit("pet-command", PetCommandPayload::SetKeyBubbleMode { mode: KeyBubbleMode::All });
                }
                "bubble:shortcuts_only" => {
                    let _ = app.emit("pet-command", PetCommandPayload::SetKeyBubbleMode { mode: KeyBubbleMode::ShortcutsOnly });
                }
                "bubble:off" => {
                    let _ = app.emit("pet-command", PetCommandPayload::SetKeyBubbleMode { mode: KeyBubbleMode::Off });
                }
                "scale:0.5"
                | "scale:0.75"
                | "scale:1.0"
                | "scale:1.25"
                | "scale:1.5"
                | "scale:1.75"
                | "scale:2.0" => {
                    if let Ok(scale) = id.trim_start_matches("scale:").parse::<f64>() {
                        apply_window_scale(app, scale);
                        let _ = app.emit("pet-command", PetCommandPayload::SetScale { scale });
                    }
                }
                "toggle:privacy_mute" => {
                    let muted = privacy_handle.is_checked().unwrap_or(false);
                    let _ = app.emit("pet-command", PetCommandPayload::SetPrivacyMuted { muted });
                }
                "toggle:click_through" => {
                    let enabled = ct_handle.is_checked().unwrap_or(false);
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.set_ignore_cursor_events(enabled);
                    }
                    let _ = app.emit("pet-command", PetCommandPayload::SetClickThrough { enabled });
                }
                "toggle:sound" => {
                    let enabled = sound_handle.is_checked().unwrap_or(true);
                    let _ = app.emit("pet-command", PetCommandPayload::SetSoundEnabled { enabled });
                }
                "app:quit" => {
                    app.exit(0);
                }
                _ => {
                    if let Some(cat_id) = id.strip_prefix("cat:") {
                        let _ = app.emit(
                            "pet-command",
                            PetCommandPayload::SelectCat { cat_id: cat_id.to_owned() },
                        );
                    }
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

pub fn popup_native_context_menu(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    let state = app.state::<PetMenu>();
    window.popup_menu(&state.menu)
}

pub fn apply_window_scale(app: &AppHandle, scale: f64) {
    let clamped = scale.clamp(SCALE_MIN, SCALE_MAX);
    if let Some(win) = app.get_webview_window("main") {
        let w = (BASE_WINDOW_WIDTH * clamped).round();
        let h = (BASE_WINDOW_HEIGHT * clamped).round();
        let _ = win.set_size(Size::Logical(LogicalSize { width: w, height: h }));
    }
}
