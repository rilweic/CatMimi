export type ActivityState = 'working' | 'idle' | 'sleeping';

export type HandZone = 'left' | 'right' | 'both';

export type BuiltinPose =
  | 'idle'
  | 'idle_blink'
  | 'left_paw'
  | 'right_paw'
  | 'both_paws'
  | 'mouse_track'
  | 'mouse_click'
  | 'sleeping'
  | 'poke';

export type Pose = BuiltinPose | (string & {});

export type KeyBubbleMode = 'all' | 'shortcuts_only' | 'off';

export type ShiftPolicy =
  | { kind: 'off' }
  | { kind: 'active_minutes'; minutes: number }
  | { kind: 'keystrokes'; count: number };

export interface ModifierFlags {
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

export interface MousePosition {
  /** Normalized horizontal screen coordinate in [0, 1]. */
  x: number;
  /** Normalized vertical screen coordinate in [0, 1]. */
  y: number;
}

export type InputEvent =
  | {
      type: 'key_down';
      code: string;
      key: string;
      modifiers: ModifierFlags;
      isSecureInput: boolean;
      timestamp: number;
    }
  | {
      type: 'key_up';
      code: string;
      timestamp: number;
    }
  | {
      type: 'mouse_move';
      position: MousePosition;
      timestamp: number;
    }
  | {
      type: 'mouse_down';
      button: 'left' | 'right' | 'other';
      position: MousePosition;
      timestamp: number;
    }
  | {
      type: 'mouse_up';
      button: 'left' | 'right' | 'other';
      timestamp: number;
    }
  | {
      type: 'poke';
      timestamp: number;
    };

export interface CatPackLayers {
  base: string;
  head?: string;
  pupils?: string;
  faceIdle: string;
  faceBlink: string;
  faceSleeping: string;
  facePoke: string;
  pawLeftUp: string;
  pawLeftDown: string;
  pawRightUp: string;
  pawRightDown: string;
  mousePad?: string;
  mouseBody?: string;
  mouseBodyClick?: string;
  mousePaw: string;
  mousePawClick: string;
}

export interface HeadTrackSpec {
  pivotX: number;
  pivotY: number;
  shiftX: number;
  shiftY: number;
  maxTiltDeg: number;
  eyeRangeX: number;
  eyeRangeY: number;
}

export interface MouseArmAnchor {
  shoulderX: number;
  shoulderY: number;
  furColor: string;
  outlineColor: string;
  armWidth: number;
  wristOffsetX: number;
  wristOffsetY: number;
}

export interface MouseTrackSpec {
  originX: number;
  originY: number;
  rangeX: number;
  rangeY: number;
  maxTiltDeg: number;
  armAnchor?: MouseArmAnchor;
}

export interface KeyOverrideSpec {
  pose: Pose;
  layer?: string;
  durationMs?: number;
}

export interface CatPackManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  description?: string;
  canvas: {
    width: number;
    height: number;
  };
  layers: CatPackLayers;
  headTrack?: HeadTrackSpec;
  mouseTrack: MouseTrackSpec;
  keyBubbleAnchor: {
    x: number;
    y: number;
  };
  keyOverrides?: Record<string, KeyOverrideSpec>;
}

export interface Cat {
  id: string;
  name: string;
  baseUrl: string;
  manifest: CatPackManifest;
}

export interface CatPackLoadWarning {
  packPath: string;
  reason: string;
}
