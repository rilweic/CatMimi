import { resolveHandZone, resolveKeyTarget } from './keyLayout';
import type {
  ActivityState,
  HandZone,
  IdleAction,
  InputEvent,
  KeyOverrideSpec,
  KeyTargetPosition,
  MousePosition,
  Pose,
} from './types';

export interface ActivityConfig {
  idleTimeoutMs: number;
  sleepTimeoutMs: number;
  minPawHoldMs: number;
  pokeDurationMs: number;
  petHoldMs: number;
  blinkIntervalMs: number;
  blinkDurationMs: number;
  idleActionIntervalMs: number;
  idleActionDurationMs: number;
  impatientWindowMs: number;
  impatientThreshold: number;
  impatientHoldMs: number;
}

export const DEFAULT_ACTIVITY_CONFIG: ActivityConfig = {
  idleTimeoutMs: 2200,
  sleepTimeoutMs: 180_000,
  minPawHoldMs: 95,
  pokeDurationMs: 1100,
  petHoldMs: 700,
  blinkIntervalMs: 4200,
  blinkDurationMs: 150,
  idleActionIntervalMs: 5500,
  idleActionDurationMs: 4200,
  impatientWindowMs: 2200,
  impatientThreshold: 9,
  impatientHoldMs: 1800,
};

const IDLE_ACTION_ROTATION: IdleAction[] = [
  'yarn_ball',
  'stretch',
  'groom',
  'nap_nod',
];

export interface ActivitySnapshot {
  activityState: ActivityState;
  pose: Pose;
  leftPawDown: boolean;
  rightPawDown: boolean;
  /** True while any key or mouse button is physically held down (prevents Shift Handoff mid-hold). */
  isInputHeld: boolean;
  /** Target key position on the keyboard for the cat's anatomical left paw (viewer's right on cat-facing kb). */
  leftPawTarget: KeyTargetPosition | null;
  /** Target key position on the keyboard for the cat's anatomical right paw (viewer's left on cat-facing kb). */
  rightPawTarget: KeyTargetPosition | null;
  mouseActive: boolean;
  mousePressed: boolean;
  mousePosition: MousePosition;
  gazeTarget: MousePosition;
  isPoked: boolean;
  isPetting: boolean;
  petIntensity: number;
  isImpatient: boolean;
  tailStrike: boolean;
  isBlinking: boolean;
  idleAction: IdleAction;
  idleActionProgress: number;
  activeOverrideLayer: string | null;
  lastInputAt: number;
}

export class ActivityMachine {
  private readonly config: ActivityConfig;
  private activityState: ActivityState = 'idle';
  private lastInputAt: number;
  private heldKeys = new Map<string, HandZone>();
  private leftPawHoldUntil = 0;
  private rightPawHoldUntil = 0;
  private leftPawTarget: KeyTargetPosition | null = null;
  private rightPawTarget: KeyTargetPosition | null = null;
  private mouseActive = false;
  private heldMouseButtons = new Set<'left' | 'right' | 'other'>();
  private mousePosition: MousePosition = { x: 0.5, y: 0.5 };
  private gazeTarget: MousePosition = { x: 0.5, y: 0.5 };
  private pokeUntil = 0;
  private pettingUntil = 0;
  private petIntensity = 0;
  private recentKeyTimes: number[] = [];
  private impatientUntil = 0;
  private tailStrikeUntil = 0;
  private impatientKeyCount = 0;
  private idleAction: IdleAction = 'none';
  private idleActionStartedAt = 0;
  private idleActionUntil = 0;
  private nextIdleActionAt: number;
  private idleActionCursor = 0;
  private nextBlinkAt: number;
  private blinkUntil = 0;
  private activeOverride: {
    pose: Pose;
    layer: string | null;
    until: number;
  } | null = null;

  constructor(now: number, config: Partial<ActivityConfig> = {}) {
    this.config = { ...DEFAULT_ACTIVITY_CONFIG, ...config };
    this.lastInputAt = now;
    this.nextBlinkAt = now + this.config.blinkIntervalMs;
    this.nextIdleActionAt = now + this.config.idleActionIntervalMs;
  }

