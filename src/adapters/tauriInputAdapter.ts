import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { ModifierFlags } from '../domain/types';
import type { InputAdapter, InputListener } from './inputAdapter';

interface GlobalInputPayload {
  kind: 'key_down' | 'key_up' | 'mouse_move' | 'mouse_down' | 'mouse_up';
  code?: string;
  key?: string;
  modifiers?: ModifierFlags;
  isSecureInput: boolean;
  button?: 'left' | 'right' | 'other';
  x?: number;
  y?: number;
}

export type PetCommandEvent =
  | { type: 'select_cat'; cat_id: string }
  | { type: 'rotate_next' }
  | { type: 'set_shift_policy'; kind: string; value: number }
  | { type: 'set_key_bubble_mode'; mode: 'all' | 'shortcuts_only' | 'off' }
  | { type: 'set_privacy_muted'; muted: boolean }
  | { type: 'set_click_through'; enabled: boolean }
  | { type: 'set_sound_enabled'; enabled: boolean }
  | { type: 'set_scale'; scale: number };

const DEFAULT_MODS: ModifierFlags = {
  meta: false,
  ctrl: false,
  alt: false,
  shift: false,
};

export class TauriInputAdapter implements InputAdapter {
  readonly kind = 'tauri' as const;
  private listener: InputListener | null = null;
  private unlistenInput: UnlistenFn | null = null;
  private unlistenCommand: UnlistenFn | null = null;
  private permissionPollTimer: number | null = null;

  start(listener: InputListener): void {
    this.listener = listener;
    void listen<GlobalInputPayload>('global-input', (event) => {
      this.dispatchPayload(event.payload);
    }).then((unlisten) => {
      this.unlistenInput = unlisten;
    });
  }

  stop(): void {
    this.unlistenInput?.();
    this.unlistenInput = null;
    this.unlistenCommand?.();
    this.unlistenCommand = null;
    if (this.permissionPollTimer !== null) {
      window.clearInterval(this.permissionPollTimer);
      this.permissionPollTimer = null;
    }
    this.listener = null;
  }

  onPetCommand(handler: (cmd: PetCommandEvent) => void): void {
    void listen<PetCommandEvent>('pet-command', (event) => {
      handler(event.payload);
    }).then((unlisten) => {
      this.unlistenCommand = unlisten;
    });
  }

  async ensurePermissionWithBanner(
    onStatusChange: (granted: boolean) => void,
  ): Promise<void> {
    const granted = await invoke<boolean>('check_input_permission');
    onStatusChange(granted);
    if (granted && (await this.tryStartHook())) {
      return;
    }

    // Either TCC has not granted Input Monitoring yet, or the tap failed to attach despite the
    // grant. Keep polling and re-report status so the banner only disappears once the hook is
    // actually running (README promises "授权后自动恢复").
    if (this.permissionPollTimer !== null) {
      window.clearInterval(this.permissionPollTimer);
    }
    this.permissionPollTimer = window.setInterval(async () => {
      const ok = await invoke<boolean>('check_input_permission');
      if (!ok || !(await this.tryStartHook())) {
        onStatusChange(false);
        return;
      }
      if (this.permissionPollTimer !== null) {
        window.clearInterval(this.permissionPollTimer);
        this.permissionPollTimer = null;
      }
      onStatusChange(true);
    }, 1500);
  }

  private async tryStartHook(): Promise<boolean> {
    try {
      return await invoke<boolean>('start_global_hook_if_permitted');
    } catch {
      return false;
    }
  }

  async requestPermission(): Promise<void> {
    await invoke('request_input_permission');
  }

  async startWindowDragging(): Promise<void> {
    await getCurrentWindow().startDragging();
  }

  async setClickThrough(enabled: boolean): Promise<void> {
    await invoke('set_click_through', { enabled });
  }

  async setWindowScale(scale: number): Promise<void> {
    await invoke('set_pet_scale', { scale });
  }

  async showContextMenu(): Promise<void> {
    await invoke('show_context_menu');
  }

  private dispatchPayload(p: GlobalInputPayload): void {
    if (!this.listener) return;
    const timestamp = performance.now();

    switch (p.kind) {
      case 'key_down':
        if (!p.code) return;
        this.listener({
          type: 'key_down',
          code: p.code,
          key: p.key ?? '',
          modifiers: p.modifiers ?? DEFAULT_MODS,
          isSecureInput: p.isSecureInput,
          timestamp,
        });
        break;
      case 'key_up':
        if (!p.code) return;
        this.listener({
          type: 'key_up',
          code: p.code,
          isSecureInput: p.isSecureInput,
          timestamp,
        });
        break;
      case 'mouse_move':
        this.listener({
          type: 'mouse_move',
          position: { x: p.x ?? 0.5, y: p.y ?? 0.5 },
          timestamp,
        });
        break;
      case 'mouse_down':
        this.listener({
          type: 'mouse_down',
          button: p.button ?? 'left',
          position: { x: p.x ?? 0.5, y: p.y ?? 0.5 },
          timestamp,
        });
        break;
      case 'mouse_up':
        this.listener({
          type: 'mouse_up',
          button: p.button ?? 'left',
          timestamp,
        });
        break;
    }
  }
}
