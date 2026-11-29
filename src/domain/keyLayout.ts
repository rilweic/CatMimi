import type { HandZone, KeyTargetPosition, ModifierFlags } from './types';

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

// Windows VK / macOS virtual keycodes that have no DOM `code`, used to turn the raw fallback
// ("VK20", "KeyCode115") into a readable key name instead of showing the number.
const WIN_VK_LABELS: Record<number, string> = {
  20: '⇪',
  33: 'PgUp',
  34: 'PgDn',
  35: 'End',
  36: 'Home',
  44: 'PrtSc',
  45: 'Ins',
  93: 'Menu',
  144: 'Num',
  145: 'ScrLk',
};

const MAC_KEYCODE_LABELS: Record<number, string> = {
  57: '⇪',
  65: 'Num.',
  67: 'Num*',
  69: 'Num+',
  71: 'Clear',
  75: 'Num/',
  76: 'Num⏎',
  78: 'Num-',
  82: 'Num0',
  83: 'Num1',
  84: 'Num2',
  85: 'Num3',
  86: 'Num4',
  87: 'Num5',
  88: 'Num6',
  89: 'Num7',
  91: 'Num8',
  92: 'Num9',
  114: 'Ins',
  115: 'Home',
  116: 'PgUp',
  117: '⌦',
  119: 'End',
  121: 'PgDn',
};

function formatLegacyKeyCode(code: string): string | null {
  const match = /^(VK|KeyCode)(\d+)$/.exec(code);
  if (!match) return null;
  const numeric = Number(match[2]);
  const table = match[1] === 'VK' ? WIN_VK_LABELS : MAC_KEYCODE_LABELS;
  return table[numeric] ?? null;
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
  return key || formatLegacyKeyCode(code) || code;
}

/**
 * Physical key positions on the cat-facing 5-row keyboard in VIEWER coordinates:
 * - col = 0.0 (viewer's left = cat's right: Enter, Backspace, P, L, M)
 * - col = 1.0 (viewer's right = cat's left: Esc, Tab, Q, A, Z, 1)
 * - row = 0.0 (top row closest to cat: Space, Cmd, Ctrl)
 * - row = 1.0 (bottom row closest to viewer: 1..0, Esc, Backspace)
 */
const CAT_FACING_KEY_MAP: Record<string, KeyTargetPosition> = {
  // Row 0: Spacebar & modifiers (closest to cat)
  ControlRight: { col: 0.08, row: 0.10 },
  AltRight: { col: 0.17, row: 0.10 },
  MetaRight: { col: 0.26, row: 0.10 },
  Space: { col: 0.50, row: 0.10 },
  MetaLeft: { col: 0.74, row: 0.10 },
  AltLeft: { col: 0.83, row: 0.10 },
  ControlLeft: { col: 0.92, row: 0.10 },

  // Row 1: ZXCVBNM (viewer left -> right is ShiftR, /, ., ,, M, N, B, V, C, X, Z, ShiftL)
  ShiftRight: { col: 0.09, row: 0.31 },
  Slash: { col: 0.19, row: 0.31 },
  Period: { col: 0.26, row: 0.31 },
  Comma: { col: 0.33, row: 0.31 },
  KeyM: { col: 0.40, row: 0.31 },
  KeyN: { col: 0.47, row: 0.31 },
  KeyB: { col: 0.54, row: 0.31 },
  KeyV: { col: 0.61, row: 0.31 },
  KeyC: { col: 0.68, row: 0.31 },
  KeyX: { col: 0.75, row: 0.31 },
  KeyZ: { col: 0.82, row: 0.31 },
  ShiftLeft: { col: 0.92, row: 0.31 },

  // Row 2: ASDFGHJKL + Enter
  Enter: { col: 0.10, row: 0.52 },
  NumpadEnter: { col: 0.10, row: 0.52 },
  Quote: { col: 0.21, row: 0.52 },
  Semicolon: { col: 0.28, row: 0.52 },
  KeyL: { col: 0.35, row: 0.52 },
  KeyK: { col: 0.42, row: 0.52 },
  KeyJ: { col: 0.49, row: 0.52 },
  KeyH: { col: 0.56, row: 0.52 },
  KeyG: { col: 0.63, row: 0.52 },
  KeyF: { col: 0.70, row: 0.52 },
  KeyD: { col: 0.77, row: 0.52 },
  KeyS: { col: 0.84, row: 0.52 },
  KeyA: { col: 0.90, row: 0.52 },
  CapsLock: { col: 0.96, row: 0.52 },

  // Row 3: QWERTYUIOP
  Backslash: { col: 0.06, row: 0.73 },
  BracketRight: { col: 0.12, row: 0.73 },
  BracketLeft: { col: 0.19, row: 0.73 },
  KeyP: { col: 0.26, row: 0.73 },
  KeyO: { col: 0.33, row: 0.73 },
  KeyI: { col: 0.40, row: 0.73 },
  KeyU: { col: 0.47, row: 0.73 },
  KeyY: { col: 0.54, row: 0.73 },
  KeyT: { col: 0.61, row: 0.73 },
  KeyR: { col: 0.68, row: 0.73 },
  KeyE: { col: 0.75, row: 0.73 },
  KeyW: { col: 0.82, row: 0.73 },
  KeyQ: { col: 0.89, row: 0.73 },
  Tab: { col: 0.96, row: 0.73 },

  // Row 4: Number row + Backspace + Esc (closest to viewer)
  Backspace: { col: 0.08, row: 0.93 },
  Delete: { col: 0.08, row: 0.93 },
  Equal: { col: 0.16, row: 0.93 },
  Minus: { col: 0.22, row: 0.93 },
  Digit0: { col: 0.28, row: 0.93 },
  Digit9: { col: 0.35, row: 0.93 },
  Digit8: { col: 0.42, row: 0.93 },
  Digit7: { col: 0.49, row: 0.93 },
  Digit6: { col: 0.56, row: 0.93 },
  Digit5: { col: 0.63, row: 0.93 },
  Digit4: { col: 0.70, row: 0.93 },
  Digit3: { col: 0.77, row: 0.93 },
  Digit2: { col: 0.84, row: 0.93 },
  Digit1: { col: 0.90, row: 0.93 },
  Backquote: { col: 0.95, row: 0.93 },
  Escape: { col: 0.95, row: 0.93 },

  // Arrows on viewer's bottom-left (cat's right-bottom)
  ArrowLeft: { col: 0.14, row: 0.15 },
  ArrowDown: { col: 0.10, row: 0.15 },
  ArrowRight: { col: 0.06, row: 0.15 },
  ArrowUp: { col: 0.10, row: 0.25 },
};

export function resolveKeyTarget(code: string): KeyTargetPosition {
  const exact = CAT_FACING_KEY_MAP[code];
  if (exact) return exact;
  if (/^F([1-6])$/.test(code)) {
    const n = Number(code.slice(1));
    return { col: 0.92 - (n - 1) * 0.07, row: 0.93 };
  }
  if (/^F([7-9]|1[0-2])$/.test(code)) {
    const n = Number(code.slice(1));
    return { col: 0.48 - (n - 7) * 0.07, row: 0.93 };
  }
  if (code.startsWith('Numpad')) {
    return { col: 0.12, row: 0.55 };
  }
  return { col: 0.5, row: 0.52 };
}