  handleInput(
    event: InputEvent,
    keyOverrides?: Record<string, KeyOverrideSpec>,
  ): void {
    const now = event.timestamp;

    switch (event.type) {
      case 'key_down': {
        this.clearIdleAction(now);
        this.lastInputAt = now;
        this.activityState = 'working';
        // Hide mouse-grabbing pose while typing, but preserve physical mousePressed state
        this.mouseActive = false;

        const zone = resolveHandZone(event.code, event.modifiers);
        const keyPos = resolveKeyTarget(event.code);
        this.heldKeys.set(event.code, zone);

        // Track rapid typing cadence -> trigger impatient expression & tail-assisted typing!
        const cutoff = now - this.config.impatientWindowMs;
        this.recentKeyTimes = this.recentKeyTimes.filter((t) => t >= cutoff);
        this.recentKeyTimes.push(now);
        if (this.recentKeyTimes.length >= this.config.impatientThreshold) {
          this.impatientUntil = now + this.config.impatientHoldMs;
          this.impatientKeyCount += 1;
          // Tail joins in to mash the keyboard every 2nd fast keystroke
          if (this.impatientKeyCount % 2 === 1) {
            this.tailStrikeUntil = Math.max(
              this.tailStrikeUntil,
              now + Math.max(115, this.config.minPawHoldMs),
            );
          }
        }

        // Eyes glance directly toward the pressed key on the keyboard!
        this.gazeTarget = {
          x: 0.2 + keyPos.col * 0.6,
          y: 0.72 + keyPos.row * 0.22,
        };

        if (zone === 'left' || zone === 'both') {
          this.leftPawHoldUntil = Math.max(
            this.leftPawHoldUntil,
            now + this.config.minPawHoldMs,
          );
          this.leftPawTarget =
            zone === 'both'
              ? { col: Math.max(0.56, keyPos.col), row: keyPos.row }
              : keyPos;
        }
        if (zone === 'right' || zone === 'both') {
          this.rightPawHoldUntil = Math.max(
            this.rightPawHoldUntil,
            now + this.config.minPawHoldMs,
          );
          this.rightPawTarget =
            zone === 'both'
              ? { col: Math.min(0.44, keyPos.col), row: keyPos.row }
              : keyPos;
        }

        const override = keyOverrides?.[event.code];
        if (override) {
          this.activeOverride = {
            pose: override.pose,
            layer: override.layer ?? null,
            until: now + (override.durationMs ?? 180),
          };
        }
        break;
      }

      case 'key_up': {
        this.heldKeys.delete(event.code);
        this.lastInputAt = now;
        break;
      }

      case 'mouse_move': {
        const pos = clampMousePosition(event.position);
        this.mousePosition = pos;
        // While being petted or showing Poke reaction, keep head/body cozy instead of grabbing mini mouse
        if (now < this.pettingUntil || now < this.pokeUntil) {
          break;
        }
        this.clearIdleAction(now);
        this.lastInputAt = now;
        this.activityState = 'working';
        this.mouseActive = true;
        this.gazeTarget = pos;
        break;
      }

      case 'mouse_down': {
        this.clearIdleAction(now);
        this.lastInputAt = now;
        this.activityState = 'working';
        this.mouseActive = true;
        this.heldMouseButtons.add(event.button);
        const pos = clampMousePosition(event.position);
        this.mousePosition = pos;
        this.gazeTarget = pos;
        break;
      }

      case 'mouse_up': {
        this.heldMouseButtons.delete(event.button);
        this.lastInputAt = now;
        break;
      }

      case 'poke': {
        this.clearIdleAction(now);
        this.pokeUntil = now + this.config.pokeDurationMs;
        this.pettingUntil = 0;
        this.petIntensity = 0;
        this.mouseActive = false;
        this.gazeTarget = { x: 0.5, y: 0.42 };
        if (this.activityState === 'sleeping') {
          this.activityState = 'idle';
          this.lastInputAt = now;
        }
        break;
      }

      case 'pet': {
        // Let an active Poke reaction finish cleanly without immediately overwriting it
        if (now < this.pokeUntil) {
          break;
        }
        this.clearIdleAction(now);
        this.pettingUntil = now + this.config.petHoldMs;
        this.petIntensity = Math.min(1, Math.max(0.3, event.intensity));
        this.mouseActive = false;
        this.gazeTarget = clampMousePosition(event.position);
        if (this.activityState === 'sleeping') {
          this.activityState = 'idle';
        }
        this.lastInputAt = now;
        break;
      }
    }
  }

