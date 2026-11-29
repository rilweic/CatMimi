import type { InputAdapter } from './adapters/inputAdapter';
import type { TauriInputAdapter } from './adapters/tauriInputAdapter';
import { resolveKeyTarget } from './domain/keyLayout';
import { DEFAULT_SCALE, SCALE_MAX, SCALE_MIN } from './domain/limits';
import { isPointOnCat } from './domain/petZone';
import { PurrSynthesizer } from './audio/purrSynth';
import { ActivityMachine } from './domain/activityMachine';
import { KeyBubbleEngine } from './domain/keyBubbleEngine';
import { ShiftManager } from './domain/shiftManager';
import type {
  CatPackLoadWarning,
  InputEvent,
  KeyBubbleMode,
  ShiftPolicy,
} from './domain/types';
import type { LoadedCatAssets } from './packs/packLoader';
import { CatCanvasRenderer } from './renderer/catCanvasRenderer';
import { KeyBubbleOverlay } from './renderer/keyBubbleOverlay';
import { PreviewControls } from './ui/previewControls';

export interface CatPetAppOptions {
  stageEl: HTMLElement;
  canvasEl: HTMLCanvasElement;
  bubbleLayerEl: HTMLElement;
  previewControlsEl: HTMLElement;
  rosterAssets: LoadedCatAssets[];
  warnings: CatPackLoadWarning[];
  adapter: InputAdapter;
  isPreviewMode: boolean;
}

const HANDOFF_ANIM_MS = 2300;
const DRAG_THRESHOLD_PX = 5;

export class CatPetApp {
  private readonly stageEl: HTMLElement;
  private readonly canvasEl: HTMLCanvasElement;
  private readonly adapter: InputAdapter;
  private readonly assetsById = new Map<string, LoadedCatAssets>();
  private readonly activityMachine: ActivityMachine;
  private readonly shiftManager: ShiftManager;
  private readonly keyBubbleEngine: KeyBubbleEngine;
  private readonly renderer: CatCanvasRenderer;
  private readonly bubbleOverlay: KeyBubbleOverlay;
  private readonly purrSynth: PurrSynthesizer;
  private readonly previewControls: PreviewControls | null;

  private previousAssets: LoadedCatAssets | null = null;
  private handoffStartedAt = 0;

  private scale = DEFAULT_SCALE;
  private opacity = 1;
  private clickThrough = false;
  private rafId = 0;

  // Stage drag vs Poke vs Petting (rubbing over head/body) state
  private stageOffsetX = 0;
  private stageOffsetY = 0;
  private pointerDown = false;
  private isDragging = false;
  private dragStartClientX = 0;
  private dragStartClientY = 0;
  private dragStartOffsetX = 0;
  private dragStartOffsetY = 0;
  private lastPetClientX: number | null = null;
  private lastPetClientY: number | null = null;
  private lastPetMoveAt = 0;
  private petRubAccum = 0;
  private petLastDirX = 0;
  private petReversals = 0;
  private lastPokeAt = 0;
  private contextMenuEl: HTMLElement | null = null;
  private permissionBannerEl: HTMLElement | null = null;

