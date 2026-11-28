import type { HandZone, ModifierFlags } from './types';

const LEFT_HAND_CODES = new Set([
  'Escape',
  'Backquote',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Tab',
  'KeyQ',
  'KeyW',
  'KeyE',
  'KeyR',
  'KeyT',
  'CapsLock',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyF',
  'KeyG',
  'ShiftLeft',
  'KeyZ',
  'KeyX',
  'KeyC',
  'KeyV',
  'KeyB',
  'ControlLeft',
  'AltLeft',
  'MetaLeft',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
]);

const RIGHT_HAND_CODES = new Set([
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
  'Digit0',
  'Minus',
  'Equal',
  'Backspace',
  'KeyY',
  'KeyU',
  'KeyI',
  'KeyO',
  'KeyP',
  'BracketLeft',
  'BracketRight',
  'Backslash',
  'KeyH',
  'KeyJ',
  'KeyK',
  'KeyL',
  'Semicolon',
  'Quote',
  'Enter',
  'KeyN',
  'KeyM',
  'Comma',
  'Period',
  'Slash',
  'ShiftRight',
  'ControlRight',
  'AltRight',
  'MetaRight',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Delete',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
]);

const SPECIAL_KEY_LABELS: Record<string, string> = {
  Space: 'Space',
  Enter: '⏎',
  NumpadEnter: '⏎',
  Backspace: '⌫',
  Delete: '⌦',
  Tab: '⇥',
  Escape: 'Esc',
  CapsLock: '⇪',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: '⇧',
  ShiftRight: '⇧',
  ControlLeft: '⌃',
  ControlRight: '⌃',
  AltLeft: '⌥',
  AltRight: '⌥',
  MetaLeft: '⌘',
  MetaRight: '⌘',
};

const MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

export function resolveHandZone(
  code: string,
  modifiers: ModifierFlags,
): HandZone {
  if (code === 'Space') {
    return 'both';
  }
  const hasPrimaryModifier = modifiers.meta || modifiers.ctrl || modifiers.alt;
  if (hasPrimaryModifier && !MODIFIER_CODES.has(code)) {
    return 'both';
  }
  if (LEFT_HAND_CODES.has(code)) {
    return 'left';
  }
  if (RIGHT_HAND_CODES.has(code)) {
    return 'right';
  }
  if (code.startsWith('Numpad')) {
    return 'right';
  }
  return 'right';
}

export function isShortcutOrFunctionKey(
  code: string,
  modifiers: ModifierFlags,
): boolean {
  if (modifiers.meta || modifiers.ctrl || modifiers.alt) {
    return true;
  }
  if (code in SPECIAL_KEY_LABELS && code !== 'Space') {
    return true;
  }
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    return true;
  }
  return false;
}

export function formatKeyLabel(
  code: string,
  key: string,
  modifiers: ModifierFlags,
  platform: 'mac' | 'win' = 'mac',
): string {
  const isStandaloneModifier = MODIFIER_CODES.has(code);
  const parts: string[] = [];

  if (!isStandaloneModifier) {
    if (modifiers.ctrl) parts.push(platform === 'mac' ? '⌃' : 'Ctrl+');
    if (modifiers.alt) parts.push(platform === 'mac' ? '⌥' : 'Alt+');
    if (modifiers.shift && shouldShowShiftPrefix(code, key)) {
      parts.push(platform === 'mac' ? '⇧' : 'Shift+');
    }
    if (modifiers.meta) parts.push(platform === 'mac' ? '⌘' : 'Win+');
  }

  const baseLabel = formatBaseKey(code, key, platform);
  parts.push(baseLabel);
  return parts.join('');
}

function shouldShowShiftPrefix(code: string, key: string): boolean {
  if (code in SPECIAL_KEY_LABELS) return true;
  if (/^F([1-9]|1[0-2])$/.test(code)) return true;
  return key.length > 1;
}

function formatBaseKey(
  code: string,
  key: string,
  platform: 'mac' | 'win',
): string {
  if (platform === 'win') {
    if (code === 'MetaLeft' || code === 'MetaRight') return 'Win';
    if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
    if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
    if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  }
  if (code in SPECIAL_KEY_LABELS) {
    return SPECIAL_KEY_LABELS[code];
  }
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    return code;
  }
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3).toUpperCase();
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5);
  }
  if (key && key.length === 1) {
    return key.toUpperCase();
  }
  return key || code;
}
