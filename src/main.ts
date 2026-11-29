import './styles.css';
import { BrowserInputAdapter } from './adapters/browserInputAdapter';
import { TauriInputAdapter } from './adapters/tauriInputAdapter';
import { CatPetApp } from './app';
import { loadBuiltInRoster } from './packs/packLoader';

async function bootstrap(): Promise<void> {
  const isTauri = '__TAURI_INTERNALS__' in window;
  const isPreviewMode = !isTauri;
  document.body.classList.toggle('is-preview-mode', isPreviewMode);

  const stageEl = document.getElementById('pet-stage');
  const canvasEl = document.getElementById('pet-canvas') as HTMLCanvasElement | null;
  const bubbleLayerEl = document.getElementById('key-bubble-layer');
  const previewControlsEl = document.getElementById('preview-controls');

  if (!stageEl || !canvasEl || !bubbleLayerEl || !previewControlsEl) {
    throw new Error('Missing required root DOM elements.');
  }

  const { roster, warnings } = await loadBuiltInRoster('/packs');
  if (roster.length === 0) {
    throw new Error('未能加载任何可用的 Cat Pack。');
  }

  const adapter = isTauri ? new TauriInputAdapter() : new BrowserInputAdapter();
  const app = new CatPetApp({
    stageEl,
    canvasEl,
    bubbleLayerEl,
    previewControlsEl,
    rosterAssets: roster,
    warnings,
    adapter,
    isPreviewMode,
  });

  app.start();
}

bootstrap().catch((err) => {
  console.error('[Cat Pet] 启动失败:', err);
});