  constructor(options: CatPetAppOptions) {
    this.stageEl = options.stageEl;
    this.canvasEl = options.canvasEl;
    this.adapter = options.adapter;

    for (const item of options.rosterAssets) {
      this.assetsById.set(item.cat.id, item);
    }

    const now = performance.now();
    const rosterCats = options.rosterAssets.map((a) => a.cat);
    const defaultPolicy: ShiftPolicy = options.isPreviewMode
      ? { kind: 'keystrokes', count: 15 }
      : { kind: 'active_minutes', minutes: 30 };

    const isWindows = navigator.userAgent.toLowerCase().includes('windows');

    this.activityMachine = new ActivityMachine(now);
    this.shiftManager = new ShiftManager(rosterCats, defaultPolicy, now);
    this.keyBubbleEngine = new KeyBubbleEngine('all', {
      platform: isWindows ? 'win' : 'mac',
    });
    this.renderer = new CatCanvasRenderer(options.canvasEl);
    this.bubbleOverlay = new KeyBubbleOverlay(options.bubbleLayerEl);
    this.purrSynth = new PurrSynthesizer();

    this.previewControls = options.isPreviewMode
      ? new PreviewControls(
          options.previewControlsEl,
          rosterCats,
          options.warnings,
          {
            onSelectCat: (id) => this.selectCatWithTransition(id),
            onShiftPolicyChange: (policy) => this.shiftManager.setPolicy(policy),
            onTriggerHandoff: () => this.rotateNextWithTransition(),
            onKeyBubbleModeChange: (mode) => this.keyBubbleEngine.setMode(mode),
            onPrivacyMuteChange: (muted) =>
              this.keyBubbleEngine.setPrivacyMuted(muted),
            onSimulatedSecureInputChange: (enabled) => {
              this.adapter.setSimulatedSecureInput?.(enabled);
              if (enabled) this.keyBubbleEngine.clear();
            },
            onClickThroughChange: (enabled) => this.setClickThrough(enabled),
            onScaleChange: (scale) => this.setScale(scale),
            onOpacityChange: (opacity) => {
              this.opacity = opacity;
            },
            onPurrSoundChange: (enabled) => this.purrSynth.setEnabled(enabled),
            onForceSleep: () => {
              this.activityMachine.forceSleep(performance.now());
            },
          },
        )
      : null;

    this.bindStageInteractions();
    this.bindTauriIntegration();
  }

  private bindTauriIntegration(): void {
    if (this.adapter.kind !== 'tauri') return;
    const tauri = this.adapter as TauriInputAdapter;

    tauri.onPetCommand((cmd) => {
      switch (cmd.type) {
        case 'select_cat':
          this.selectCatWithTransition(cmd.cat_id);
          break;
        case 'rotate_next':
          this.rotateNextWithTransition();
          break;
        case 'set_shift_policy':
          if (cmd.kind === 'off') {
            this.shiftManager.setPolicy({ kind: 'off' });
          } else if (cmd.kind === 'active_minutes') {
            this.shiftManager.setPolicy({
              kind: 'active_minutes',
              minutes: cmd.value,
            });
          } else if (cmd.kind === 'keystrokes') {
            this.shiftManager.setPolicy({
              kind: 'keystrokes',
              count: cmd.value,
            });
          }
          break;
        case 'set_key_bubble_mode':
          this.setKeyBubbleMode(cmd.mode);
          break;
        case 'set_privacy_muted':
          this.keyBubbleEngine.setPrivacyMuted(cmd.muted);
          break;
        case 'set_click_through':
          this.setClickThrough(cmd.enabled);
          break;
        case 'set_sound_enabled':
          this.purrSynth.setEnabled(cmd.enabled);
          break;
        case 'set_scale':
          this.setScale(cmd.scale, false);
          break;
      }
    });

    void tauri.ensurePermissionWithBanner((granted) => {
      if (granted) {
        this.permissionBannerEl?.remove();
        this.permissionBannerEl = null;
      } else {
        this.showPermissionBanner(tauri);
      }
    });
  }

  private showPermissionBanner(tauri: TauriInputAdapter): void {
    if (this.permissionBannerEl) return;
    const banner = document.createElement('div');
    banner.className = 'permission-banner';
    const text = document.createElement('span');
    text.textContent = '需要输入监控权限';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'permission-btn';
    btn.textContent = '去授权';
    btn.addEventListener('click', () => {
      void tauri.requestPermission();
    });
    banner.append(text, btn);
    document.body.appendChild(banner);
    this.permissionBannerEl = banner;
  }

