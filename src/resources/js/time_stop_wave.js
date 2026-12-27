// Work on the original pixel grid, regardless of the renderer resolution.
const W = 432;
const H = 304;
const BAND = 72;
const WAVE_SPEED = 0.65;
const DURATION = 0.48 / WAVE_SPEED;

export function waveRadius(stop, elapsed) {
  if (elapsed >= DURATION) return Infinity;
  const far = Math.hypot(
    Math.max(stop.x, W - stop.x),
    Math.max(stop.y, H - stop.y)
  );
  const t = elapsed / DURATION;
  return (far + BAND) * t * (0.65 + 0.35 * t);
}

// Precompute the radial displacement. The front pinches the image, then
// sends a smaller ripple back through it. Nearest pixels keep hard edges.
const offsets = new Float32Array(2 * BAND + 1);
for (let d = -BAND; d <= BAND; d++) {
  const falloff = 1 - Math.abs(d) / BAND;
  offsets[d + BAND] = -27 * Math.sin(d * 0.09) * falloff * falloff;
}

export function refract(source, target, stop, radius) {
  const front = Math.round(radius);
  let i = 0;
  for (let y = 0; y < H; y++) {
    const dy = y - stop.y;
    for (let x = 0; x < W; x++, i += 4) {
      const dx = x - stop.x;
      const r = Math.round(Math.sqrt(dx * dx + dy * dy));
      const d = r - front;
      let j = i;
      if (Math.abs(d) < BAND && r > 0) {
        const scale = offsets[d + BAND] / r;
        const sx = Math.min(W - 1, Math.max(0, Math.round(x + dx * scale)));
        const sy = Math.min(H - 1, Math.max(0, Math.round(y + dy * scale)));
        j = 4 * (sy * W + sx);
      }
      target[i + 3] = 255;
      if (Math.abs(d) <= 1 || d === -15) {
        target[i] = 255;
        target[i + 1] = 246;
        target[i + 2] = 186;
      } else if (Math.abs(d) <= 4) {
        target[i] = 164;
        target[i + 1] = 89;
        target[i + 2] = 255;
      } else {
        const invert = d > 0 ? 255 : 0;
        target[i] = source[j] ^ invert;
        target[i + 1] = source[j + 1] ^ invert;
        target[i + 2] = source[j + 2] ^ invert;
      }
    }
  }
}

// Sample the freshly composed frame, including the ball and both players.
// No pixel reads outside the short opening animation.
let buffer, output;
export function drawTimeStopWave(canvas, stop, elapsedSeconds) {
  const radius = waveRadius(
    stop,
    stop.duration - stop.remaining + elapsedSeconds
  );
  if (!Number.isFinite(radius)) return;
  if (!buffer) {
    const offscreen = document.createElement('canvas');
    offscreen.width = W;
    offscreen.height = H;
    buffer = offscreen.getContext('2d', { willReadFrequently: true });
    buffer.imageSmoothingEnabled = false;
    output = buffer.createImageData(W, H);
  }
  buffer.drawImage(canvas, 0, 0, W, H);
  refract(buffer.getImageData(0, 0, W, H).data, output.data, stop, radius);
  buffer.putImageData(output, 0, 0);
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(buffer.canvas, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}
