import { describe, expect, it } from 'vitest';
import { ActivityMachine } from '../activityMachine';
import { KeyBubbleEngine } from '../keyBubbleEngine';
import {
  formatKeyLabel,
  isShortcutOrFunctionKey,
  resolveHandZone,
} from '../keyLayout';
import { ShiftManager } from '../shiftManager';
import { validateCatPackManifest } from '../../packs/packLoader';
import type { Cat, CatPackManifest, ModifierFlags } from '../types';

const NO_MODS: ModifierFlags = {
  meta: false,
  ctrl: false,
  alt: false,
  shift: false,
};

function makeFakeCat(id: string, name: string): Cat {
  const manifest: CatPackManifest = {
    schemaVersion: 1,
    id,
    name,
    canvas: { width: 320, height: 240 },
    layers: {
      base: 'base.svg',
      faceIdle: 'face-idle.svg',
      faceBlink: 'face-blink.svg',
      faceSleeping: 'face-sleeping.svg',
      facePoke: 'face-poke.svg',
      pawLeftUp: 'paw-left-up.svg',
      pawLeftDown: 'paw-left-down.svg',
      pawRightUp: 'paw-right-up.svg',
      pawRightDown: 'paw-right-down.svg',
      mousePaw: 'mouse-paw.svg',
      mousePawClick: 'mouse-paw-click.svg',
    },
    mouseTrack: {
      originX: 240,
      originY: 170,
      rangeX: 18,
      rangeY: 10,
      maxTiltDeg: 8,
    },
    keyBubbleAnchor: { x: 160, y: 26 },
  };
  return { id, name, baseUrl: `/packs/${id}`, manifest };
}

describe('keyLayout', () => {
  it('maps left, right, and both hand zones accurately', () => {
    expect(resolveHandZone('KeyA', NO_MODS)).toBe('left');
    expect(resolveHandZone('KeyL', NO_MODS)).toBe('right');
    expect(resolveHandZone('Space', NO_MODS)).toBe('both');
    expect(
      resolveHandZone('KeyC', { ...NO_MODS, meta: true }),
    ).toBe('both');
  });

  it('formats labels cleanly for mac and win', () => {
    expect(
      formatKeyLabel('KeyC', 'c', { ...NO_MODS, meta: true }, 'mac'),
    ).toBe('⌘C');
    expect(
      formatKeyLabel('KeyC', 'c', { ...NO_MODS, ctrl: true }, 'win'),
    ).toBe('Ctrl+C');
    expect(formatKeyLabel('Enter', 'Enter', NO_MODS, 'mac')).toBe('⏎');
    expect(isShortcutOrFunctionKey('KeyA', NO_MODS)).toBe(false);
    expect(isShortcutOrFunctionKey('Enter', NO_MODS)).toBe(true);
    expect(
      isShortcutOrFunctionKey('KeyV', { ...NO_MODS, meta: true }),
    ).toBe(true);
  });
});

describe('ActivityMachine', () => {
  it('transitions Working -> Idle -> Sleeping and wakes on Poke', () => {
    const machine = new ActivityMachine(0, {
      idleTimeoutMs: 2000,
      sleepTimeoutMs: 10_000,
      minPawHoldMs: 100,
      pokeDurationMs: 800,
    });

    machine.handleInput({
      type: 'key_down',
      code: 'KeyA',
      key: 'a',
      modifiers: NO_MODS,
      isSecureInput: false,
      timestamp: 100,
    });
    expect(machine.tick(120).activityState).toBe('working');
    expect(machine.tick(120).pose).toBe('left_paw');

    machine.handleInput({ type: 'key_up', code: 'KeyA', timestamp: 150 });
    expect(machine.tick(2200).activityState).toBe('idle');
    expect(machine.tick(10_200).activityState).toBe('sleeping');
    expect(machine.tick(10_200).pose).toBe('sleeping');

    // Poke wakes Sleeping cat into Idle with temporary Poke pose
    machine.handleInput({ type: 'poke', timestamp: 11_000 });
    const poked = machine.tick(11_100);
    expect(poked.activityState).toBe('idle');
    expect(poked.pose).toBe('poke');
    expect(poked.isPoked).toBe(true);

    const afterPoke = machine.tick(11_900);
    expect(afterPoke.activityState).toBe('idle');
    expect(afterPoke.isPoked).toBe(false);
  });

  it('tracks mouse movement and returns to keyboard on key press', () => {
    const machine = new ActivityMachine(0);
    machine.handleInput({
      type: 'mouse_move',
      position: { x: 0.8, y: 0.2 },
      timestamp: 100,
    });
    const moving = machine.tick(120);
    expect(moving.pose).toBe('mouse_track');
    expect(moving.mousePosition).toEqual({ x: 0.8, y: 0.2 });
    expect(moving.gazeTarget).toEqual({ x: 0.8, y: 0.2 });

    machine.handleInput({
      type: 'mouse_down',
      button: 'left',
      position: { x: 0.8, y: 0.2 },
      timestamp: 140,
    });
    expect(machine.tick(150).pose).toBe('mouse_click');

    machine.handleInput({
      type: 'key_down',
      code: 'KeyJ',
      key: 'j',
      modifiers: NO_MODS,
      isSecureInput: false,
      timestamp: 200,
    });
    const typing = machine.tick(210);
    expect(typing.pose).toBe('right_paw');
    expect(typing.gazeTarget.x).toBeGreaterThan(0.5);
    expect(typing.gazeTarget.y).toBeGreaterThan(0.7);
  });
});