  /** Helper for dev preview / tests to jump directly into Sleeping state. */
  forceSleep(now: number): void {
    this.heldKeys.clear();
    this.leftPawHoldUntil = 0;
    this.rightPawHoldUntil = 0;
    this.mouseActive = false;
    this.heldMouseButtons.clear();
    this.pokeUntil = 0;
    this.pettingUntil = 0;
    this.petIntensity = 0;
    this.recentKeyTimes = [];
    this.impatientUntil = 0;
    this.tailStrikeUntil = 0;
    this.idleAction = 'none';
    this.idleActionUntil = 0;
    this.activeOverride = null;
    this.activityState = 'sleeping';
    this.gazeTarget = { x: 0.5, y: 0.72 };
    this.lastInputAt = now - this.config.sleepTimeoutMs - 1;
  }

  tick(now: number): ActivitySnapshot {
    if (this.activeOverride && now >= this.activeOverride.until) {
      this.activeOverride = null;
    }

    const elapsedSinceInput = now - this.lastInputAt;
    const isPetting = now < this.pettingUntil;
    if (!isPetting) {
      this.petIntensity = 0;
    }

    const mousePressed = this.heldMouseButtons.size > 0;
    const hasActiveHold =
      this.heldKeys.size > 0 ||
      mousePressed ||
      now < this.leftPawHoldUntil ||
      now < this.rightPawHoldUntil;

    if (this.activityState === 'working' && !hasActiveHold) {
      if (elapsedSinceInput >= this.config.idleTimeoutMs) {
        this.activityState = 'idle';
        this.mouseActive = false;
        this.gazeTarget = { x: 0.5, y: 0.5 };
        this.nextIdleActionAt = now + this.config.idleActionIntervalMs;
      }
    }

    if (
      this.activityState === 'idle' &&
      now >= this.pokeUntil &&
      !isPetting &&
      elapsedSinceInput >= this.config.sleepTimeoutMs
    ) {
      this.activityState = 'sleeping';
      this.mouseActive = false;
      this.idleAction = 'none';
      this.gazeTarget = { x: 0.5, y: 0.72 };
    }

    // Playful Idle micro-actions (yarn ball, stretch, groom, nap nod) while waiting in Idle
    if (this.activityState === 'idle' && now >= this.pokeUntil && !isPetting) {
      if (this.idleAction !== 'none' && now >= this.idleActionUntil) {
        this.idleAction = 'none';
        this.nextIdleActionAt = now + this.config.idleActionIntervalMs;
        this.gazeTarget = { x: 0.5, y: 0.5 };
      } else if (this.idleAction === 'none' && now >= this.nextIdleActionAt) {
        this.idleAction =
          IDLE_ACTION_ROTATION[
            this.idleActionCursor % IDLE_ACTION_ROTATION.length
          ];
        this.idleActionCursor += 1;
        this.idleActionStartedAt = now;
        this.idleActionUntil = now + this.config.idleActionDurationMs;
      }
    } else {
      this.idleAction = 'none';
    }

    const idleActionProgress =
      this.idleAction !== 'none'
        ? Math.min(
            1,
            Math.max(
              0,
              (now - this.idleActionStartedAt) /
                Math.max(1, this.idleActionUntil - this.idleActionStartedAt),
            ),
          )
        : 0;

    // Follow the rolling yarn ball with eyes & head!
    const effectiveGaze =
      this.idleAction === 'yarn_ball'
        ? {
            x: 0.5 + Math.sin(idleActionProgress * Math.PI * 3.5) * 0.28,
            y: 0.82,
          }
        : this.gazeTarget;

    // Periodic natural blink in Idle state (when not running a custom idle action)
    if (
      this.activityState === 'idle' &&
      now >= this.pokeUntil &&
      !isPetting &&
      this.idleAction === 'none'
    ) {
      if (now >= this.nextBlinkAt) {
        this.blinkUntil = now + this.config.blinkDurationMs;
        this.nextBlinkAt = now + this.config.blinkIntervalMs;
      }
    } else {
      this.blinkUntil = 0;
    }

    const isPoked = now < this.pokeUntil;
    const isBlinking = now < this.blinkUntil;
    const isInputHeld = this.heldKeys.size > 0 || mousePressed;
    const isImpatient = now < this.impatientUntil && !isPoked && !isPetting;
    const tailStrike = isImpatient && now < this.tailStrikeUntil;

    const { leftPawDown, rightPawDown } = this.computePaws(now);
    const pose = this.resolvePose({
      isPoked,
      isPetting,
      isBlinking,
      leftPawDown,
      rightPawDown,
      mousePressed,
    });

    // Honor CatPack keyOverrides pose authoritatively so renderer and state always agree
    const effectiveLeftDown =
      pose === 'left_paw' || pose === 'both_paws'
        ? true
        : pose === 'right_paw'
          ? false
          : leftPawDown;
    const effectiveRightDown =
      pose === 'right_paw' || pose === 'both_paws'
        ? true
        : pose === 'left_paw'
          ? false
          : rightPawDown;

    return {
      activityState: this.activityState,
      pose,
      leftPawDown: effectiveLeftDown,
      rightPawDown: effectiveRightDown,
      isInputHeld,
      leftPawTarget: effectiveLeftDown ? this.leftPawTarget : null,
      rightPawTarget: effectiveRightDown ? this.rightPawTarget : null,
      mouseActive: this.mouseActive && this.activityState === 'working' && !isPetting,
      mousePressed,
      mousePosition: this.mousePosition,
      gazeTarget: effectiveGaze,
      isPoked,
      isPetting,
      petIntensity: this.petIntensity,
      isImpatient,
      tailStrike,
      isBlinking,
      idleAction: this.idleAction,
      idleActionProgress,
      activeOverrideLayer: this.activeOverride?.layer ?? null,
      lastInputAt: this.lastInputAt,
    };
  }