  start(): void {
    this.adapter.start((event) => this.handleInput(event));
    const loop = (now: number) => {
      this.frame(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.rafId);
    this.purrSynth.dispose();
    this.adapter.stop();
  }

  setScale(scale: number, syncWindow = true): void {
    this.scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, scale));
    if (syncWindow && this.adapter.kind === 'tauri') {
      void (this.adapter as TauriInputAdapter).setWindowScale(this.scale);
    }
  }

  setClickThrough(enabled: boolean): void {
    this.clickThrough = enabled;
    this.stageEl.classList.toggle('is-click-through', enabled);
    if (this.adapter.kind === 'tauri') {
      void (this.adapter as TauriInputAdapter).setClickThrough(enabled);
    }
    if (enabled) this.closeContextMenu();
  }

  setKeyBubbleMode(mode: KeyBubbleMode): void {
    this.keyBubbleEngine.setMode(mode);
  }

  private handleInput(event: InputEvent): void {
    const activeCat = this.shiftManager.getActiveCat();
    this.activityMachine.handleInput(event, activeCat.manifest.keyOverrides);

    if (event.type === 'key_down') {
      this.shiftManager.recordKeystroke();
      this.keyBubbleEngine.pushKey({
        code: event.code,
        key: event.key,
        modifiers: event.modifiers,
        isSecureInput: event.isSecureInput,
        timestamp: event.timestamp,
        anchorCol: resolveKeyTarget(event.code).col,
      });
    } else if (event.type === 'key_up' && event.isSecureInput) {
      // Focus can move into a password field while a key is held; clear the stale bubbles on
      // release instead of waiting for the next key_down.
      this.keyBubbleEngine.clear();
    }
  }

  private frame(now: number): void {
    const activity = this.activityMachine.tick(now);
    this.purrSynth.setPurring(activity.isPetting, activity.petIntensity);
    const activeBefore = this.shiftManager.getActiveCat();
    const handedOffCat = this.shiftManager.tick(
      now,
      activity.activityState,
      activity.lastInputAt,
      activity.isInputHeld,
    );

    if (handedOffCat && handedOffCat.id !== activeBefore.id) {
      this.previousAssets = this.assetsById.get(activeBefore.id) ?? null;
      this.handoffStartedAt = now;
    }

    const activeCat = this.shiftManager.getActiveCat();
    const activeAssets = this.assetsById.get(activeCat.id);
    if (!activeAssets) return;

    const handoffProgress = this.previousAssets
      ? Math.min(1, (now - this.handoffStartedAt) / HANDOFF_ANIM_MS)
      : 1;
    if (handoffProgress >= 1) {
      this.previousAssets = null;
    }

    this.renderer.render({
      assets: activeAssets,
      previousAssets: this.previousAssets,
      handoffProgress,
      activity,
      now,
      scale: this.scale,
      opacity: this.opacity,
    });

    const bubbles = this.keyBubbleEngine.tick(now);
    this.bubbleOverlay.sync(
      bubbles,
      activeCat.manifest,
      this.scale,
      now,
    );

    if (this.previewControls) {
      const shift = this.shiftManager.getSnapshot();
      this.previewControls.updateStatus({
        activeCatId: activeCat.id,
        activityState: activity.activityState,
        pose: activity.pose,
        pendingHandoff: shift.pendingHandoff,
        shiftProgressText: this.formatShiftProgress(shift),
        clickThrough: this.clickThrough,
        scale: this.scale,
      });
    }
  }

  private selectCatWithTransition(catId: string): void {
    const before = this.shiftManager.getActiveCat();
    if (before.id === catId) return;
    if (this.shiftManager.selectCat(catId)) {
      this.previousAssets = this.assetsById.get(before.id) ?? null;
      this.handoffStartedAt = performance.now();
    }
  }

  private rotateNextWithTransition(): void {
    const before = this.shiftManager.getActiveCat();
    const next = this.shiftManager.rotateNext();
    if (next.id !== before.id) {
      this.previousAssets = this.assetsById.get(before.id) ?? null;
      this.handoffStartedAt = performance.now();
    }
  }

  private bindStageInteractions(): void {
    // Unlock Web Audio cleanly on first pointer or key interaction (required by browser autoplay policy)
    const unlockAudio = () => this.purrSynth.unlock();
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });

    this.stageEl.addEventListener('pointerdown', (e) => {
      if (this.clickThrough) return;
      if (e.button !== 0) return;
      this.purrSynth.unlock();
      this.closeContextMenu();
      this.pointerDown = true;
      this.isDragging = false;
      this.dragStartClientX = e.clientX;
      this.dragStartClientY = e.clientY;
      this.dragStartOffsetX = this.stageOffsetX;
      this.dragStartOffsetY = this.stageOffsetY;
      this.stageEl.setPointerCapture(e.pointerId);
    });

    this.stageEl.addEventListener('pointermove', (e) => {
      if (this.pointerDown) {
        const dx = e.clientX - this.dragStartClientX;
        const dy = e.clientY - this.dragStartClientY;
        if (!this.isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          this.isDragging = true;
          this.stageEl.classList.add('is-dragging');
          if (this.adapter.kind === 'tauri') {
            this.pointerDown = false;
            this.isDragging = false;
            this.stageEl.classList.remove('is-dragging');
            if (this.stageEl.hasPointerCapture(e.pointerId)) {
              this.stageEl.releasePointerCapture(e.pointerId);
            }
            void (this.adapter as TauriInputAdapter).startWindowDragging();
            return;
          }
        }
        if (this.isDragging) {
          this.stageOffsetX = this.dragStartOffsetX + dx;
          this.stageOffsetY = this.dragStartOffsetY + dy;
          this.stageEl.style.transform = `translate(${this.stageOffsetX}px, ${this.stageOffsetY}px)`;
        }
        return;
      }

      // Hover-rubbing over the cat's head triggers Petting + cozy Purr audio!
      if (this.clickThrough) return;
      this.handlePetHoverMove(e);
    });

    this.stageEl.addEventListener('pointerleave', () => {
      this.lastPetClientX = null;
      this.lastPetClientY = null;
      this.petRubAccum = 0;
      this.petReversals = 0;
      this.petLastDirX = 0;
    });

    const endPointer = (e: PointerEvent) => {
      if (!this.pointerDown) return;
      const wasDragging = this.isDragging;
      this.pointerDown = false;
      this.isDragging = false;
      this.stageEl.classList.remove('is-dragging');
      if (this.stageEl.hasPointerCapture(e.pointerId)) {
        this.stageEl.releasePointerCapture(e.pointerId);
      }
      // Short click on the cat without dragging triggers Poke; consecutive clicks play Meow
      // only after the previous Meow finished + 550ms cooldown (never queued or overlapped).
      if (!wasDragging && this.isPointerOnCat(e)) {
        const now = performance.now();
        this.petRubAccum = 0;
        this.petReversals = 0;
        this.petLastDirX = 0;
        this.lastPetClientX = null;
        this.lastPetClientY = null;
        if (now - this.lastPokeAt <= 550) {
          this.purrSynth.playMeow(now);
        }
        this.lastPokeAt = now;
        this.handleInput({ type: 'poke', timestamp: now });
      }
    };

    this.stageEl.addEventListener('pointerup', endPointer);
    this.stageEl.addEventListener('pointercancel', endPointer);

    // Lightweight context menu: native OS popup in Tauri (never clipped by 420x300 window),
    // HTML overlay in browser preview mode.
    this.stageEl.addEventListener('contextmenu', (e) => {
      if (this.clickThrough) return;
      e.preventDefault();
      if (this.adapter.kind === 'tauri') {
        void (this.adapter as TauriInputAdapter).showContextMenu();
      } else {
        this.openContextMenu(e.clientX, e.clientY);
      }
    });

    window.addEventListener('pointerdown', (e) => {
      if (
        this.contextMenuEl &&
        !this.contextMenuEl.contains(e.target as Node)
      ) {
        this.closeContextMenu();
      }
    });
  }

  private openContextMenu(x: number, y: number): void {
    this.closeContextMenu();
    const menu = document.createElement('div');
    menu.className = 'cat-context-menu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    const roster = this.shiftManager.getRoster();
    const activeId = this.shiftManager.getActiveCat().id;

    for (const cat of roster) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'ctx-item';
      item.textContent = `${cat.id === activeId ? '✓ ' : '　'}${cat.name}`;
      item.addEventListener('click', () => {
        this.selectCatWithTransition(cat.id);
        this.closeContextMenu();
      });
      menu.appendChild(item);
    }

    const sep = document.createElement('div');
    sep.className = 'ctx-sep';
    menu.appendChild(sep);

    // Quick overall scale presets (50% ~ 150%) right inside context menu
    const sizeRow = document.createElement('div');
    sizeRow.className = 'ctx-size-row';
    for (const preset of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        Math.abs(this.scale - preset) < 0.03
          ? 'ctx-size-btn is-active'
          : 'ctx-size-btn';
      btn.textContent = `${Math.round(preset * 100)}%`;
      btn.addEventListener('click', () => {
        this.setScale(preset);
        this.closeContextMenu();
      });
      sizeRow.appendChild(btn);
    }
    menu.appendChild(sizeRow);

    const purrItem = document.createElement('button');
    purrItem.type = 'button';
    purrItem.className = 'ctx-item';
    purrItem.textContent = `${this.purrSynth.isEnabled() ? '✓ ' : '　'}抚摸呼噜声`;
    purrItem.addEventListener('click', () => {
      this.purrSynth.setEnabled(!this.purrSynth.isEnabled());
      this.closeContextMenu();
    });
    menu.appendChild(purrItem);

    const ctItem = document.createElement('button');
    ctItem.type = 'button';
    ctItem.className = 'ctx-item';
    ctItem.textContent = '开启点击穿透 (Click-Through)';
    ctItem.addEventListener('click', () => {
      this.setClickThrough(true);
      this.closeContextMenu();
    });
    menu.appendChild(ctItem);

    document.body.appendChild(menu);
    this.contextMenuEl = menu;
  }

  private normalizedCanvasPoint(e: PointerEvent): { x: number; y: number } | null {
    // Measure against the canvas itself (not the stage) so hit zones stay exact at any scale
    const rect = this.canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  }

  private isPointerOnCat(e: PointerEvent): boolean {
    const point = this.normalizedCanvasPoint(e);
    return (
      point !== null &&
      isPointOnCat(this.shiftManager.getActiveCat().manifest, point)
    );
  }

  private handlePetHoverMove(e: PointerEvent): void {
    const point = this.normalizedCanvasPoint(e);
    if (!point) return;

    // Pack-declared head OR body ellipse (no outer air margin) — stroking either one pets the cat
    if (!isPointOnCat(this.shiftManager.getActiveCat().manifest, point)) {
      this.lastPetClientX = null;
      this.lastPetClientY = null;
      this.petRubAccum *= 0.5;
      this.petReversals = 0;
      this.petLastDirX = 0;
      return;
    }

    const now = performance.now();
    if (this.lastPetClientX !== null && this.lastPetClientY !== null) {
      const dt = now - this.lastPetMoveAt;
      if (dt > 550) {
        this.petRubAccum = 0;
        this.petReversals = 0;
        this.petLastDirX = 0;
      } else {
        const dx = e.clientX - this.lastPetClientX;
        const dist = Math.hypot(
          dx,
          e.clientY - this.lastPetClientY,
        );
        this.petRubAccum = Math.min(140, this.petRubAccum * 0.94 + dist);
        // CONTEXT: Petting is a *back-and-forth* stroke. Count horizontal direction changes so a
        // single one-way swipe across the cat no longer triggers purring.
        if (Math.abs(dx) >= 1.5) {
          const dir = Math.sign(dx);
          if (this.petLastDirX !== 0 && dir !== this.petLastDirX) {
            this.petReversals = Math.min(10, this.petReversals + 1);
          }
          this.petLastDirX = dir;
        }
      }
    }

    this.lastPetClientX = e.clientX;
    this.lastPetClientY = e.clientY;
    this.lastPetMoveAt = now;

    // Responsive gentle wiggle (~12px with at least one direction change) starts Petting + Purr!
    if (this.petRubAccum >= 12 && this.petReversals >= 1) {
      this.purrSynth.unlock();
      const intensity = Math.min(1, 0.45 + this.petRubAccum / 120);
      this.handleInput({
        type: 'pet',
        intensity,
        position: { x: point.x, y: point.y },
        timestamp: now,
      });
    }
  }

  private closeContextMenu(): void {
    this.contextMenuEl?.remove();
    this.contextMenuEl = null;
  }

  private formatShiftProgress(
    shift: ReturnType<ShiftManager['getSnapshot']>,
  ): string {
    if (shift.policy.kind === 'off') {
      return `值班：${shift.activeCat.name}（手动）`;
    }
    if (shift.policy.kind === 'keystrokes') {
      return `值班：${shift.activeCat.name} · ${shift.keystrokes}/${shift.policy.count} 键`;
    }
    const mins = (shift.activeElapsedMs / 60_000).toFixed(1);
    return `值班：${shift.activeCat.name} · ${mins}/${shift.policy.minutes} 分`;
  }
}
