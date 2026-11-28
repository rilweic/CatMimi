import type { InputEvent } from '../domain/types';

export type InputListener = (event: InputEvent) => void;

/**
 * Platform-agnostic input source.
 * Phase 1 uses BrowserInputAdapter (DOM events in browser preview);
 * Phase 2 plugs in TauriInputAdapter (OS-level CGEventTap / Win32 hooks).
 */
export interface InputAdapter {
  readonly kind: 'browser' | 'tauri';
  start(listener: InputListener): void;
  stop(): void;
  /** Preview-only helper to simulate OS Secure Input Suppression in browser mode. */
  setSimulatedSecureInput?(enabled: boolean): void;
}