  private clearIdleAction(now: number): void {
    this.idleAction = 'none';
    this.idleActionUntil = 0;
    this.nextIdleActionAt = now + this.config.idleActionIntervalMs;
  }

  private computePaws(now: number): {
    leftPawDown: boolean;
    rightPawDown: boolean;
  } {
    let left = now < this.leftPawHoldUntil;
    let right = now < this.rightPawHoldUntil;

    for (const zone of this.heldKeys.values()) {
      if (zone === 'left' || zone === 'both') left = true;
      if (zone === 'right' || zone === 'both') right = true;
    }
    return { leftPawDown: left, rightPawDown: right };
  }

  private resolvePose(flags: {
    isPoked: boolean;
    isPetting: boolean;
    isBlinking: boolean;
    leftPawDown: boolean;
    rightPawDown: boolean;
    mousePressed: boolean;
  }): Pose {
    if (flags.isPoked) return 'poke';
    if (flags.isPetting) return 'petting';
    if (this.activityState === 'sleeping') return 'sleeping';
    if (this.activeOverride) return this.activeOverride.pose;

    if (flags.leftPawDown && flags.rightPawDown) return 'both_paws';
    if (flags.leftPawDown) return 'left_paw';
    if (flags.rightPawDown) return 'right_paw';

    if (this.mouseActive && this.activityState === 'working') {
      return flags.mousePressed ? 'mouse_click' : 'mouse_track';
    }
    if (flags.isBlinking) return 'idle_blink';
    return 'idle';
  }
}

function clampMousePosition(pos: MousePosition): MousePosition {
  return {
    x: Math.min(1, Math.max(0, pos.x)),
    y: Math.min(1, Math.max(0, pos.y)),
  };
}