describe('ShiftManager', () => {
  const roster = [
    makeFakeCat('orange', '橘座'),
    makeFakeCat('calico', '团子'),
    makeFakeCat('tuxedo', '奥利奥'),
  ];

  it('pauses active-minute Shift accumulation while Sleeping and hands off on pause', () => {
    const mgr = new ShiftManager(
      roster,
      { kind: 'active_minutes', minutes: 1 },
      0,
      { handoffPauseMs: 2000 },
    );

    // 30s working
    expect(mgr.tick(30_000, 'working', 29_500)).toBeNull();
    // 5 minutes sleeping -> should NOT advance Shift timer
    expect(mgr.tick(330_000, 'sleeping', 29_500)).toBeNull();
    expect(mgr.getSnapshot().activeElapsedMs).toBe(30_000);
    expect(mgr.getActiveCat().id).toBe('orange');

    // Another 35s of active typing -> reaches 65s (>= 60s), pendingHandoff = true,
    // but user just typed 100ms ago, so do NOT interrupt mid-typing!
    expect(mgr.tick(365_000, 'working', 364_900)).toBeNull();
    expect(mgr.getSnapshot().pendingHandoff).toBe(true);
    expect(mgr.getActiveCat().id).toBe('orange');

    // User pauses for 2s -> smooth Shift Handoff executes!
    const nextCat = mgr.tick(367_000, 'idle', 364_900);
    expect(nextCat?.id).toBe('calico');
    expect(mgr.getActiveCat().id).toBe('calico');
    expect(mgr.getSnapshot().pendingHandoff).toBe(false);
  });

  it('supports keystroke-based Shift policy and manual selection resets progress', () => {
    const mgr = new ShiftManager(
      roster,
      { kind: 'keystrokes', count: 3 },
      0,
      { handoffPauseMs: 2000 },
    );

    mgr.recordKeystroke();
    mgr.recordKeystroke();
    expect(mgr.getSnapshot().pendingHandoff).toBe(false);
    mgr.recordKeystroke();
    expect(mgr.getSnapshot().pendingHandoff).toBe(true);

    // Manual switch resets progress and cancels pending handoff
    expect(mgr.selectCat('tuxedo')).toBe(true);
    expect(mgr.getActiveCat().id).toBe('tuxedo');
    expect(mgr.getSnapshot().keystrokes).toBe(0);
    expect(mgr.getSnapshot().pendingHandoff).toBe(false);
  });
});

describe('KeyBubbleEngine', () => {
  it('enforces Secure Input Suppression and KeyBubbleMode', () => {
    const engine = new KeyBubbleEngine('all', { lifetimeMs: 900, maxVisible: 3 });

    // Secure input must suppress bubble completely
    expect(
      engine.pushKey({
        code: 'KeyP',
        key: 'p',
        modifiers: NO_MODS,
        isSecureInput: true,
        timestamp: 100,
      }),
    ).toBeNull();

    // Normal key works in 'all' mode
    const b1 = engine.pushKey({
      code: 'KeyA',
      key: 'a',
      modifiers: NO_MODS,
      isSecureInput: false,
      timestamp: 200,
    });
    expect(b1?.label).toBe('A');

    // shortcuts_only suppresses plain letters, allows Cmd+C
    engine.setMode('shortcuts_only');
    expect(
      engine.pushKey({
        code: 'KeyB',
        key: 'b',
        modifiers: NO_MODS,
        isSecureInput: false,
        timestamp: 300,
      }),
    ).toBeNull();
    const b2 = engine.pushKey({
      code: 'KeyC',
      key: 'c',
      modifiers: { ...NO_MODS, meta: true },
      isSecureInput: false,
      timestamp: 350,
    });
    expect(b2?.label).toBe('⌘C');

    // Privacy mute clears existing bubbles and blocks new ones
    engine.setPrivacyMuted(true);
    expect(engine.getActiveBubbles()).toHaveLength(0);
    expect(
      engine.pushKey({
        code: 'Enter',
        key: 'Enter',
        modifiers: NO_MODS,
        isSecureInput: false,
        timestamp: 400,
      }),
    ).toBeNull();
  });
});

describe('validateCatPackManifest', () => {
  it('accepts valid manifest and rejects missing required layers', () => {
    const valid = makeFakeCat('orange', '橘座').manifest;
    expect(validateCatPackManifest(valid).ok).toBe(true);

    const broken = {
      ...valid,
      layers: { ...valid.layers, pawLeftDown: '' },
    };
    const res = validateCatPackManifest(broken);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toContain('pawLeftDown');
    }
  });
});
