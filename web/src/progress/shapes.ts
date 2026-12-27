/** Turns pictures into clouds of colored dots, which ParticleCloud moves and draws. */
export const DOT_COUNT = 5200;

const BALL_RADIUS = 0.56;
const GOLDEN_ANGLE = 2.399963;
const GOLDEN_RATIO = 0.6180339887;
/** The cloud is this wide in a view that goes from -1 to 1. */
export const CLOUD_SIZE = 1.72;
/** Alpha from which a pixel belongs to the object. */
const SOLID_ALPHA = 90;
/** How far a pixel may differ from the corners and still count as background, over all channels. */
const BACKGROUND_TOLERANCE = 62;

export interface Shape {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** Red, green and blue of each dot, one after the other. */
  colors: Uint8Array;
}

export const emptyShape = (): Shape => ({
  x: new Float32Array(DOT_COUNT),
  y: new Float32Array(DOT_COUNT),
  z: new Float32Array(DOT_COUNT),
  colors: new Uint8Array(DOT_COUNT * 3),
});

/** A ball of grey clay, shown while there is nothing to see yet. */
export function clayBall(): Shape {
  const shape = emptyShape();
  for (let i = 0; i < DOT_COUNT; i++) {
    const height = 1 - (2 * (i + 0.5)) / DOT_COUNT;
    const radius = Math.sqrt(1 - height * height);
    const angle = i * GOLDEN_ANGLE;
    const grey = 150 + ((i * 7) % 90);
    shape.x[i] = Math.cos(angle) * radius * BALL_RADIUS;
    shape.y[i] = height * BALL_RADIUS;
    shape.z[i] = Math.sin(angle) * radius * BALL_RADIUS;
    shape.colors.set([grey, grey, grey], i * 3);
  }
  return shape;
}

/** Lays the dots out like the picture, on a flat plane. */
export const flatShape = (picture: ImageData): Shape => sampleShape(picture, false);

/** Inflates the silhouette of the picture into a volume that also has a back. */
export const solidShape = (picture: ImageData): Shape => sampleShape(picture, true);

function sampleShape(picture: ImageData, isSolid: boolean): Shape {
  const { width, height, data } = picture;
  const pixels = findSolidPixels(picture);
  if (!pixels.length) return clayBall();
  const shape = emptyShape();
  const scale = CLOUD_SIZE / Math.max(width, height);
  // When there are fewer pixels than dots, a flat picture uses each of them in turn.
  const isScattered = isSolid || pixels.length > DOT_COUNT;
  for (let i = 0; i < DOT_COUNT; i++) {
    const index = isScattered
      ? Math.floor(((i * GOLDEN_RATIO) % 1) * pixels.length)
      : i % pixels.length;
    const pixel = pixels[index] as SolidPixel;
    const isBack = isSolid && i % 5 < 2;
    const light = isBack ? 0.5 : 1;
    shape.x[i] = (pixel.x - width / 2) * scale;
    shape.y[i] = (height / 2 - pixel.y) * scale;
    shape.z[i] = isSolid ? (isBack ? -pixel.depth : pixel.depth) * scale : 0;
    for (let channel = 0; channel < 3; channel++) {
      shape.colors[i * 3 + channel] = (data[pixel.offset + channel] ?? 0) * light;
    }
  }
  return shape;
}

interface SolidPixel {
  x: number;
  y: number;
  /** Half the thickness here, as if every row of the object were round. */
  depth: number;
  /** Position in the pixel data. */
  offset: number;
}

function findSolidPixels({ width, height, data }: ImageData): SolidPixel[] {
  const pixels: SolidPixel[] = [];
  const isSolid = (x: number, y: number) => (data[(y * width + x) * 4 + 3] ?? 0) >= SOLID_ALPHA;
  for (let y = 0; y < height; y++) {
    let end = 0;
    while (end < width) {
      let start = end;
      while (start < width && !isSolid(start, y)) start++;
      end = start;
      while (end < width && isSolid(end, y)) end++;
      const middle = (start + end - 1) / 2;
      const radius = Math.max(1, (end - start) / 2);
      for (let x = start; x < end; x++) {
        const across = (x - middle) / radius;
        const depth = Math.sqrt(Math.max(0, 1 - across * across)) * Math.min(radius, width * 0.22);
        pixels.push({ x, y, depth, offset: (y * width + x) * 4 });
      }
    }
  }
  return pixels;
}

/**
 * Makes the plain background transparent, starting from the edges. While the image model draws,
 * there is no clean cutout yet.
 */
export function removeBackground(picture: ImageData): ImageData {
  const { width, height, data } = picture;
  const corners = [0, width - 1, width * (height - 1), width * height - 1];
  const background = [0, 1, 2].map(
    channel => corners.reduce((sum, pixel) => sum + (data[pixel * 4 + channel] ?? 0), 0) / 4,
  );
  const queue: number[] = [];
  for (let x = 0; x < width; x++) queue.push(x, width * (height - 1) + x);
  for (let y = 0; y < height; y++) queue.push(y * width, y * width + width - 1);

  const isSeen = new Uint8Array(width * height);
  for (let pixel = queue.pop(); pixel !== undefined; pixel = queue.pop()) {
    if (isSeen[pixel]) continue;
    isSeen[pixel] = 1;
    const difference = background.reduce(
      (sum, value, channel) => sum + Math.abs((data[pixel * 4 + channel] ?? 0) - value),
      0,
    );
    if (difference > BACKGROUND_TOLERANCE) continue;
    data[pixel * 4 + 3] = 0;
    const x = pixel % width;
    if (x > 0) queue.push(pixel - 1);
    if (x < width - 1) queue.push(pixel + 1);
    if (pixel >= width) queue.push(pixel - width);
    if (pixel < width * (height - 1)) queue.push(pixel + width);
  }
  softenEdges(picture);
  softenEdges(picture);
  return picture;
}

/** Blurs the alpha channel and makes it steeper again, which rounds off jagged edges. */
function softenEdges({ width, height, data }: ImageData): void {
  const alpha = Uint8Array.from({ length: width * height }, (_, i) => data[i * 4 + 3] ?? 0);
  const clamp = (value: number, size: number) => Math.min(size - 1, Math.max(0, value));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          sum += alpha[clamp(y + dy, height) * width + clamp(x + dx, width)] ?? 0;
        }
      }
      data[(y * width + x) * 4 + 3] = Math.max(0, Math.min(255, (sum / 9 - 70) * 1.38));
    }
  }
}

export async function loadPixels(url: string, size: number): Promise<ImageData> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return drawPixels(image, image.naturalWidth, image.naturalHeight, size);
}

export function toCanvas(picture: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas.getContext('2d')?.putImageData(picture, 0, 0);
  return canvas;
}

/** Scales a picture so that its longer side has the given size. */
export function drawPixels(
  source: CanvasImageSource,
  width: number,
  height: number,
  size: number,
): ImageData {
  const scale = size / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser has no 2D canvas');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
