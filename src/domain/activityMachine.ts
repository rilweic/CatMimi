import { resolveHandZone } from './keyLayout';
import type {
  ActivityState,
  HandZone,
  InputEvent,
  KeyOverrideSpec,
  MousePosition,
  Pose,
} from './types';

export interface ActivityConfig {
  idleTimeoutMs: number;
  sleepTimeoutMs: number;
  minPawHoldMs: number;
  pokeDurationMs: number;
  blinkIntervalMs: number;
  blinkDurationMs: number;
}

export const DEFAULT_ACTIVITY_CONFIG: ActivityConfig = {
  idleTimeoutMs: 2200,
  sleepTimeoutMs: 180_000,
  minPawHoldMs: 95,
  pokeDurationMs: 800,
  blinkIntervalMs: 4200,
  blinkDurationMs: 150,
};

export interface ActivitySnapshot {
  activityState: ActivityState;
  pose: Pose;
  leftPawDown: boolean;
  rightPawDown: boolean;
  mouseActive: boolean;
  mousePressed: boolean;
  mousePosition: MousePosition;
  gazeTarget: MousePosition;
  isPoked: boolean;
  isBlinking: boolean;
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
  private mouseActive = false;
  private mousePressed = false;
  private mousePosition: MousePosition = { x: 0.5, y: 0.5 };
  private gazeTarget: MousePosition = { x: 0.5, y: 0.5 };
  private pokeUntil = 0;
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
  }

  handleInput(
    event: InputEvent,
    keyOverrides?: Record<string, KeyOverrideSpec>,
  ): void {
    const now = event.timestamp;

    switch (event.type) {
      case 'key_down': {
        this.lastInputAt = now;
        this.activityState = 'working';
        this.mouseActive = false;
        this.mousePressed = false;

        const zone = resolveHandZone(event.code, event.modifiers);
        this.heldKeys.set(event.code, zone);

        // Glance gently toward the active keyboard side while typing
        this.gazeTarget =
          zone === 'left'
            ? { x: 0.34, y: 0.78 }
            : zone === 'right'
              ? { x: 0.66, y: 0.78 }
              : { x: 0.5, y: 0.82 };

        if (zone === 'left' || zone === 'both') {
          this.leftPawHoldUntil = Math.max(
            this.leftPawHoldUntil,
            now + this.config.minPawHoldMs,
          );
        }
        if (zone === 'right' || zone === 'both') {
          this.rightPawHoldUntil = Math.max(
            this.rightPawHoldUntil,
            now + this.config.minPawHoldMs,
          );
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
        break;
      }

      case 'mouse_move': {
        this.lastInputAt = now;
        this.activityState = 'working';
        this.mouseActive = true;
        const pos = clampMousePosition(event.position);
        this.mousePosition = pos;
        this.gazeTarget = pos;
        break;
      }

      case 'mouse_down': {
        this.lastInputAt = now;
        this.activityState = 'working';
        this.mouseActive = true;
        this.mousePressed = true;
        const pos = clampMousePosition(event.position);
        this.mousePosition = pos;
        this.gazeTarget = pos;
        break;
      }

      case 'mouse_up': {
        this.mousePressed = false;
        break;
      }

      case 'poke': {
        this.pokeUntil = now + this.config.pokeDurationMs;
        this.gazeTarget = { x: 0.5, y: 0.42 };
        if (this.activityState === 'sleeping') {
          this.activityState = 'idle';
          this.lastInputAt = now;
        }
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
    this.mousePressed = false;
    this.pokeUntil = 0;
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
    const hasActiveHold =
      this.heldKeys.size > 0 ||
      this.mousePressed ||
      now < this.leftPawHoldUntil ||
      now < this.rightPawHoldUntil;

    if (this.activityState === 'working' && !hasActiveHold) {
      if (elapsedSinceInput >= this.config.idleTimeoutMs) {
        this.activityState = 'idle';
        this.mouseActive = false;
        this.gazeTarget = { x: 0.5, y: 0.5 };
      }
    }

    if (
      this.activityState === 'idle' &&
      now >= this.pokeUntil &&
      elapsedSinceInput >= this.config.sleepTimeoutMs
    ) {
      this.activityState = 'sleeping';
      this.mouseActive = false;
      this.gazeTarget = { x: 0.5, y: 0.72 };
    }

    // Periodic natural blink in Idle state
    if (this.activityState === 'idle' && now >= this.pokeUntil) {
      if (now >= this.nextBlinkAt) {
        this.blinkUntil = now + this.config.blinkDurationMs;
        this.nextBlinkAt = now + this.config.blinkIntervalMs;
      }
    } else {
      this.blinkUntil = 0;
    }

    const isPoked = now < this.pokeUntil;
    const isBlinking = now < this.blinkUntil;

    const { leftPawDown, rightPawDown } = this.computePaws(now);
    const pose = this.resolvePose({
      isPoked,
      isBlinking,
      leftPawDown,
      rightPawDown,
    });

    return {
      activityState: this.activityState,
      pose,
      leftPawDown,
      rightPawDown,
      mouseActive: this.mouseActive && this.activityState === 'working',
      mousePressed: this.mousePressed,
      mousePosition: this.mousePosition,
      gazeTarget: this.gazeTarget,
      isPoked,
      isBlinking,
      activeOverrideLayer: this.activeOverride?.layer ?? null,
      lastInputAt: this.lastInputAt,
    };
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
    isBlinking: boolean;
    leftPawDown: boolean;
    rightPawDown: boolean;
  }): Pose {
    if (flags.isPoked) return 'poke';
    if (this.activityState === 'sleeping') return 'sleeping';
    if (this.activeOverride) return this.activeOverride.pose;

    if (flags.leftPawDown && flags.rightPawDown) return 'both_paws';
    if (flags.leftPawDown) return 'left_paw';
    if (flags.rightPawDown) return 'right_paw';

    if (this.mouseActive && this.activityState === 'working') {
      return this.mousePressed ? 'mouse_click' : 'mouse_track';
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
