import type { InputAdapter } from './adapters/inputAdapter';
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

const HANDOFF_ANIM_MS = 380;
const DRAG_THRESHOLD_PX = 5;

export class CatPetApp {
  private readonly stageEl: HTMLElement;
  private readonly adapter: InputAdapter;
  private readonly assetsById = new Map<string, LoadedCatAssets>();
  private readonly activityMachine: ActivityMachine;
  private readonly shiftManager: ShiftManager;
  private readonly keyBubbleEngine: KeyBubbleEngine;
  private readonly renderer: CatCanvasRenderer;
  private readonly bubbleOverlay: KeyBubbleOverlay;
  private readonly previewControls: PreviewControls | null;

  private previousAssets: LoadedCatAssets | null = null;
  private handoffStartedAt = 0;

  private scale = 1;
  private opacity = 1;
  private clickThrough = false;
  private rafId = 0;

  // Stage drag vs Poke state (browser preview drag; Phase 2 delegates drag to Tauri window)
  private stageOffsetX = 0;
  private stageOffsetY = 0;
  private pointerDown = false;
  private isDragging = false;
  private dragStartClientX = 0;
  private dragStartClientY = 0;
  private dragStartOffsetX = 0;
  private dragStartOffsetY = 0;
  private contextMenuEl: HTMLElement | null = null;

  constructor(options: CatPetAppOptions) {
    this.stageEl = options.stageEl;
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
            onSimulatedSecureInputChange: (enabled) =>
              this.adapter.setSimulatedSecureInput?.(enabled),
            onClickThroughChange: (enabled) => this.setClickThrough(enabled),
            onScaleChange: (scale) => {
              this.scale = scale;
            },
            onOpacityChange: (opacity) => {
              this.opacity = opacity;
            },
            onForceSleep: () => {
              this.activityMachine.forceSleep(performance.now());
            },
          },
        )
      : null;

    this.bindStageInteractions();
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
    this.adapter.stop();
  }

  setClickThrough(enabled: boolean): void {
    this.clickThrough = enabled;
    this.stageEl.classList.toggle('is-click-through', enabled);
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
      });
    }
  }

  private frame(now: number): void {
    const activity = this.activityMachine.tick(now);
    const activeBefore = this.shiftManager.getActiveCat();
    const handedOffCat = this.shiftManager.tick(
      now,
      activity.activityState,
      activity.lastInputAt,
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
      activeCat.manifest.keyBubbleAnchor,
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
    this.stageEl.addEventListener('pointerdown', (e) => {
      if (this.clickThrough) return;
      if (e.button !== 0) return;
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
      if (!this.pointerDown) return;
      const dx = e.clientX - this.dragStartClientX;
      const dy = e.clientY - this.dragStartClientY;
      if (!this.isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        this.isDragging = true;
        this.stageEl.classList.add('is-dragging');
      }
      if (this.isDragging) {
        this.stageOffsetX = this.dragStartOffsetX + dx;
        this.stageOffsetY = this.dragStartOffsetY + dy;
        this.stageEl.style.transform = `translate(${this.stageOffsetX}px, ${this.stageOffsetY}px)`;
      }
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
      // Short click without dragging triggers Poke (never increments Shift)
      if (!wasDragging) {
        this.handleInput({ type: 'poke', timestamp: performance.now() });
      }
    };

    this.stageEl.addEventListener('pointerup', endPointer);
    this.stageEl.addEventListener('pointercancel', endPointer);

    // Lightweight context menu on Active Cat (browser preview; Phase 2 can use native Tauri menu)
    this.stageEl.addEventListener('contextmenu', (e) => {
      if (this.clickThrough) return;
      e.preventDefault();
      this.openContextMenu(e.clientX, e.clientY);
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
