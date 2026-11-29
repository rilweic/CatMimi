import type { ActivitySnapshot } from '../domain/activityMachine';
import type {
  KeyboardAreaSpec,
  KeyTargetPosition,
  MouseArmAnchor,
  TailAnchorSpec,
} from '../domain/types';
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
  private smoothBodySkew = 0;
  private bodySkewVel = 0;
  private smoothTailStrike = 0;
  private lastFrameAt = 0;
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
    const {
      assets,
      previousAssets,
      handoffProgress,
      activity,
      now,
      scale,
      opacity,
    } = state;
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

    if (activity.isPoked && !this.wasPoked) {
      this.pokeStartedAt = now;
    }
    this.wasPoked = activity.isPoked;

    // Frame-rate independent exponential smoothing (consistent feel across 60Hz / 120Hz / 144Hz)
    const dtSec = this.lastFrameAt
      ? Math.min(0.05, Math.max(0.001, (now - this.lastFrameAt) / 1000))
      : 1 / 60;
    this.lastFrameAt = now;

    const mouseAlpha = expAlpha(15, dtSec);
    const headAlpha = expAlpha(8, dtSec);
    const eyeAlpha = expAlpha(22, dtSec);

    this.smoothMouseX += (activity.mousePosition.x - this.smoothMouseX) * mouseAlpha;
    this.smoothMouseY += (activity.mousePosition.y - this.smoothMouseY) * mouseAlpha;
    this.smoothHeadX += (activity.gazeTarget.x - this.smoothHeadX) * headAlpha;
    this.smoothHeadY += (activity.gazeTarget.y - this.smoothHeadY) * headAlpha;
    this.smoothEyeX += (activity.gazeTarget.x - this.smoothEyeX) * eyeAlpha;
    this.smoothEyeY += (activity.gazeTarget.y - this.smoothEyeY) * eyeAlpha;
    this.smoothTailStrike +=
      ((activity.tailStrike ? 1 : 0) - this.smoothTailStrike) * expAlpha(28, dtSec);

    // Soft damped spring for organic, plushy body lean
    const targetSkew = this.computeTargetBodySkew(assets, activity);
    const stiffness = 68;
    const damping = 14.5;
    const accel =
      (targetSkew - this.smoothBodySkew) * stiffness -
      this.bodySkewVel * damping;
    this.bodySkewVel += accel * dtSec;
    this.smoothBodySkew += this.bodySkewVel * dtSec;

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = opacity;

    if (previousAssets && handoffProgress < 1) {
      this.renderShiftHandoff(
        ctx,
        previousAssets,
        assets,
        handoffProgress,
        now,
        opacity,
      );
    } else {
      this.drawCat(ctx, assets, activity, now);
    }

    ctx.restore();
  }

  private computeTargetBodySkew(
    assets: LoadedCatAssets,
    activity: ActivitySnapshot,
  ): number {
    const lean = assets.cat.manifest.bodyLean;
    if (!lean) return 0;
    const isLeftMouse =
      (assets.cat.manifest.mouseTrack.side ?? 'right') === 'left';

    if (activity.mouseActive && activity.activityState === 'working') {
      const dir = isLeftMouse ? 1 : -1;
      const extra = (0.5 - activity.mousePosition.x) * 0.05;
      return dir * lean.mouseLeanSkew + extra;
    }
    const kbFacing = assets.cat.manifest.keyboardArea?.facing ?? 'viewer';
    if (activity.leftPawDown && !activity.rightPawDown) {
      return kbFacing === 'cat' ? -lean.typingLeanSkew : lean.typingLeanSkew;
    }
    if (activity.rightPawDown && !activity.leftPawDown) {
      return kbFacing === 'cat' ? lean.typingLeanSkew : -lean.typingLeanSkew;
    }
    return 0;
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
    const { layers, headTrack, bodyLean } = manifest;
    const isSleeping = activity.activityState === 'sleeping';
    const mouseSide = manifest.mouseTrack.side ?? 'right';

    const breathSpeed = isSleeping ? 0.0018 : 0.0028;
    const breathAmp = isSleeping
      ? 1.8
      : activity.activityState === 'idle'
        ? 1.1
        : 0.5;
    const bobY = Math.sin(now * breathSpeed) * breathAmp;

    let scaleX = 1;
    let scaleY = 1;
    if (activity.isPoked) {
      const elapsed = Math.max(0, now - this.pokeStartedAt);
      const bounce = Math.exp(-elapsed / 120) * Math.sin(elapsed / 28);
      scaleX = 1 + bounce * 0.06;
      scaleY = 1 - bounce * 0.06;
    } else if (activity.isPetting) {
      const purrBreath = Math.sin(now * 0.0033) * 0.015;
      scaleX = 1.018 + purrBreath;
      scaleY = 0.985 - purrBreath;
    } else if (activity.idleAction === 'stretch') {
      const stretchCurve = Math.sin(activity.idleActionProgress * Math.PI);
      scaleX = 1 - stretchCurve * 0.06;
      scaleY = 1 + stretchCurve * 0.085;
    }

    const hipY = bodyLean?.hipY ?? manifest.canvas.height * 0.78;
    const pivotX = headTrack?.pivotX ?? manifest.canvas.width * 0.53;
    const skew = bodyLean ? this.smoothBodySkew : 0;
    const leanDipY = Math.abs(skew) * 14;
    const purrVibeX = activity.isPetting
      ? Math.sin(now * 0.16) * 0.7 * activity.petIntensity
      : 0;
    const napNodY =
      activity.idleAction === 'nap_nod'
        ? Math.max(0, Math.sin(activity.idleActionProgress * Math.PI * 3)) * 5.5
        : 0;

    // 1. Animated tail behind torso + leaned torso
    if (manifest.tailAnchor) {
      this.drawAnimatedTail(
        ctx,
        manifest.tailAnchor,
        activity,
        now,
        hipY,
        skew,
        bobY + leanDipY,
      );
    }
    ctx.save();
    ctx.translate(pivotX + purrVibeX, hipY);
    ctx.scale(scaleX, scaleY);
    ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.translate(-pivotX, -hipY + bobY + leanDipY);
    this.drawLayer(ctx, images, layers.base, manifest.canvas);
    ctx.restore();

    // 2. Head + Face + Eyes riding cleanly on the leaned neck
    const faceKey = this.pickFaceLayer(activity, layers);
    const eyesOpen = faceKey === layers.faceIdle;

    if (layers.head && headTrack) {
      const neckOffsetX = (headTrack.pivotY - hipY) * skew * scaleX + purrVibeX;
      const neckOffsetY =
        (headTrack.pivotY - hipY) * (scaleY - 1) + bobY + leanDipY;
      const hx = (this.smoothHeadX - 0.5) * 2 * headTrack.shiftX;
      const hy = (this.smoothHeadY - 0.5) * 2 * headTrack.shiftY;
      const gazeTiltRad =
        (((this.smoothHeadX - 0.5) * 2 * headTrack.maxTiltDeg) * Math.PI) /
        180;
      const leanTiltRad = -skew * 0.28;
      const petSwayRad = activity.isPetting
        ? Math.sin(now * 0.0055) * 0.075
        : 0;
      const idleHeadTiltRad =
        activity.idleAction === 'stretch'
          ? -Math.sin(activity.idleActionProgress * Math.PI) * 0.09
          : activity.idleAction === 'groom'
            ? -0.08 + Math.sin(now * 0.009) * 0.04
            : activity.idleAction === 'nap_nod'
              ? Math.sin(activity.idleActionProgress * Math.PI * 3) * 0.09
              : 0;

      ctx.save();
      ctx.translate(
        headTrack.pivotX + neckOffsetX + hx,
        headTrack.pivotY + neckOffsetY + hy + napNodY,
      );
      ctx.rotate(gazeTiltRad + leanTiltRad + petSwayRad + idleHeadTiltRad);
      ctx.scale(scaleX, scaleY);
      ctx.translate(-headTrack.pivotX, -headTrack.pivotY);

      this.drawLayer(ctx, images, layers.head, manifest.canvas);
      this.drawLayer(ctx, images, faceKey, manifest.canvas);

      if (eyesOpen && layers.pupils) {
        const ex = (this.smoothEyeX - 0.5) * 2 * headTrack.eyeRangeX;
        const ey = (this.smoothEyeY - 0.5) * 2 * headTrack.eyeRangeY;
        ctx.save();
        ctx.translate(ex, ey);
        this.drawLayer(ctx, images, layers.pupils, manifest.canvas);
        ctx.restore();
      }
      if (eyesOpen) {
        const overlayKey =
          activity.isImpatient && layers.faceImpatientOverlay
            ? layers.faceImpatientOverlay
            : layers.faceOverlay;
        if (overlayKey) {
          this.drawLayer(ctx, images, overlayKey, manifest.canvas);
        }
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(purrVibeX, bobY + leanDipY + napNodY);
      if (layers.head) {
        this.drawLayer(ctx, images, layers.head, manifest.canvas);
      }
      this.drawLayer(ctx, images, faceKey, manifest.canvas);
      if (eyesOpen && layers.pupils) {
        this.drawLayer(ctx, images, layers.pupils, manifest.canvas);
      }
      if (eyesOpen) {
        const overlayKey =
          activity.isImpatient && layers.faceImpatientOverlay
            ? layers.faceImpatientOverlay
            : layers.faceOverlay;
        if (overlayKey) {
          this.drawLayer(ctx, images, overlayKey, manifest.canvas);
        }
      }
      ctx.restore();
    }

    // 3. Stationary keyboard / mouse pad
    if (layers.mousePad) {
      this.drawLayer(ctx, images, layers.mousePad, manifest.canvas);
    }
    if (layers.keyboard) {
      this.drawLayer(ctx, images, layers.keyboard, manifest.canvas);
    }

    // 4. Paws, mouse & playful idle micro-actions
    const pawBobY = bobY + leanDipY;
    const kbArea = manifest.keyboardArea;
    const isCatFacingKb = kbArea?.facing === 'cat';

    const viewerLeftDown = isCatFacingKb
      ? activity.rightPawDown
      : activity.leftPawDown;
    const viewerLeftTarget = isCatFacingKb
      ? activity.rightPawTarget
      : activity.leftPawTarget;
    const viewerRightDown = isCatFacingKb
      ? activity.leftPawDown
      : activity.rightPawDown;
    const viewerRightTarget = isCatFacingKb
      ? activity.leftPawTarget
      : activity.rightPawTarget;

    if (isSleeping) {
      this.drawRestingMouse(ctx, assets);
      this.drawLeanedLayer(
        ctx,
        images,
        layers.pawLeftUp,
        manifest.canvas,
        pivotX,
        hipY,
        skew,
        scaleX,
        scaleY,
        pawBobY,
      );
      this.drawLeanedLayer(
        ctx,
        images,
        layers.pawRightUp,
        manifest.canvas,
        pivotX,
        hipY,
        skew,
        scaleX,
        scaleY,
        pawBobY,
      );
    } else if (activity.mouseActive) {
      if (mouseSide === 'left') {
        this.drawTrackedMousePaw(
          ctx,
          assets,
          activity.mousePressed,
          hipY,
          skew,
          pawBobY,
        );
        this.drawViewerKeyboardPaw(
          ctx,
          assets,
          'right',
          viewerRightDown,
          viewerRightTarget,
          pivotX,
          hipY,
          skew * 0.72,
          scaleX,
          scaleY,
          pawBobY,
        );
      } else {
        this.drawViewerKeyboardPaw(
          ctx,
          assets,
          'left',
          viewerLeftDown,
          viewerLeftTarget,
          pivotX,
          hipY,
          skew * 0.72,
          scaleX,
          scaleY,
          pawBobY,
        );
        this.drawTrackedMousePaw(
          ctx,
          assets,
          activity.mousePressed,
          hipY,
          skew,
          pawBobY,
        );
      }
    } else if (activity.idleAction === 'groom' && manifest.mouseTrack.armAnchor) {
      this.drawRestingMouse(ctx, assets);
      this.drawLeanedLayer(
        ctx,
        images,
        layers.pawRightUp,
        manifest.canvas,
        pivotX,
        hipY,
        skew,
        scaleX,
        scaleY,
        pawBobY,
      );
      const lickBob = Math.sin(now * 0.014) * 5;
      this.drawTaperedForeleg(
        ctx,
        { ...manifest.mouseTrack.armAnchor, armWidth: 21 },
        (headTrack?.pivotX ?? 222) - 24,
        166 + pawBobY,
        (headTrack?.pivotX ?? 222) - 18,
        118 + lickBob,
        false,
        { curveBend: 12, showToeBeans: true },
      );
    } else if (
      activity.idleAction === 'yarn_ball' &&
      manifest.mouseTrack.armAnchor
    ) {
      this.drawRestingMouse(ctx, assets);
      this.drawYarnBallPlay(ctx, assets, activity.idleActionProgress, pawBobY);
    } else {
      this.drawRestingMouse(ctx, assets);
      this.drawViewerKeyboardPaw(
        ctx,
        assets,
        'left',
        viewerLeftDown,
        viewerLeftTarget,
        pivotX,
        hipY,
        skew,
        scaleX,
        scaleY,
        pawBobY,
      );
      this.drawViewerKeyboardPaw(
        ctx,
        assets,
        'right',
        viewerRightDown,
        viewerRightTarget,
        pivotX,
        hipY,
        skew,
        scaleX,
        scaleY,
        pawBobY,
      );
    }

    // 5. Optional key override accent layer + impatient tail strike tap spark
    if (activity.activeOverrideLayer) {
      this.drawLayer(ctx, images, activity.activeOverrideLayer, manifest.canvas);
    }
    if (manifest.tailAnchor && this.smoothTailStrike > 0.65) {
      this.drawTailStrikeSpark(ctx, manifest.tailAnchor);
    }

    // 6. Floating Zzz when Sleeping/Nap-nod, or rising hearts when Petting
    if (isSleeping || activity.idleAction === 'nap_nod') {
      this.drawSleepingZzz(
        ctx,
        manifest.keyBubbleAnchor.x + 56,
        manifest.keyBubbleAnchor.y + 42,
        now,
      );
    } else if (activity.isPetting) {
      this.drawPettingEffects(
        ctx,
        headTrack?.pivotX ?? manifest.keyBubbleAnchor.x,
        manifest.keyBubbleAnchor.y + 34,
        now,
      );
    }
  }

  /**
   * 4-act Unhurried Side-Walk + High-Five Shift Handoff choreography (~2.3s):
   */
  private renderShiftHandoff(
    ctx: CanvasRenderingContext2D,
    outgoing: LoadedCatAssets,
    incoming: LoadedCatAssets,
    t: number,
    now: number,
    baseOpacity: number,
  ): void {
    const inManifest = incoming.cat.manifest;
    const outManifest = outgoing.cat.manifest;
    const { layers } = inManifest;

    const inCenterX =
      inManifest.headTrack?.pivotX ?? inManifest.canvas.width * 0.53;
    const inHipY =
      inManifest.bodyLean?.hipY ?? inManifest.canvas.height * 0.78;
    const outCenterX =
      outManifest.headTrack?.pivotX ?? outManifest.canvas.width * 0.53;
    const outHipY =
      outManifest.bodyLean?.hipY ?? outManifest.canvas.height * 0.78;
    const meetX = (inCenterX + outCenterX) * 0.5;

    const T_OUT_SCOOT = 0.18;
    const T_ARRIVE = 0.28;
    const T_SLAP_PEAK = 0.42;
    const T_DEPART = 0.56;
    const T_OUT_GONE = 0.84;
    const walkFrameIdx = Math.floor(now / 150) % 2;

    let inX = 0;
    let inHopY = 0;
    let inAlpha = 1;
    let inLean = 0;
    let inHeadTilt = 0;
    const inWalking = t < T_ARRIVE && Boolean(inManifest.layers.walk1);

    if (t < T_ARRIVE) {
      const p = easeOutCubic(t / T_ARRIVE);
      inX = lerp(-225, -90, p);
      inHopY = -Math.abs(Math.sin((t / T_ARRIVE) * Math.PI * 4)) * 4;
      inAlpha = Math.min(1, t / 0.1);
    } else if (t < T_DEPART) {
      const local = (t - T_ARRIVE) / (T_DEPART - T_ARRIVE);
      const pulse = Math.pow(Math.sin(local * Math.PI), 0.72);
      inX = -76 + pulse * 8;
      inHopY = -pulse * 6;
      inLean = -0.15 * pulse;
      inHeadTilt = 0.09 * pulse;
    } else if (t < T_OUT_GONE) {
      inX = -76;
      inHopY = Math.sin(now * 0.004) * 1;
      inLean = 0;
      inHeadTilt = 0.03;
    } else {
      const seatP = (t - T_OUT_GONE) / (1 - T_OUT_GONE);
      inX = lerp(-76, 0, Math.min(1, easeOutBack(seatP)));
      inHopY = -Math.sin(seatP * Math.PI) * 8;
    }

    let outX = 0;
    let outHopY = 0;
    let outAlpha = 1;
    let outLean = 0;
    let outHeadTilt = 0;
    const outWalking = t >= T_DEPART && Boolean(outManifest.layers.walk1);

    if (t < T_OUT_SCOOT) {
      const p = easeOutCubic(t / T_OUT_SCOOT);
      outX = lerp(0, 78, p);
      outHopY = -Math.sin(p * Math.PI) * 5;
      outLean = 0.05 * p;
    } else if (t < T_ARRIVE) {
      outX = 78;
      outHopY = 0;
      outLean = 0.05;
    } else if (t < T_DEPART) {
      const local = (t - T_ARRIVE) / (T_DEPART - T_ARRIVE);
      const pulse = Math.pow(Math.sin(local * Math.PI), 0.72);
      outX = 76 - pulse * 8;
      outHopY = -pulse * 6;
      outLean = 0.15 * pulse;
      outHeadTilt = -0.09 * pulse;
    } else if (t < T_OUT_GONE) {
      const departP = (t - T_DEPART) / (T_OUT_GONE - T_DEPART);
      const p = easeInOutCubic(departP);
      outX = lerp(64, 250, p);
      outHopY = -Math.abs(Math.sin(departP * Math.PI * 5)) * 4;
      outAlpha = Math.max(0, 1 - Math.max(0, (departP - 0.72) / 0.28));
    } else {
      outAlpha = 0;
    }

    const isHighFiveWindow = t >= T_ARRIVE && t <= T_DEPART;
    const slapProgress = isHighFiveWindow
      ? Math.pow(Math.sin(((t - T_ARRIVE) / (T_DEPART - T_ARRIVE)) * Math.PI), 0.65)
      : 0;
    const isHappySlap = t >= T_SLAP_PEAK - 0.06 && t <= T_DEPART + 0.02;

    if (inAlpha > 0.01) {
      if (inWalking) {
        this.drawSideWalkActor(
          ctx,
          incoming,
          inX,
          inHopY,
          baseOpacity * inAlpha,
          walkFrameIdx,
        );
      } else {
        this.drawHandoffCatActor(ctx, incoming, {
          offsetX: inX,
          offsetY: inHopY,
          alpha: baseOpacity * inAlpha,
          skew: inLean,
          headTiltRad: inHeadTilt,
          faceMode: isHappySlap ? 'happy' : 'idle',
          gazeX: t < T_OUT_GONE ? 0.88 : 0.5,
          gazeY: 0.45,
          hideLeftLeg: false,
          hideRightLeg: isHighFiveWindow,
          hipY: inHipY,
          pivotX: inCenterX,
        });
      }
    }

    if (outAlpha > 0.01) {
      if (outWalking) {
        this.drawSideWalkActor(
          ctx,
          outgoing,
          outX,
          outHopY,
          baseOpacity * outAlpha,
          walkFrameIdx,
        );
      } else {
        this.drawHandoffCatActor(ctx, outgoing, {
          offsetX: outX,
          offsetY: outHopY,
          alpha: baseOpacity * outAlpha,
          skew: outLean,
          headTiltRad: outHeadTilt,
          faceMode: isHappySlap ? 'happy' : 'idle',
          gazeX: 0.16,
          gazeY: 0.45,
          hideLeftLeg: isHighFiveWindow,
          hideRightLeg: false,
          hipY: outHipY,
          pivotX: outCenterX,
        });
      }
    }

    ctx.save();
    ctx.globalAlpha = baseOpacity;
    if (layers.mousePad) {
      this.drawLayer(ctx, incoming.images, layers.mousePad, inManifest.canvas);
    }
    if (layers.keyboard) {
      this.drawLayer(ctx, incoming.images, layers.keyboard, inManifest.canvas);
    }
    this.drawRestingMouse(ctx, incoming);
    ctx.restore();

    if (slapProgress > 0.02) {
      const meetY = 104;
      const spread = (1 - slapProgress) * 34;
      const liftY = (1 - slapProgress) * 44;

      const inArm = inManifest.mouseTrack.armAnchor;
      if (inArm) {
        this.drawTaperedForeleg(
          ctx,
          { ...inArm, armWidth: 21 },
          inCenterX + inX + 26,
          164 + inHopY,
          meetX - 7 - spread,
          meetY + liftY,
          false,
          { curveBend: 14, showToeBeans: true },
        );
      }

      const outArm = outManifest.mouseTrack.armAnchor;
      if (outArm) {
        this.drawTaperedForeleg(
          ctx,
          { ...outArm, armWidth: 21 },
          outCenterX + outX - 26,
          164 + outHopY,
          meetX + 7 + spread,
          meetY + liftY,
          false,
          { curveBend: -14, showToeBeans: true },
        );
      }
    }

    if (t >= T_SLAP_PEAK - 0.04 && t <= T_DEPART + 0.04) {
      const burstT =
        (t - (T_SLAP_PEAK - 0.04)) / (T_DEPART + 0.04 - (T_SLAP_PEAK - 0.04));
      this.drawHighFiveBurst(ctx, meetX, 98, burstT, baseOpacity);
    }
  }

  private drawSideWalkActor(
    ctx: CanvasRenderingContext2D,
    assets: LoadedCatAssets,
    offsetX: number,
    offsetY: number,
    alpha: number,
    frameIdx: number,
  ): void {
    const { manifest, images } = {
      manifest: assets.cat.manifest,
      images: assets.images,
    };
    const layerKey =
      frameIdx === 0
        ? manifest.layers.walk1
        : (manifest.layers.walk2 ?? manifest.layers.walk1);
    if (!layerKey) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(offsetX, offsetY);
    this.drawLayer(ctx, images, layerKey, manifest.canvas);
    ctx.restore();
  }

  private drawHandoffCatActor(
    ctx: CanvasRenderingContext2D,
    assets: LoadedCatAssets,
    params: {
      offsetX: number;
      offsetY: number;
      alpha: number;
      skew: number;
      headTiltRad: number;
      faceMode: 'idle' | 'happy';
      gazeX: number;
      gazeY: number;
      hideLeftLeg: boolean;
      hideRightLeg: boolean;
      hipY: number;
      pivotX: number;
    },
  ): void {
    const { manifest, images } = {
      manifest: assets.cat.manifest,
      images: assets.images,
    };
    const { layers, headTrack } = manifest;

    ctx.save();
    ctx.globalAlpha = params.alpha;
    ctx.translate(params.offsetX, params.offsetY);

    if (manifest.tailAnchor) {
      this.drawAnimatedTail(
        ctx,
        manifest.tailAnchor,
        { isImpatient: false, isPetting: false },
        performance.now(),
        params.hipY,
        params.skew,
        0,
      );
    }

    ctx.save();
    ctx.translate(params.pivotX, params.hipY);
    ctx.transform(1, 0, params.skew, 1, 0, 0);
    ctx.translate(-params.pivotX, -params.hipY);
    this.drawLayer(ctx, images, layers.base, manifest.canvas);
    if (!params.hideLeftLeg) {
      this.drawLayer(ctx, images, layers.pawLeftUp, manifest.canvas);
    }
    if (!params.hideRightLeg) {
      this.drawLayer(ctx, images, layers.pawRightUp, manifest.canvas);
    }
    ctx.restore();

    const faceKey =
      params.faceMode === 'happy' ? layers.faceBlink : layers.faceIdle;
    const eyesOpen = faceKey === layers.faceIdle;

    if (layers.head && headTrack) {
      const neckOffsetX = (headTrack.pivotY - params.hipY) * params.skew;
      ctx.save();
      ctx.translate(headTrack.pivotX + neckOffsetX, headTrack.pivotY);
      ctx.rotate(params.headTiltRad);
      ctx.translate(-headTrack.pivotX, -headTrack.pivotY);

      this.drawLayer(ctx, images, layers.head, manifest.canvas);
      this.drawLayer(ctx, images, faceKey, manifest.canvas);

      if (eyesOpen && layers.pupils) {
        const ex = (params.gazeX - 0.5) * 2 * headTrack.eyeRangeX;
        const ey = (params.gazeY - 0.5) * 2 * headTrack.eyeRangeY;
        ctx.save();
        ctx.translate(ex, ey);
        this.drawLayer(ctx, images, layers.pupils, manifest.canvas);
        ctx.restore();
      }
      if (eyesOpen && layers.faceOverlay) {
        this.drawLayer(ctx, images, layers.faceOverlay, manifest.canvas);
      }
      ctx.restore();
    } else {
      if (layers.head) {
        this.drawLayer(ctx, images, layers.head, manifest.canvas);
      }
      this.drawLayer(ctx, images, faceKey, manifest.canvas);
      if (eyesOpen && layers.pupils) {
        this.drawLayer(ctx, images, layers.pupils, manifest.canvas);
      }
      if (eyesOpen && layers.faceOverlay) {
        this.drawLayer(ctx, images, layers.faceOverlay, manifest.canvas);
      }
    }

    ctx.restore();
  }

  private drawHighFiveBurst(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    progress: number,
    baseOpacity: number,
  ): void {
    const t = Math.min(1, Math.max(0, progress));
    const alpha = Math.sin(t * Math.PI) * baseOpacity * 0.9;
    const radius = 8 + easeOutCubic(t) * 18;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);

    const rays = 6;
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2 - Math.PI / 6;
      const inner = radius * 0.58;
      const outer = radius * 1.12;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
      ctx.strokeStyle = i % 2 === 0 ? '#FF8E6E' : '#FFD166';
      ctx.lineWidth = 2.4 * (1 - t * 0.35);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    const starY = -12 - t * 14;
    ctx.fillStyle = '#FF7D9C';
    ctx.beginPath();
    ctx.moveTo(0, starY - 5);
    ctx.lineTo(1.8, starY - 1.8);
    ctx.lineTo(5, starY);
    ctx.lineTo(1.8, starY + 1.8);
    ctx.lineTo(0, starY + 5);
    ctx.lineTo(-1.8, starY + 1.8);
    ctx.lineTo(-5, starY);
    ctx.lineTo(-1.8, starY - 1.8);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawViewerKeyboardPaw(
    ctx: CanvasRenderingContext2D,
    assets: LoadedCatAssets,
    side: 'left' | 'right',
    isDown: boolean,
    target: KeyTargetPosition | null,
    pivotX: number,
    hipY: number,
    skew: number,
    scaleX: number,
    scaleY: number,
    pawBobY: number,
  ): void {
    const { manifest } = assets.cat;
    const { images } = assets;
    const { layers } = manifest;
    if (
      isDown &&
      target &&
      manifest.keyboardArea &&
      manifest.mouseTrack.armAnchor
    ) {
      this.drawKeyboardReachingPaw(
        ctx,
        manifest.keyboardArea,
        manifest.mouseTrack.armAnchor,
        side,
        target,
        hipY,
        skew,
        pawBobY,
      );
      return;
    }
    const pawUp = side === 'left' ? layers.pawLeftUp : layers.pawRightUp;
    const pawDown = side === 'left' ? layers.pawLeftDown : layers.pawRightDown;
    this.drawLeanedLayer(
      ctx,
      images,
      isDown ? pawDown : pawUp,
      manifest.canvas,
      pivotX,
      hipY,
      skew,
      scaleX,
      scaleY,
      pawBobY,
    );
  }

  private drawKeyboardReachingPaw(
    ctx: CanvasRenderingContext2D,
    kb: KeyboardAreaSpec,
    armStyle: MouseArmAnchor,
    viewerSide: 'left' | 'right',
    target: KeyTargetPosition,
    hipY: number,
    skew: number,
    pawBobY: number,
  ): void {
    const rowLeftX = lerp(kb.topLeftX, kb.bottomLeftX, target.row);
    const rowRightX = lerp(kb.topRightX, kb.bottomRightX, target.row);
    const keyX = lerp(rowLeftX, rowRightX, target.col);
    const keyY = lerp(kb.topY, kb.bottomY, target.row);

    ctx.save();
    ctx.fillStyle = withAlpha(kb.highlightColor, 0.55);
    ctx.beginPath();
    ctx.roundRect(keyX - 9, keyY - 5, 18, 10, 3);
    ctx.fill();
    ctx.restore();

    const baseShoulderX =
      viewerSide === 'left'
        ? kb.viewerLeftShoulderX
        : kb.viewerRightShoulderX;
    const baseShoulderY =
      (viewerSide === 'left'
        ? kb.viewerLeftShoulderY
        : kb.viewerRightShoulderY) + pawBobY;
    const shoulderX = baseShoulderX + (baseShoulderY - hipY) * skew;

    this.drawTaperedForeleg(
      ctx,
      { ...armStyle, armWidth: 21 },
      shoulderX,
      baseShoulderY,
      keyX,
      keyY - 8,
      false,
      { curveBend: viewerSide === 'left' ? 7 : -7 },
    );
  }

  private drawLeanedLayer(
    ctx: CanvasRenderingContext2D,
    images: Map<string, HTMLImageElement>,
    relPath: string,
    canvasSize: { width: number; height: number },
    pivotX: number,
    hipY: number,
    skew: number,
    scaleX: number,
    scaleY: number,
    bobY: number,
  ): void {
    ctx.save();
    ctx.translate(pivotX, hipY);
    ctx.scale(scaleX, scaleY);
    ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.translate(-pivotX, -hipY + bobY);
    this.drawLayer(ctx, images, relPath, canvasSize);
    ctx.restore();
  }

  private pickFaceLayer(
    activity: ActivitySnapshot,
    layers: LoadedCatAssets['cat']['manifest']['layers'],
  ): string {
    if (activity.isPoked) return layers.facePoke;
    if (activity.isPetting) return layers.faceBlink;
    if (
      activity.activityState === 'sleeping' ||
      activity.idleAction === 'nap_nod'
    ) {
      return layers.faceSleeping;
    }
    if (
      activity.isBlinking ||
      activity.idleAction === 'stretch' ||
      activity.idleAction === 'groom'
    ) {
      return layers.faceBlink;
    }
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
    const { width: drawW, height: drawH } = resolveMouseLayerSize(
      bodyImg,
      mouseTrack,
    );
    ctx.save();
    ctx.translate(mouseTrack.originX, mouseTrack.originY);
    ctx.drawImage(bodyImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  private drawTrackedMousePaw(
    ctx: CanvasRenderingContext2D,
    assets: LoadedCatAssets,
    pressed: boolean,
    hipY: number,
    skew: number,
    bobY: number,
  ): void {
    const { layers, mouseTrack } = assets.cat.manifest;
    const dx = (this.smoothMouseX - 0.5) * 2 * mouseTrack.rangeX;
    const dy = (this.smoothMouseY - 0.5) * 2 * mouseTrack.rangeY;
    const tiltRad =
      (((this.smoothMouseX - 0.5) * 2 * mouseTrack.maxTiltDeg) * Math.PI) /
      180;
    const targetX = mouseTrack.originX + dx;
    const targetY = mouseTrack.originY + dy;

    const bodyKey = pressed
      ? (layers.mouseBodyClick ?? layers.mouseBody)
      : layers.mouseBody;
    if (bodyKey) {
      const bodyImg = assets.images.get(bodyKey);
      if (bodyImg) {
        const { width: drawW, height: drawH } = resolveMouseLayerSize(
          bodyImg,
          mouseTrack,
        );
        ctx.save();
        ctx.translate(targetX, targetY);
        ctx.rotate(tiltRad);
        ctx.drawImage(bodyImg, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }
    }

    if (mouseTrack.armAnchor) {
      const arm = mouseTrack.armAnchor;
      const shoulderY = arm.shoulderY + bobY;
      const shoulderX = arm.shoulderX + (shoulderY - hipY) * skew;
      const pawX = targetX + arm.wristOffsetX;
      const pawY = targetY + arm.wristOffsetY + (pressed ? 2 : 0);
      const isLeft = (mouseTrack.side ?? 'right') === 'left';

      this.drawTaperedForeleg(
        ctx,
        arm,
        shoulderX,
        shoulderY,
        pawX,
        pawY,
        pressed,
        { curveBend: isLeft ? 13 : -13 },
      );
    } else {
      const pawKey = pressed ? layers.mousePawClick : layers.mousePaw;
      const pawImg = assets.images.get(pawKey);
      if (pawImg) {
        const { width: pawW, height: pawH } = resolveMouseLayerSize(
          pawImg,
          mouseTrack,
        );
        ctx.save();
        ctx.translate(targetX, targetY);
        ctx.rotate(tiltRad);
        ctx.drawImage(pawImg, -pawW / 2, -pawH / 2, pawW, pawH);
        ctx.restore();
      }
    }
  }

  private drawTaperedForeleg(
    ctx: CanvasRenderingContext2D,
    arm: MouseArmAnchor,
    sx: number,
    sy: number,
    px: number,
    py: number,
    pressed: boolean,
    opts: { curveBend?: number; showToeBeans?: boolean } = {},
  ): void {
    const vx = px - sx;
    const vy = py - sy;
    const len = Math.max(1, Math.hypot(vx, vy));
    const ux = vx / len;
    const uy = vy / len;
    const nx = -uy;
    const ny = ux;

    const rShoulder = arm.armWidth * 0.64;
    const rElbow = arm.armWidth * 0.48;
    const rWrist = arm.armWidth * 0.4;
    const rPawBulb = arm.armWidth * 0.56;

    const bend = opts.curveBend ?? 7;
    const elbowX = sx + vx * 0.46 + nx * bend;
    const elbowY = sy + vy * 0.46 + ny * bend;

    const wristDist = Math.max(8, len - rPawBulb * 0.9);
    const wx = sx + ux * wristDist + nx * (bend * 0.28);
    const wy = sy + uy * wristDist + ny * (bend * 0.28);

    const sLeftX = sx + nx * rShoulder;
    const sLeftY = sy + ny * rShoulder;
    const sRightX = sx - nx * rShoulder;
    const sRightY = sy - ny * rShoulder;

    const eLeftX = elbowX + nx * rElbow;
    const eLeftY = elbowY + ny * rElbow;
    const eRightX = elbowX - nx * rElbow;
    const eRightY = elbowY - ny * rElbow;

    const wLeftX = wx + nx * rWrist;
    const wLeftY = wy + ny * rWrist;
    const wRightX = wx - nx * rWrist;
    const wRightY = wy - ny * rWrist;

    const pawCx = px + ux * (rPawBulb * 0.15);
    const pawCy = py + uy * (rPawBulb * 0.15);
    const pLeftX = pawCx + nx * rPawBulb;
    const pLeftY = pawCy + ny * rPawBulb;
    const pRightX = pawCx - nx * rPawBulb;
    const pRightY = pawCy - ny * rPawBulb;
    const tipX = pawCx + ux * (rPawBulb * 1.12);
    const tipY = pawCy + uy * (rPawBulb * 1.12);

    ctx.save();

    const fillGrad = ctx.createLinearGradient(sx, sy, tipX, tipY);
    fillGrad.addColorStop(0, arm.furColor);
    fillGrad.addColorStop(0.5, arm.furColor);
    fillGrad.addColorStop(1, arm.tipColor ?? arm.furColor);

    const buildLimbPath = (closeAtShoulder: boolean) => {
      ctx.beginPath();
      ctx.moveTo(sLeftX, sLeftY);
      ctx.quadraticCurveTo(eLeftX, eLeftY, wLeftX, wLeftY);
      ctx.quadraticCurveTo(
        pLeftX,
        pLeftY,
        tipX + nx * rPawBulb * 0.42,
        tipY + ny * rPawBulb * 0.42,
      );
      ctx.quadraticCurveTo(
        tipX + ux * 1.5,
        tipY + uy * 1.5,
        tipX - nx * rPawBulb * 0.42,
        tipY - ny * rPawBulb * 0.42,
      );
      ctx.quadraticCurveTo(pRightX, pRightY, wRightX, wRightY);
      ctx.quadraticCurveTo(eRightX, eRightY, sRightX, sRightY);
      if (closeAtShoulder) {
        ctx.arc(
          sx,
          sy,
          rShoulder,
          Math.atan2(sRightY - sy, sRightX - sx),
          Math.atan2(sLeftY - sy, sLeftX - sx),
          true,
        );
        ctx.closePath();
      }
    };

    buildLimbPath(true);
    ctx.fillStyle = fillGrad;
    ctx.fill();

    const strokeGrad = ctx.createLinearGradient(sx, sy, tipX, tipY);
    strokeGrad.addColorStop(0, withAlpha(arm.outlineColor, 0));
    strokeGrad.addColorStop(0.18, withAlpha(arm.outlineColor, 0.35));
    strokeGrad.addColorStop(0.4, arm.outlineColor);
    strokeGrad.addColorStop(1, arm.outlineColor);

    buildLimbPath(false);
    ctx.strokeStyle = strokeGrad;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    if (opts.showToeBeans) {
      ctx.fillStyle = '#F79FB0';
      ctx.beginPath();
      ctx.arc(
        pawCx + ux * 1.2,
        pawCy + uy * 1.2,
        rPawBulb * 0.34,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      for (const offset of [-0.46, 0, 0.46]) {
        const bx = pawCx + ux * (rPawBulb * 0.64) + nx * (rPawBulb * offset);
        const by = pawCy + uy * (rPawBulb * 0.64) + ny * (rPawBulb * offset);
        ctx.beginPath();
        ctx.arc(bx, by, rPawBulb * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = withAlpha(arm.outlineColor, 0.65);
      ctx.lineWidth = 1.45;
      ctx.lineCap = 'round';
      for (const side of [-0.34, 0.34]) {
        const toeStartX =
          pawCx + ux * (rPawBulb * 0.56) + nx * (rPawBulb * side);
        const toeStartY =
          pawCy + uy * (rPawBulb * 0.56) + ny * (rPawBulb * side);
        const toeEndX = tipX - ux * 1.2 + nx * (rPawBulb * side * 0.85);
        const toeEndY = tipY - uy * 1.2 + ny * (rPawBulb * side * 0.85);
        ctx.beginPath();
        ctx.moveTo(toeStartX, toeStartY);
        ctx.lineTo(toeEndX, toeEndY);
        ctx.stroke();
      }
    }

    if (pressed) {
      ctx.beginPath();
      ctx.moveTo(px - 14, py - 12);
      ctx.lineTo(px - 21, py - 18);
      ctx.moveTo(px - 4, py - 16);
      ctx.lineTo(px - 5, py - 24);
      ctx.moveTo(px + 6, py - 14);
      ctx.lineTo(px + 12, py - 21);
      ctx.strokeStyle = '#F0AE4A';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawYarnBallPlay(
    ctx: CanvasRenderingContext2D,
    assets: LoadedCatAssets,
    progress: number,
    pawBobY: number,
  ): void {
    const { manifest, images } = {
      manifest: assets.cat.manifest,
      images: assets.images,
    };
    const arm = manifest.mouseTrack.armAnchor;
    if (!arm) return;

    const centerX = manifest.headTrack?.pivotX ?? manifest.canvas.width * 0.53;
    const wave = Math.sin(progress * Math.PI * 3.5);
    const ballX = centerX + wave * 76;
    const bounceY = Math.abs(Math.cos(progress * Math.PI * 7)) * 10;
    const ballY = 252 - bounceY;
    const fade =
      progress < 0.1
        ? progress / 0.1
        : progress > 0.88
          ? (1 - progress) / 0.12
          : 1;

    if (wave <= 0) {
      this.drawTaperedForeleg(
        ctx,
        { ...arm, armWidth: 21 },
        centerX - 24,
        168 + pawBobY,
        ballX + 4,
        ballY - 12,
        false,
        { curveBend: 9 },
      );
      this.drawLayer(ctx, images, manifest.layers.pawRightUp, manifest.canvas);
    } else {
      this.drawLayer(ctx, images, manifest.layers.pawLeftUp, manifest.canvas);
      this.drawTaperedForeleg(
        ctx,
        { ...arm, armWidth: 21 },
        centerX + 24,
        168 + pawBobY,
        ballX - 4,
        ballY - 12,
        false,
        { curveBend: -9 },
      );
    }

    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(ballX, ballY);
    ctx.rotate(wave * 2.4);

    ctx.fillStyle = 'rgba(42, 32, 27, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 14 + bounceY * 0.5, 13, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FF8FA8';
    ctx.strokeStyle = arm.outlineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#FFD1DC';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-2, -1, 8, -0.5, 2.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(3, 2, 7.5, 2.5, 5.1);
    ctx.stroke();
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
      const phase = (now * 0.00055 + i / labels.length) % 1;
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

  private drawPettingEffects(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    baseY: number,
    now: number,
  ): void {
    const offsets = [-44, 48, 22];
    const colors = ['#FF7D9C', '#FFA5B8', '#FFB76B'];

    ctx.save();
    for (let i = 0; i < offsets.length; i++) {
      const phase = (now * 0.00085 + i / offsets.length) % 1;
      const x = centerX + offsets[i] + Math.sin(phase * Math.PI * 2 + i) * 7;
      const y = baseY - phase * 42;
      const alpha = Math.sin(phase * Math.PI);
      const s = 0.65 + phase * 0.4;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.bezierCurveTo(-8, -2, -8, -10, -2, -10);
      ctx.bezierCurveTo(0, -10, 0, -7, 0, -7);
      ctx.bezierCurveTo(0, -7, 0, -10, 2, -10);
      ctx.bezierCurveTo(8, -10, 8, -2, 0, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const waveAlpha = 0.48 + Math.sin(now * 0.014) * 0.25;
    ctx.globalAlpha = waveAlpha;
    ctx.strokeStyle = '#FF8FA8';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(centerX - 60, baseY + 42, 7, Math.PI * 0.72, Math.PI * 1.28);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(centerX + 60, baseY + 42, 7, -Math.PI * 0.28, Math.PI * 0.28);
    ctx.stroke();

    const textFloat = Math.sin(now * 0.005) * 3;
    ctx.font = '700 12px "SF Pro Rounded", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeText('呼噜~', centerX + 68, baseY + 12 + textFloat);
    ctx.fillStyle = '#E06B88';
    ctx.fillText('呼噜~', centerX + 68, baseY + 12 + textFloat);
    ctx.restore();
  }

  private drawAnimatedTail(
    ctx: CanvasRenderingContext2D,
    tail: TailAnchorSpec,
    mood: Pick<ActivitySnapshot, 'isImpatient' | 'isPetting'>,
    now: number,
    hipY: number,
    skew: number,
    bobY: number,
  ): void {
    const baseY = tail.baseY + bobY;
    const baseX = tail.baseX + (baseY - hipY) * skew;

    const swaySpeed = mood.isImpatient ? 0.014 : mood.isPetting ? 0.006 : 0.0024;
    const swayAmp = mood.isImpatient ? 9 : mood.isPetting ? 7 : 4.5;
    const swayY = Math.sin(now * swaySpeed) * swayAmp;

    const k = this.smoothTailStrike;
    const tipX = lerp(tail.restTipX, tail.strikeTipX, k);
    const tipY = lerp(tail.restTipY + swayY, tail.strikeTipY, k);
    const ctrlX = lerp(baseX + 36, tail.strikeTipX + 26, k);
    const ctrlY = lerp(baseY - 4, tail.restTipY - 12, k);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
    ctx.strokeStyle = tail.outlineColor;
    ctx.lineWidth = tail.width + 3.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
    ctx.strokeStyle = tail.furColor;
    ctx.lineWidth = tail.width;
    ctx.stroke();

    if (tail.hasTabbyStripes && tail.stripeColor) {
      ctx.strokeStyle = tail.stripeColor;
      ctx.lineWidth = 3.2;
      for (const s of [0.35, 0.58, 0.8]) {
        const mt = 1 - s;
        const sx = mt * mt * baseX + 2 * mt * s * ctrlX + s * s * tipX;
        const sy = mt * mt * baseY + 2 * mt * s * ctrlY + s * s * tipY;
        ctx.beginPath();
        ctx.moveTo(sx - 2, sy - 4);
        ctx.lineTo(sx + 2, sy + 4);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawTailStrikeSpark(
    ctx: CanvasRenderingContext2D,
    tail: TailAnchorSpec,
  ): void {
    ctx.save();
    ctx.strokeStyle = '#FF9E6D';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tail.strikeTipX + 12, tail.strikeTipY - 6);
    ctx.lineTo(tail.strikeTipX + 19, tail.strikeTipY - 11);
    ctx.moveTo(tail.strikeTipX + 14, tail.strikeTipY + 3);
    ctx.lineTo(tail.strikeTipX + 21, tail.strikeTipY + 5);
    ctx.stroke();
    ctx.restore();
  }

  private drawLayer(
    ctx: CanvasRenderingContext2D,
    images: Map<string, HTMLImageElement>,
    relPath: string,
    canvasSize: { width: number; height: number },
  ): void {
    const img = images.get(relPath);
    if (!img) return;
    ctx.drawImage(img, 0, 0, canvasSize.width, canvasSize.height);
  }
}

function expAlpha(ratePerSec: number, dtSec: number): number {
  return 1 - Math.exp(-ratePerSec * dtSec);
}

function resolveMouseLayerSize(
  img: HTMLImageElement,
  mouseTrack: LoadedCatAssets['cat']['manifest']['mouseTrack'],
): { width: number; height: number } {
  return {
    width: mouseTrack.layerWidth ?? (img.naturalWidth || img.width),
    height: mouseTrack.layerHeight ?? (img.naturalHeight || img.height),
  };
}

function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function easeInOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
