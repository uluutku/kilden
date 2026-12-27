/**
 * Moves and draws the dots shown while a job runs. It uses a plain 2D canvas, so it keeps moving
 * while the graphics card is busy.
 */
import { isMotionReduced } from '../lib/motion.ts';
import { CLOUD_SIZE, clayBall, DOT_COUNT, emptyShape, type Shape } from './shapes.ts';

/** ball: waiting. drawing: the picture as it appears, facing the viewer. solid: a turning volume. */
export type CloudMode = 'ball' | 'drawing' | 'solid';

const MIN_FRAME_MS = 14;
const FRAME_MS = 16;
const TURN_SPEED: Record<CloudMode, number> = { ball: 0.008, drawing: 0, solid: 0.013 };
/** How far the dots stray from their place at the start of a stage. */
const LOOSENESS: Record<CloudMode, number> = { ball: 0, drawing: 0.05, solid: 0.06 };
const TILT = 0.22;
const CAMERA_DISTANCE = 3;

/** Moves one value part of the way to its goal. */
function approach(values: Float32Array, index: number, goal: number, share: number): void {
  const current = values[index] as number;
  values[index] = current + (goal - current) * share;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export class ParticleCloud {
  /** Progress of the stage, 0 to 1. The dots settle as it grows. */
  progress = 0;

  private mode: CloudMode = 'ball';
  private readonly ball = clayBall();
  private target: Shape = this.ball;
  /** The drawing itself, which fades in over the dots. */
  private overlay: HTMLCanvasElement | null = null;
  private overlayOpacity = 0;

  private readonly dots = emptyShape();
  private readonly colors = new Float32Array(DOT_COUNT * 3);
  private readonly jitter = Float32Array.from({ length: DOT_COUNT * 3 }, () => Math.random() - 0.5);
  private angle = 0;
  private tilt = 0;

  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;
  private animationFrame = 0;
  private lastFrame = 0;

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser has no 2D canvas');
    this.canvas = canvas;
    this.context = context;
    // The dots fly in from outside.
    for (const axis of ['x', 'y', 'z'] as const) {
      this.dots[axis].set(this.ball[axis].map(value => value * 2.4));
    }
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.animationFrame = requestAnimationFrame(this.tick);
  }

  destroy(): void {
    cancelAnimationFrame(this.animationFrame);
    this.resizeObserver.disconnect();
  }

  showBall(): void {
    this.show('ball', this.ball);
  }

  showDrawing(shape: Shape, overlay: HTMLCanvasElement): void {
    this.show('drawing', shape, overlay);
  }

  showSolid(shape: Shape): void {
    this.show('solid', shape);
  }

  private show(mode: CloudMode, target: Shape, overlay: HTMLCanvasElement | null = null): void {
    this.mode = mode;
    this.target = target;
    this.overlay = overlay;
  }

  private resize(): void {
    const { width, height } = this.canvas.getBoundingClientRect();
    const density = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(width * density));
    this.canvas.height = Math.max(1, Math.round(height * density));
  }

  private readonly tick = (time: number): void => {
    this.animationFrame = requestAnimationFrame(this.tick);
    const elapsed = time - this.lastFrame;
    if (elapsed < MIN_FRAME_MS) return;
    this.lastFrame = time;
    const steps = Math.min(60, elapsed) / FRAME_MS;
    this.moveCamera(steps);
    this.moveDots(time, steps);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawOverlay();
    this.drawDots(time);
  };

  private moveCamera(steps: number): void {
    const isDrawing = this.mode === 'drawing';
    if (isDrawing) {
      // Turn back to the front, the short way round.
      this.angle = Math.atan2(Math.sin(this.angle), Math.cos(this.angle)) * 0.94 ** steps;
    } else if (!isMotionReduced()) {
      this.angle += TURN_SPEED[this.mode] * steps;
    }
    this.tilt += ((isDrawing ? 0 : TILT) - this.tilt) * 0.05 * steps;
    const opacity = isDrawing && this.overlay ? clamp01((this.progress - 0.3) / 0.45) : 0;
    this.overlayOpacity += (opacity - this.overlayOpacity) * 0.06 * steps;
  }

  private moveDots(time: number, steps: number): void {
    const { dots, target, colors, jitter } = this;
    const isStill = isMotionReduced();
    const speed = isStill ? 1 : 1 - 0.93 ** steps;
    const looseness = isStill ? 0 : (1 - this.progress) * LOOSENESS[this.mode];
    const isKneaded = this.mode === 'ball' && !isStill;
    for (let i = 0; i < DOT_COUNT; i++) {
      const x = target.x[i] as number;
      const y = target.y[i] as number;
      const z = target.z[i] as number;
      const swell = isKneaded
        ? 1 + 0.13 * Math.sin(y * 7 + time / 620) * Math.cos(x * 6 - time / 810)
        : 1;
      const strayX = (jitter[i] as number) * looseness;
      const strayY = (jitter[i + DOT_COUNT] as number) * looseness;
      const strayZ = (jitter[i + DOT_COUNT * 2] as number) * looseness;
      approach(dots.x, i, x * swell + strayX, speed);
      approach(dots.y, i, y * swell + strayY, speed);
      approach(dots.z, i, z * swell + strayZ, speed);
      for (let channel = i * 3; channel < i * 3 + 3; channel++) {
        approach(colors, channel, target.colors[channel] as number, speed);
      }
    }
  }

  private drawOverlay(): void {
    const { overlay, context, canvas } = this;
    if (!overlay || this.overlayOpacity <= 0.01) return;
    const radius = Math.min(canvas.width, canvas.height) / 2;
    const scale = (radius * CLOUD_SIZE) / Math.max(overlay.width, overlay.height);
    const width = overlay.width * scale;
    const height = overlay.height * scale;
    context.globalAlpha = this.overlayOpacity;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      overlay,
      (canvas.width - width) / 2,
      (canvas.height - height) / 2,
      width,
      height,
    );
  }

  private drawDots(time: number): void {
    const { context, canvas, dots, colors } = this;
    const opacity = 1 - this.overlayOpacity * 1.05;
    if (opacity < 0.02) return;
    context.globalAlpha = opacity;

    const isDrawing = this.mode === 'drawing';
    const sway = isDrawing && !isMotionReduced() ? Math.sin(time / 1400) * 0.1 : 0;
    const cosAngle = Math.cos(this.angle + sway);
    const sinAngle = Math.sin(this.angle + sway);
    const cosTilt = Math.cos(this.tilt);
    const sinTilt = Math.sin(this.tilt);
    const radius = Math.min(canvas.width, canvas.height) / 2;
    const dotSize = Math.max(1.5, radius / (isDrawing ? 62 : 88));

    // The far half first, so that the near half covers it.
    for (const isNearHalf of [false, true]) {
      for (let i = 0; i < DOT_COUNT; i++) {
        const x = dots.x[i] as number;
        const y = dots.y[i] as number;
        const z = dots.z[i] as number;
        const turnedZ = z * cosAngle - x * sinAngle;
        if (turnedZ >= 0 !== isNearHalf) continue;
        const turnedX = x * cosAngle + z * sinAngle;
        const tiltedY = y * cosTilt - turnedZ * sinTilt;
        const tiltedZ = y * sinTilt + turnedZ * cosTilt;
        const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE - tiltedZ);
        const light = isDrawing ? 1 : 0.62 + 0.38 * clamp01(tiltedZ * 1.4 + 0.5);
        const size = dotSize * perspective;
        const red = Math.floor((colors[i * 3] as number) * light);
        const green = Math.floor((colors[i * 3 + 1] as number) * light);
        const blue = Math.floor((colors[i * 3 + 2] as number) * light);
        context.fillStyle = `rgb(${red},${green},${blue})`;
        context.fillRect(
          canvas.width / 2 + turnedX * perspective * radius - size / 2,
          canvas.height / 2 - tiltedY * perspective * radius - size / 2,
          size,
          size,
        );
      }
    }
    context.globalAlpha = 1;
  }
}
