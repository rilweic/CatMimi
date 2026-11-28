import { formatKeyLabel, isShortcutOrFunctionKey } from './keyLayout';
import type { KeyBubbleMode, ModifierFlags } from './types';

export interface KeyBubbleItem {
  id: number;
  label: string;
  createdAt: number;
  expiresAt: number;
  isShortcut: boolean;
}

export interface KeyBubbleConfig {
  lifetimeMs: number;
  maxVisible: number;
  platform: 'mac' | 'win';
}

export const DEFAULT_KEY_BUBBLE_CONFIG: KeyBubbleConfig = {
  lifetimeMs: 950,
  maxVisible: 3,
  platform: 'mac',
};

export class KeyBubbleEngine {
  private mode: KeyBubbleMode;
  private privacyMuted = false;
  private nextId = 1;
  private items: KeyBubbleItem[] = [];
  private readonly config: KeyBubbleConfig;

  constructor(
    mode: KeyBubbleMode = 'all',
    config: Partial<KeyBubbleConfig> = {},
  ) {
    this.mode = mode;
    this.config = { ...DEFAULT_KEY_BUBBLE_CONFIG, ...config };
  }

  setMode(mode: KeyBubbleMode): void {
    this.mode = mode;
    if (mode === 'off') {
      this.items = [];
    }
  }

  getMode(): KeyBubbleMode {
    return this.mode;
  }

  setPrivacyMuted(muted: boolean): void {
    this.privacyMuted = muted;
    if (muted) {
      this.items = [];
    }
  }

  isPrivacyMuted(): boolean {
    return this.privacyMuted;
  }

  pushKey(params: {
    code: string;
    key: string;
    modifiers: ModifierFlags;
    isSecureInput: boolean;
    timestamp: number;
  }): KeyBubbleItem | null {
    // Secure Input Suppression & Privacy Mute always win
    if (params.isSecureInput || this.privacyMuted) {
      return null;
    }

    if (this.mode === 'off') {
      return null;
    }

    const shortcutOrFn = isShortcutOrFunctionKey(params.code, params.modifiers);
    if (this.mode === 'shortcuts_only' && !shortcutOrFn) {
      return null;
    }

    const label = formatKeyLabel(
      params.code,
      params.key,
      params.modifiers,
      this.config.platform,
    );
    if (!label) return null;

    const item: KeyBubbleItem = {
      id: this.nextId++,
      label,
      createdAt: params.timestamp,
      expiresAt: params.timestamp + this.config.lifetimeMs,
      isShortcut: shortcutOrFn,
    };

    this.items.push(item);
    if (this.items.length > this.config.maxVisible) {
      this.items = this.items.slice(this.items.length - this.config.maxVisible);
    }
    return item;
  }

  tick(now: number): readonly KeyBubbleItem[] {
    this.items = this.items.filter((item) => now < item.expiresAt);
    return this.items;
  }

  getActiveBubbles(): readonly KeyBubbleItem[] {
    return this.items;
  }
}
