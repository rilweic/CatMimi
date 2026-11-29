import type { InputAdapter, InputListener } from './inputAdapter';

export class BrowserInputAdapter implements InputAdapter {
  readonly kind = 'browser' as const;
  private listener: InputListener | null = null;
  private simulatedSecureInput = false;

  start(listener: InputListener): void {
    this.listener = listener;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
  }

  stop(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.listener = null;
  }

  setSimulatedSecureInput(enabled: boolean): void {
    this.simulatedSecureInput = enabled;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.listener || e.repeat) return;
    const isPasswordElement =
      document.activeElement instanceof HTMLInputElement &&
      document.activeElement.type === 'password';

    this.listener({
      type: 'key_down',
      code: e.code,
      key: e.key,
      modifiers: {
        meta: e.metaKey,
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
      },
      isSecureInput: this.simulatedSecureInput || isPasswordElement,
      timestamp: performance.now(),
    });
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (!this.listener) return;
    this.listener({
      type: 'key_up',
      code: e.code,
      timestamp: performance.now(),
    });
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.listener) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.listener({
      type: 'mouse_move',
      position: {
        x: e.clientX / width,
        y: e.clientY / height,
      },
      timestamp: performance.now(),
    });
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.listener) return;
    const target = e.target as HTMLElement | null;
    // Ignore clicks on preview toolbar or directly on the cat stage (handled as Poke / Drag)
    if (target?.closest('#preview-controls') || target?.closest('#pet-stage')) {
      return;
    }
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const button =
      e.button === 0 ? 'left' : e.button === 2 ? 'right' : 'other';
    this.listener({
      type: 'mouse_down',
      button,
      position: {
        x: e.clientX / width,
        y: e.clientY / height,
      },
      timestamp: performance.now(),
    });
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (!this.listener) return;
    const button =
      e.button === 0 ? 'left' : e.button === 2 ? 'right' : 'other';
    this.listener({
      type: 'mouse_up',
      button,
      timestamp: performance.now(),
    });
  };
}
