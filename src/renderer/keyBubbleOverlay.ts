import type { KeyBubbleItem } from '../domain/keyBubbleEngine';

export class KeyBubbleOverlay {
  private readonly container: HTMLElement;
  private rendered = new Map<number, HTMLDivElement>();

  constructor(container: HTMLElement) {
    this.container = container;
  }

  sync(
    items: readonly KeyBubbleItem[],
    anchor: { x: number; y: number },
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

    const total = items.length;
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
      const stackOffset = (total - 1 - index) * 28 * scale;
      const floatUp = progress * 22 * scale + stackOffset;
      const opacity = progress < 0.15 ? progress / 0.15 : Math.max(0, 1 - (progress - 0.55) / 0.45);
      const popScale = progress < 0.12 ? 0.8 + (progress / 0.12) * 0.25 : 1;

      el.style.left = `${anchor.x * scale}px`;
      el.style.top = `${anchor.y * scale}px`;
      el.style.opacity = opacity.toFixed(3);
      el.style.transform = `translate(-50%, ${(-floatUp).toFixed(1)}px) scale(${(popScale * Math.max(0.85, scale)).toFixed(3)})`;
    });
  }
}
