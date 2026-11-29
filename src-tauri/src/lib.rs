mod input_hook;
mod tray;

use tauri::{AppHandle, Manager, WebviewWindow};

#[tauri::command]
fn check_input_permission() -> bool {
    input_hook::is_input_monitoring_granted()
}

#[tauri::command]
fn request_input_permission() {
    input_hook::request_input_monitoring_permission();
}

#[tauri::command]
fn start_global_hook_if_permitted(app: AppHandle) -> bool {
    input_hook::start_global_hook_if_permitted(app)
}

#[tauri::command]
fn set_click_through(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    window
        .set_ignore_cursor_events(enabled)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_pet_scale(app: AppHandle, scale: f64) {
    tray::apply_window_scale(&app, scale);
}

#[tauri::command]
fn show_context_menu(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    tray::popup_native_context_menu(&app, &window).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                // Run as a lightweight desktop accessory without cluttering the Dock
                let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_visible_on_all_workspaces(true);
                let _ = window.set_always_on_top(true);
                let _ = window.set_ignore_cursor_events(false);
            }

            // One menu instance shared by the tray icon and the right-click popup, so check
            // states never drift between the two entry points.
            let pet_menu = tray::build_pet_menu(app.handle())?;
            app.manage(pet_menu);
            tray::build_tray(app.handle())?;
            let _ = input_hook::start_global_hook_if_permitted(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            check_input_permission,
            request_input_permission,
            start_global_hook_if_permitted,
            set_click_through,
            set_pet_scale,
            show_context_menu,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Cat Pet");
}
