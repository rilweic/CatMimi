export type ActivityState = 'working' | 'idle' | 'sleeping';

export type IdleAction = 'none' | 'yarn_ball' | 'stretch' | 'groom' | 'nap_nod';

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
  | 'poke'
  | 'petting';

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

export interface KeyTargetPosition {
  /** Normalized horizontal coordinate on the keyboard in viewer space [0 = viewer left, 1 = viewer right]. */
  col: number;
  /** Normalized depth coordinate on the keyboard [0 = closest to cat (Space row), 1 = closest to viewer (Number row)]. */
  row: number;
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
      /** True when the key was released while secure input was (still) active. */
      isSecureInput?: boolean;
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
    }
  | {
      type: 'pet';
      /** Stroke intensity in [0, 1]. */
      intensity: number;
      position: MousePosition;
      timestamp: number;
    };

export interface CatPackLayers {
  base: string;
  keyboard?: string;
  head?: string;
  pupils?: string;
  faceOverlay?: string;
  faceImpatientOverlay?: string;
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
  walk1?: string;
  walk2?: string;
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
  tipColor?: string;
  outlineColor: string;
  armWidth: number;
  wristOffsetX: number;
  wristOffsetY: number;
}

export interface MouseTrackSpec {
  side?: 'left' | 'right';
  originX: number;
  originY: number;
  rangeX: number;
  rangeY: number;
  maxTiltDeg: number;
  /** Explicit logical draw size for mouseBody / mousePaw layers (avoids pixel-dimension guessing). */
  layerWidth?: number;
  layerHeight?: number;
  armAnchor?: MouseArmAnchor;
}

export interface KeyOverrideSpec {
  pose: Pose;
  layer?: string;
  durationMs?: number;
}

export interface BodyLeanSpec {
  hipY: number;
  mouseLeanSkew: number;
  typingLeanSkew: number;
}

export interface KeyboardAreaSpec {
  /** Whether the keyboard faces the cat (mirrored L/R from viewer's perspective). */
  facing: 'cat' | 'viewer';
  topLeftX: number;
  topRightX: number;
  topY: number;
  bottomLeftX: number;
  bottomRightX: number;
  bottomY: number;
  viewerLeftShoulderX: number;
  viewerLeftShoulderY: number;
  viewerRightShoulderX: number;
  viewerRightShoulderY: number;
  highlightColor: string;
}

export interface TailAnchorSpec {
  baseX: number;
  baseY: number;
  restTipX: number;
  restTipY: number;
  strikeTipX: number;
  strikeTipY: number;
  furColor: string;
  outlineColor: string;
  width: number;
  hasTabbyStripes?: boolean;
  stripeColor?: string;
}

/** Elliptical hit zone in normalized canvas space (0..1 of canvas width / height). */
export interface PetEllipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** Where Petting strokes and Poke taps land on the cat art. */
export interface PetAreaSpec {
  head: PetEllipse;
  body: PetEllipse;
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
  bodyLean?: BodyLeanSpec;
  headTrack?: HeadTrackSpec;
  petArea?: PetAreaSpec;
  keyboardArea?: KeyboardAreaSpec;
  tailAnchor?: TailAnchorSpec;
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
