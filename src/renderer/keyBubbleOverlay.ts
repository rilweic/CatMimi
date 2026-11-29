import type { KeyBubbleItem } from '../domain/keyBubbleEngine';
import type { CatPackManifest } from '../domain/types';

/** Gap (logical canvas px) between the keyboard's top edge and the bubble's bottom. */
const ABOVE_KEYBOARD_GAP = 12;
const EDGE_MARGIN = 18;

export class KeyBubbleOverlay {
  private readonly container: HTMLElement;
  private rendered = new Map<number, HTMLDivElement>();

  constructor(container: HTMLElement) {
    this.container = container;
  }

  sync(
    items: readonly KeyBubbleItem[],
    manifest: CatPackManifest,
    scale: number,
    now: number,
  ): void {
    const activeIds = new Set(items.map((item) => item.id));

    for (const [id, el] of this.rendered.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.rendered.delete(id);
      }
    }

    const kb = manifest.keyboardArea;
    const total = items.length;
    // Several bubbles can be anchored to the same key column (fast repeats); count how many
    // share this column so they fan upward instead of stacking pixel-perfect on top of each other.
    const seenInColumn = new Map<number, number>();

    items.forEach((item, index) => {
      let el = this.rendered.get(item.id);
      if (!el) {
        el = document.createElement('div');
        el.className = item.isShortcut ? 'key-bubble is-shortcut' : 'key-bubble';
        el.textContent = item.label;
        this.container.appendChild(el);
        this.rendered.set(item.id, el);
      }

      const lifetime = Math.max(1, item.expiresAt - item.createdAt);
      const progress = Math.min(1, Math.max(0, (now - item.createdAt) / lifetime));

      // Pop the bubble right above the pressed key on the keyboard's top edge (like a keycap popping up).
      // Packs without keyboardArea fall back to the manifest's keyBubbleAnchor with vertical stacking.
      let anchorX: number;
      let anchorY: number;
      let stackOffset: number;
      if (kb && item.anchorCol !== null) {
        const rawX = kb.topLeftX + (kb.topRightX - kb.topLeftX) * item.anchorCol;
        anchorX = Math.min(
          manifest.canvas.width - EDGE_MARGIN,
          Math.max(EDGE_MARGIN, rawX),
        );
        anchorY = kb.topY - ABOVE_KEYBOARD_GAP;
        const column = Math.round(item.anchorCol * 1000);
        const slot = seenInColumn.get(column) ?? 0;
        seenInColumn.set(column, slot + 1);
        stackOffset = slot * 26 * scale;
      } else {
        anchorX = manifest.keyBubbleAnchor.x;
        anchorY = manifest.keyBubbleAnchor.y;
        stackOffset = (total - 1 - index) * 28 * scale;
      }

      const floatUp = progress * 18 * scale + stackOffset;
      const opacity =
        progress < 0.15 ? progress / 0.15 : Math.max(0, 1 - (progress - 0.55) / 0.45);
      const popScale = progress < 0.12 ? 0.8 + (progress / 0.12) * 0.25 : 1;
      const sizeScale = Math.max(0.7, scale);

      el.style.left = `${anchorX * scale}px`;
      el.style.top = `${anchorY * scale}px`;
      el.style.opacity = opacity.toFixed(3);
      // translate(-50%, -100%) puts the bubble's bottom-center on the anchor point
      el.style.transform = `translate(-50%, calc(-100% - ${floatUp.toFixed(1)}px)) scale(${(popScale * sizeScale).toFixed(3)})`;
      el.style.transformOrigin = '50% 100%';
    });
  }
}
