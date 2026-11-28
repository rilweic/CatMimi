import type { ActivitySnapshot } from '../domain/activityMachine';
import type { LoadedCatAssets } from '../packs/packLoader';

export interface RenderState {
  assets: LoadedCatAssets;
  previousAssets: LoadedCatAssets | null;
  handoffProgress: number; // 0..1 (1 = settled)
  activity: ActivitySnapshot;
  now: number;
  scale: number;
  opacity: number;
}

export class CatCanvasRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private smoothMouseX = 0.5;
  private smoothMouseY = 0.5;
  private smoothHeadX = 0.5;
  private smoothHeadY = 0.5;
  private smoothEyeX = 0.5;
  private smoothEyeY = 0.5;
  private pokeStartedAt = 0;
  private wasPoked = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.ctx = ctx;
  }

  render(state: RenderState): void {
    const { assets, previousAssets, handoffProgress, activity, now, scale, opacity } = state;
    const { width, height } = assets.cat.manifest.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    const cssWidth = Math.round(width * scale);
    const cssHeight = Math.round(height * scale);

    if (
      this.canvas.width !== Math.round(cssWidth * dpr) ||
      this.canvas.height !== Math.round(cssHeight * dpr)
    ) {
      this.canvas.width = Math.round(cssWidth * dpr);
      this.canvas.height = Math.round(cssHeight * dpr);
      this.canvas.style.width = `${cssWidth}px`;
      this.canvas.style.height = `${cssHeight}px`;
    }

    // Track Poke start time for elastic bounce
    if (activity.isPoked && !this.wasPoked) {
      this.pokeStartedAt = now;
    }
    this.wasPoked = activity.isPoked;

    // Smooth interpolation: eyes saccade slightly faster than head & mouse paw
    this.smoothMouseX += (activity.mousePosition.x - this.smoothMouseX) * 0.24;
    this.smoothMouseY += (activity.mousePosition.y - this.smoothMouseY) * 0.24;
    this.smoothHeadX += (activity.gazeTarget.x - this.smoothHeadX) * 0.14;
    this.smoothHeadY += (activity.gazeTarget.y - this.smoothHeadY) * 0.14;
    this.smoothEyeX += (activity.gazeTarget.x - this.smoothEyeX) * 0.30;
    this.smoothEyeY += (activity.gazeTarget.y - this.smoothEyeY) * 0.30;

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = opacity;

    if (previousAssets && handoffProgress < 1) {
      // Smooth Shift Handoff cross-slide transition
      const t = easeOutCubic(handoffProgress);
      ctx.save();
      ctx.globalAlpha = opacity * (1 - t);
      ctx.translate(-26 * t, 6 * t);
      this.drawCat(ctx, previousAssets, activity, now);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = opacity * t;
      ctx.translate(26 * (1 - t), 6 * (1 - t));
      this.drawCat(ctx, assets, activity, now);
      ctx.restore();
    } else {
      this.drawCat(ctx, assets, activity, now);
    }

    ctx.restore();
  }

  private drawCat(
    ctx: CanvasRenderingContext2D,
    assets: LoadedCatAssets,
    activity: ActivitySnapshot,
    now: number,
  ): void {
    const { manifest, images } = {
      manifest: assets.cat.manifest,
      images: assets.images,
    };
    const { layers, headTrack } = manifest;

    // Subtle organic breathing & elastic poke bounce
    const isSleeping = activity.activityState === 'sleeping';
    const breathSpeed = isSleeping ? 0.0018 : 0.0028;
    const breathAmp = isSleeping ? 2.2 : activity.activityState === 'idle' ? 1.4 : 0.6;
    const bobY = Math.sin(now * breathSpeed) * breathAmp;

    let scaleX = 1;
    let scaleY = 1;
    if (activity.isPoked) {
      const elapsed = Math.max(0, now - this.pokeStartedAt);
      const bounce = Math.exp(-elapsed / 120) * Math.sin(elapsed / 28);
      scaleX = 1 + bounce * 0.06;
      scaleY = 1 - bounce * 0.06;
    }

    const pivotX = manifest.canvas.width * 0.46;
    const pivotY = manifest.canvas.height * 0.72;

    ctx.save();
    ctx.translate(pivotX, pivotY + bobY);
    ctx.scale(scaleX, scaleY);
    ctx.translate(-pivotX, -pivotY);

    // 1. Base torso + desk + keyboard
    this.drawLayer(ctx, images, layers.base);

    // 2. Optional mouse pad
    if (layers.mousePad) {
      this.drawLayer(ctx, images, layers.mousePad);
    }

    // 3. Head + Facial expression + Eye Gaze tracking
    const faceKey = this.pickFaceLayer(activity, layers);
    const eyesOpen = faceKey === layers.faceIdle;

    if (layers.head && headTrack) {
      const hx = (this.smoothHeadX - 0.5) * 2 * headTrack.shiftX;
      const hy = (this.smoothHeadY - 0.5) * 2 * headTrack.shiftY;
      const tiltRad =
        (((this.smoothHeadX - 0.5) * 2 * headTrack.maxTiltDeg) * Math.PI) / 180;

      ctx.save();
      ctx.translate(headTrack.pivotX + hx, headTrack.pivotY + hy);
      ctx.rotate(tiltRad);
      ctx.translate(-headTrack.pivotX, -headTrack.pivotY);

      this.drawLayer(ctx, images, layers.head);
      this.drawLayer(ctx, images, faceKey);

      if (eyesOpen && layers.pupils) {
        const ex = (this.smoothEyeX - 0.5) * 2 * headTrack.eyeRangeX;
        const ey = (this.smoothEyeY - 0.5) * 2 * headTrack.eyeRangeY;
        ctx.save();
        ctx.translate(ex, ey);
        this.drawLayer(ctx, images, layers.pupils);
        ctx.restore();
      }
      ctx.restore();
    } else {
      this.drawLayer(ctx, images, faceKey);
      if (eyesOpen && layers.pupils) {
        this.drawLayer(ctx, images, layers.pupils);
      }
    }

    // 4. Paws & layered mouse tracking
    if (isSleeping) {
      // Resting mouse sits quietly on the right while cat naps on keyboard
      this.drawRestingMouse(ctx, assets);
      this.drawLayer(ctx, images, layers.pawLeftDown);
      this.drawLayer(ctx, images, layers.pawRightDown);
    } else if (activity.mouseActive) {
      // Left paw rests/waits ready while right arm smoothly reaches to track mouse
      this.drawLayer(
        ctx,
        images,
        activity.leftPawDown ? layers.pawLeftDown : layers.pawLeftUp,
      );
      this.drawTrackedMousePaw(ctx, assets, activity.mousePressed);
    } else {
      // Resting mouse stays visible on the right while both paws type on keyboard
      this.drawRestingMouse(ctx, assets);
      this.drawLayer(
        ctx,
        images,
        activity.leftPawDown ? layers.pawLeftDown : layers.pawLeftUp,
      );
      this.drawLayer(
        ctx,
        images,
        activity.rightPawDown ? layers.pawRightDown : layers.pawRightUp,
      );
    }

    // 5. Optional key override accent layer (e.g. Enter slam burst)
    if (activity.activeOverrideLayer) {
      this.drawLayer(ctx, images, activity.activeOverrideLayer);
    }

    ctx.restore();

    // 6. Animated floating Zzz when Sleeping
    if (isSleeping) {
      this.drawSleepingZzz(ctx, manifest.keyBubbleAnchor.x + 56, manifest.keyBubbleAnchor.y + 42, now);
    }
  }

  private pickFaceLayer(
    activity: ActivitySnapshot,
    layers: LoadedCatAssets['cat']['manifest']['layers'],
  ): string {
    if (activity.isPoked) return layers.facePoke;
    if (activity.activityState === 'sleeping') return layers.faceSleeping;
    if (activity.isBlinking) return layers.faceBlink;
    return layers.faceIdle;
  }

  private drawRestingMouse(
    ctx: CanvasRenderingContext2D,
    assets: LoadedCatAssets,
  ): void {
    const { layers, mouseTrack } = assets.cat.manifest;
    if (!layers.mouseBody) return;
    const bodyImg = assets.images.get(layers.mouseBody);
    if (!bodyImg) return;
    ctx.save();
    ctx.translate(mouseTrack.originX, mouseTrack.originY);
    ctx.drawImage(bodyImg, -bodyImg.width / 2, -bodyImg.height / 2);
    ctx.restore();
  }

  private drawTrackedMousePaw(
    ctx: CanvasRenderingContext2D,
    assets: LoadedCatAssets,
    pressed: boolean,
  ): void {
    const { layers, mouseTrack } = assets.cat.manifest;
    const dx = (this.smoothMouseX - 0.5) * 2 * mouseTrack.rangeX;
    const dy = (this.smoothMouseY - 0.5) * 2 * mouseTrack.rangeY;
    const tiltRad =
      (((this.smoothMouseX - 0.5) * 2 * mouseTrack.maxTiltDeg) * Math.PI) / 180;
    const targetX = mouseTrack.originX + dx;
    const targetY = mouseTrack.originY + dy;

    // 1. Optional pebble mouse body sits underneath the connected arm & paw
    const bodyKey = pressed
      ? (layers.mouseBodyClick ?? layers.mouseBody)
      : layers.mouseBody;
    if (bodyKey) {
      const bodyImg = assets.images.get(bodyKey);
      if (bodyImg) {
        ctx.save();
        ctx.translate(targetX, targetY);
        ctx.rotate(tiltRad);
        ctx.drawImage(bodyImg, -bodyImg.width / 2, -bodyImg.height / 2);
        ctx.restore();
      }
    }

    // 2. Dynamic organically curved arm connecting right shoulder to moving wrist
    if (mouseTrack.armAnchor) {
      const arm = mouseTrack.armAnchor;
      const cos = Math.cos(tiltRad);
      const sin = Math.sin(tiltRad);
      const wristX =
        targetX + arm.wristOffsetX * cos - arm.wristOffsetY * sin;
      const wristY =
        targetY + arm.wristOffsetX * sin + arm.wristOffsetY * cos;

      // Gentle upward arch over the desk edge
      const ctrlX = (arm.shoulderX + wristX) * 0.5 + 8;
      const ctrlY = Math.min(arm.shoulderY, wristY) - 10;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer ink contour
      ctx.beginPath();
      ctx.moveTo(arm.shoulderX, arm.shoulderY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, wristX, wristY);
      ctx.strokeStyle = arm.outlineColor;
      ctx.lineWidth = arm.armWidth + 7.6;
      ctx.stroke();

      // Inner fur fill
      ctx.beginPath();
      ctx.moveTo(arm.shoulderX, arm.shoulderY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, wristX, wristY);
      ctx.strokeStyle = arm.furColor;
      ctx.lineWidth = arm.armWidth;
      ctx.stroke();

      // Seamless shoulder blend patch (hides outline cap inside torso)
      ctx.beginPath();
      ctx.arc(arm.shoulderX - 4, arm.shoulderY + 2, arm.armWidth * 0.58, 0, Math.PI * 2);
      ctx.fillStyle = arm.furColor;
      ctx.fill();
      ctx.restore();
    }

    // 3. Cat paw resting snugly on top of the mouse
    const pawKey = pressed ? layers.mousePawClick : layers.mousePaw;
    const pawImg = assets.images.get(pawKey);
    if (!pawImg) return;

    ctx.save();
    ctx.translate(targetX, targetY);
    ctx.rotate(tiltRad);
    ctx.drawImage(pawImg, -pawImg.width / 2, -pawImg.height / 2);
    ctx.restore();
  }

  private drawSleepingZzz(
    ctx: CanvasRenderingContext2D,
    baseX: number,
    baseY: number,
    now: number,
  ): void {
    const labels = ['z', 'Z', 'Z'];
    ctx.save();
    ctx.font = '700 16px "Nunito", "SF Pro Rounded", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < labels.length; i++) {
      const phase = ((now * 0.00055 + i / labels.length) % 1);
      const x = baseX + Math.sin(phase * Math.PI * 2) * 6 + phase * 14;
      const y = baseY - phase * 36;
      const alpha = Math.sin(phase * Math.PI);
      const fontScale = 0.75 + phase * 0.45;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(fontScale, fontScale);
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeText(labels[i], 0, 0);
      ctx.fillStyle = '#6D6585';
      ctx.fillText(labels[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawLayer(
    ctx: CanvasRenderingContext2D,
    images: Map<string, HTMLImageElement>,
    relPath: string,
  ): void {
    const img = images.get(relPath);
    if (!img) return;
    ctx.drawImage(img, 0, 0);
  }
}

function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}
