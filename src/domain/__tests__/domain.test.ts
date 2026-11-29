import { describe, expect, it } from 'vitest';
import { ActivityMachine } from '../activityMachine';
import { KeyBubbleEngine } from '../keyBubbleEngine';
import {
  formatKeyLabel,
  isShortcutOrFunctionKey,
  resolveHandZone,
  resolveKeyTarget,
} from '../keyLayout';
import { ShiftManager } from '../shiftManager';
import { validateCatPackManifest } from '../../packs/packLoader';
import { isPointInEllipse, isPointOnCat, resolvePetArea } from '../petZone';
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

  it('maps physical keys to directional coordinates on the cat-facing keyboard', () => {
    const keyQ = resolveKeyTarget('KeyQ');
    const keyP = resolveKeyTarget('KeyP');
    const space = resolveKeyTarget('Space');
    const digit1 = resolveKeyTarget('Digit1');

    // Cat faces viewer: Q (cat's left hand) is viewer-right; P (cat's right hand) is viewer-left
    expect(keyQ.col).toBeGreaterThan(0.75);
    expect(keyP.col).toBeLessThan(0.35);
    // Spacebar sits on top row closest to cat; Digit1 sits on bottom row closest to viewer
    expect(space.row).toBeLessThan(0.2);
    expect(digit1.row).toBeGreaterThan(0.85);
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

  it('triggers impatient mood and tail-typing on rapid keystrokes and calms down later', () => {
    const machine = new ActivityMachine(0, {
      impatientWindowMs: 2000,
      impatientThreshold: 4,
      impatientHoldMs: 1200,
    });

    for (let i = 0; i < 4; i++) {
      machine.handleInput({
        type: 'key_down',
        code: i % 2 === 0 ? 'KeyA' : 'KeyL',
        key: 'a',
        modifiers: NO_MODS,
        isSecureInput: false,
        timestamp: 100 + i * 80,
      });
    }

    const furious = machine.tick(360);
    expect(furious.isImpatient).toBe(true);
    expect(furious.tailStrike).toBe(true);

    const calmed = machine.tick(2000);
    expect(calmed.isImpatient).toBe(false);
    expect(calmed.tailStrike).toBe(false);
  });

  it('cycles playful idle micro-actions (yarn ball, stretch, etc.) and cancels on input', () => {
    const machine = new ActivityMachine(0, {
      idleActionIntervalMs: 3000,
      idleActionDurationMs: 2000,
    });

    expect(machine.tick(1000).idleAction).toBe('none');
    expect(machine.tick(3200).idleAction).toBe('yarn_ball');
    const yarn = machine.tick(3500);
    expect(yarn.idleAction).toBe('yarn_ball');
    expect(yarn.idleActionProgress).toBeGreaterThan(0);

    // Real key input immediately cancels idle micro-action
    machine.handleInput({
      type: 'key_down',
      code: 'KeyA',
      key: 'a',
      modifiers: NO_MODS,
      isSecureInput: false,
      timestamp: 3400,
    });
    expect(machine.tick(3420).idleAction).toBe('none');
  });

  it('activates Petting pose on stroking, wakes Sleeping cat, and relaxes after stopping', () => {
    const machine = new ActivityMachine(0, { petHoldMs: 600 });
    machine.forceSleep(1000);
    expect(machine.tick(1000).activityState).toBe('sleeping');

    machine.handleInput({
      type: 'pet',
      intensity: 0.8,
      position: { x: 0.5, y: 0.35 },
      timestamp: 1200,
    });
    const petting = machine.tick(1400);
    expect(petting.activityState).toBe('idle');
    expect(petting.pose).toBe('petting');
    expect(petting.isPetting).toBe(true);
    expect(petting.petIntensity).toBeCloseTo(0.8);

    const relaxed = machine.tick(1900);
    expect(relaxed.isPetting).toBe(false);
    expect(relaxed.pose).toBe('idle');
  });

  it('honors CatPack keyOverrides pose authoritatively on paw flags', () => {
    const machine = new ActivityMachine(0);
    machine.handleInput(
      {
        type: 'key_down',
        code: 'Enter',
        key: 'Enter',
        modifiers: NO_MODS,
        isSecureInput: false,
        timestamp: 100,
      },
      { Enter: { pose: 'both_paws', durationMs: 220 } },
    );
    const snap = machine.tick(150);
    expect(snap.pose).toBe('both_paws');
    expect(snap.leftPawDown).toBe(true);
    expect(snap.rightPawDown).toBe(true);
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
      code: 'KeyA',
      key: 'a',
      modifiers: NO_MODS,
      isSecureInput: false,
      timestamp: 200,
    });
    const typing = machine.tick(210);
    expect(typing.pose).toBe('left_paw');
    expect(typing.leftPawTarget?.col).toBeGreaterThan(0.8);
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

  it('does NOT trigger Shift Handoff while a key is still being held down', () => {
    const mgr = new ShiftManager(
      roster,
      { kind: 'keystrokes', count: 2 },
      0,
      { handoffPauseMs: 2000 },
    );
    mgr.recordKeystroke();
    mgr.recordKeystroke();
    expect(mgr.getSnapshot().pendingHandoff).toBe(true);

    // 2.5s elapsed since key_down, but key is STILL held down -> must NOT hand off!
    expect(mgr.tick(2600, 'working', 100, true)).toBeNull();
    expect(mgr.getActiveCat().id).toBe('orange');

    // Released at 2600 -> still waits 2s after release
    expect(mgr.tick(3500, 'idle', 2600, false)).toBeNull();
    // 2s after release -> now hands off cleanly!
    const next = mgr.tick(4700, 'idle', 2600, false);
    expect(next?.id).toBe('calico');
  });

  it('does NOT trigger Shift Handoff while mouse is held down even after typing finishes', () => {
    const machine = new ActivityMachine(0);
    const mgr = new ShiftManager(
      roster,
      { kind: 'keystrokes', count: 2 },
      0,
      { handoffPauseMs: 2000 },
    );

    // 1. Mouse pressed and held down
    machine.handleInput({
      type: 'mouse_down',
      button: 'left',
      position: { x: 0.4, y: 0.4 },
      timestamp: 100,
    });

    // 2. Type 2 keys and release both keys while mouse stays pressed
    for (const [i, code] of ['KeyA', 'KeyS'].entries()) {
      const tDown = 200 + i * 100;
      machine.handleInput({
        type: 'key_down',
        code,
        key: code.slice(3).toLowerCase(),
        modifiers: NO_MODS,
        isSecureInput: false,
        timestamp: tDown,
      });
      mgr.recordKeystroke();
      machine.handleInput({ type: 'key_up', code, timestamp: tDown + 40 });
    }
    expect(mgr.getSnapshot().pendingHandoff).toBe(true);

    // 3. Wait 2.6s with mouse still held down -> must NOT hand off!
    const snapHeld = machine.tick(3000);
    expect(snapHeld.isInputHeld).toBe(true);
    expect(
      mgr.tick(3000, snapHeld.activityState, snapHeld.lastInputAt, snapHeld.isInputHeld),
    ).toBeNull();
    expect(mgr.getActiveCat().id).toBe('orange');

    // 4. Release mouse -> wait 2s pause -> now hands off cleanly
    machine.handleInput({ type: 'mouse_up', button: 'left', timestamp: 3100 });
    const snapBeforePause = machine.tick(4500);
    expect(snapBeforePause.isInputHeld).toBe(false);
    expect(
      mgr.tick(
        4500,
        snapBeforePause.activityState,
        snapBeforePause.lastInputAt,
        snapBeforePause.isInputHeld,
      ),
    ).toBeNull();

    const snapAfterPause = machine.tick(5200);
    const next = mgr.tick(
      5200,
      snapAfterPause.activityState,
      snapAfterPause.lastInputAt,
      snapAfterPause.isInputHeld,
    );
    expect(next?.id).toBe('calico');
  });

  it('keeps isInputHeld true when one of two held mouse buttons is released', () => {
    const machine = new ActivityMachine(0);
    const mgr = new ShiftManager(
      roster,
      { kind: 'keystrokes', count: 2 },
      0,
      { handoffPauseMs: 2000 },
    );

    // Hold both left & right mouse buttons
    machine.handleInput({
      type: 'mouse_down',
      button: 'left',
      position: { x: 0.5, y: 0.5 },
      timestamp: 100,
    });
    machine.handleInput({
      type: 'mouse_down',
      button: 'right',
      position: { x: 0.5, y: 0.5 },
      timestamp: 120,
    });

    // Release ONLY left button (right stays held), then type 2 keys & release
    machine.handleInput({ type: 'mouse_up', button: 'left', timestamp: 140 });
    for (const [i, code] of ['KeyA', 'KeyS'].entries()) {
      const t = 200 + i * 80;
      machine.handleInput({
        type: 'key_down',
        code,
        key: 'a',
        modifiers: NO_MODS,
        isSecureInput: false,
        timestamp: t,
      });
      mgr.recordKeystroke();
      machine.handleInput({ type: 'key_up', code, timestamp: t + 30 });
    }

    // Wait 2.75s with right button STILL held -> must NOT hand off!
    const snap = machine.tick(3100);
    expect(snap.isInputHeld).toBe(true);
    expect(
      mgr.tick(3100, snap.activityState, snap.lastInputAt, snap.isInputHeld),
    ).toBeNull();
    expect(mgr.getActiveCat().id).toBe('orange');

    // Release right button -> wait 2s -> hands off cleanly
    machine.handleInput({ type: 'mouse_up', button: 'right', timestamp: 3200 });
    const afterRelease = machine.tick(5300);
    expect(afterRelease.isInputHeld).toBe(false);
    expect(
      mgr.tick(
        5300,
        afterRelease.activityState,
        afterRelease.lastInputAt,
        afterRelease.isInputHeld,
      )?.id,
    ).toBe('calico');
  });
});

