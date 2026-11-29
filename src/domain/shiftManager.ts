import type { ActivityState, Cat, ShiftPolicy } from './types';

export interface ShiftConfig {
  handoffPauseMs: number;
}

export const DEFAULT_SHIFT_CONFIG: ShiftConfig = {
  handoffPauseMs: 2000,
};

export interface ShiftSnapshot {
  activeCat: Cat;
  activeIndex: number;
  rosterSize: number;
  policy: ShiftPolicy;
  activeElapsedMs: number;
  keystrokes: number;
  pendingHandoff: boolean;
}

export class ShiftManager {
  private roster: Cat[];
  private activeIndex = 0;
  private policy: ShiftPolicy;
  private readonly config: ShiftConfig;

  private activeElapsedMs = 0;
  private keystrokes = 0;
  private pendingHandoff = false;
  private lastTickAt: number;

  constructor(
    roster: Cat[],
    policy: ShiftPolicy,
    now: number,
    config: Partial<ShiftConfig> = {},
  ) {
    if (roster.length === 0) {
      throw new Error('Roster must contain at least one Cat.');
    }
    this.roster = [...roster];
    this.policy = policy;
    this.lastTickAt = now;
    this.config = { ...DEFAULT_SHIFT_CONFIG, ...config };
  }

  getActiveCat(): Cat {
    return this.roster[this.activeIndex];
  }

  getRoster(): readonly Cat[] {
    return this.roster;
  }

  setPolicy(policy: ShiftPolicy): void {
    this.policy = policy;
    this.resetShiftProgress();
  }

  /** Manually select a Cat by ID; resets the current Shift counters. */
  selectCat(catId: string): boolean {
    const idx = this.roster.findIndex((cat) => cat.id === catId);
    if (idx === -1) return false;
    this.activeIndex = idx;
    this.resetShiftProgress();
    return true;
  }

  /** Immediately trigger a manual Shift Handoff to the next Cat in Roster. */
  rotateNext(): Cat {
    if (this.roster.length > 1) {
      this.activeIndex = (this.activeIndex + 1) % this.roster.length;
    }
    this.resetShiftProgress();
    return this.getActiveCat();
  }

  /** Replace Roster (e.g., after hot-reloading Cat Packs), preserving Active Cat if still present. */
  replaceRoster(newRoster: Cat[]): void {
    if (newRoster.length === 0) return;
    const currentId = this.getActiveCat().id;
    this.roster = [...newRoster];
    const preservedIdx = this.roster.findIndex((cat) => cat.id === currentId);
    if (preservedIdx !== -1) {
      this.activeIndex = preservedIdx;
    } else {
      this.activeIndex = 0;
      this.resetShiftProgress();
    }
  }

  /** Record a real keyboard press (never called for Poke). */
  recordKeystroke(): void {
    if (this.roster.length <= 1) return;
    if (this.policy.kind !== 'keystrokes') return;

    this.keystrokes += 1;
    if (this.keystrokes >= this.policy.count) {
      this.pendingHandoff = true;
    }
  }

  /**
   * Advance Shift timer and execute Shift Handoff when a brief input pause occurs.
   * Never interrupts active key/mouse holds (isInputHeld = true).
   * Returns the newly active Cat if a Shift Handoff happened on this tick, else null.
   */
  tick(
    now: number,
    activityState: ActivityState,
    lastInputAt: number,
    isInputHeld = false,
  ): Cat | null {
    const dt = Math.max(0, now - this.lastTickAt);
    this.lastTickAt = now;

    if (this.roster.length <= 1 || this.policy.kind === 'off') {
      this.pendingHandoff = false;
      return null;
    }

    // Pause Shift time accumulation while Sleeping
    if (
      this.policy.kind === 'active_minutes' &&
      activityState !== 'sleeping'
    ) {
      this.activeElapsedMs += dt;
      if (this.activeElapsedMs >= this.policy.minutes * 60_000) {
        this.pendingHandoff = true;
      }
    }

    // Execute Shift Handoff only during a natural input pause (never mid-typing or while holding a key!)
    if (
      this.pendingHandoff &&
      !isInputHeld &&
      activityState !== 'sleeping' &&
      now - lastInputAt >= this.config.handoffPauseMs
    ) {
      return this.rotateNext();
    }

    return null;
  }

  getSnapshot(): ShiftSnapshot {
    return {
      activeCat: this.getActiveCat(),
      activeIndex: this.activeIndex,
      rosterSize: this.roster.length,
      policy: this.policy,
      activeElapsedMs: this.activeElapsedMs,
      keystrokes: this.keystrokes,
      pendingHandoff: this.pendingHandoff,
    };
  }

  private resetShiftProgress(): void {
    this.activeElapsedMs = 0;
    this.keystrokes = 0;
    this.pendingHandoff = false;
  }
}