describe('KeyBubbleEngine', () => {
  it('enforces Secure Input Suppression (clears lingering bubbles) and KeyBubbleMode', () => {
    const engine = new KeyBubbleEngine('all', { lifetimeMs: 900, maxVisible: 3 });

    // Type normal 'A' first, then enter secure input and type 'P' -> old 'A' bubble MUST be cleared!
    expect(
      engine.pushKey({
        code: 'KeyA',
        key: 'a',
        modifiers: NO_MODS,
        isSecureInput: false,
        timestamp: 50,
      })?.label,
    ).toBe('A');
    expect(engine.getActiveBubbles()).toHaveLength(1);

    // Secure input must suppress new bubble AND immediately clear lingering 'A' bubble
    expect(
      engine.pushKey({
        code: 'KeyP',
        key: 'p',
        modifiers: NO_MODS,
        isSecureInput: true,
        timestamp: 100,
      }),
    ).toBeNull();
    expect(engine.getActiveBubbles()).toHaveLength(0);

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

describe('petZone', () => {
  const manifest = makeFakeCat('siamese', '煤球').manifest;

  it('falls back to starter-pack geometry when petArea is absent', () => {
    const area = resolvePetArea(manifest);
    expect(area.head.cx).toBeCloseTo(0.5286);
    expect(area.body.cy).toBeCloseTo(0.5833);
  });

  it('treats head and torso ellipses as pet-able area', () => {
    expect(isPointOnCat(manifest, { x: 0.5286, y: 0.285 })).toBe(true);
    expect(isPointOnCat(manifest, { x: 0.5286, y: 0.5833 })).toBe(true);
    expect(isPointOnCat(manifest, { x: 0.05, y: 0.95 })).toBe(false);
  });

  it('prefers pack-declared petArea', () => {
    const custom = {
      ...manifest,
      petArea: {
        head: { cx: 0.1, cy: 0.1, rx: 0.2, ry: 0.2 },
        body: { cx: 0.9, cy: 0.9, rx: 0.1, ry: 0.1 },
      },
    };
    expect(isPointOnCat(custom, { x: 0.1, y: 0.1 })).toBe(true);
    expect(isPointOnCat(custom, { x: 0.5, y: 0.3 })).toBe(false);
    expect(isPointInEllipse({ x: 0.9, y: 0.9 }, custom.petArea.body)).toBe(true);
  });

  it('rejects invalid petArea definitions in manifests', () => {
    const valid = makeFakeCat('orange', '橘座').manifest;
    const badEllipse = validateCatPackManifest({
      ...valid,
      petArea: {
        head: { cx: 0.5, cy: 0.3, rx: 0, ry: 0.1 },
        body: { cx: 0.5, cy: 0.6, rx: 0.1, ry: 0.1 },
      },
    });
    expect(badEllipse.ok).toBe(false);
    if (!badEllipse.ok) expect(badEllipse.reason).toContain('petArea.head');

    const missingZone = validateCatPackManifest({
      ...valid,
      petArea: { head: { cx: 0.5, cy: 0.3, rx: 0.1, ry: 0.1 } },
    });
    expect(missingZone.ok).toBe(false);
    if (!missingZone.ok) expect(missingZone.reason).toContain('petArea.body');
  });
});
