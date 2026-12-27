import { sniperFlash } from './sniper_effect.js';
import { drawBlastDebris } from './fishing_effect.js';

// Draw in court pixels. All variation is fixed so effects never consume the
// random numbers used by the AI, collisions, clouds or waves.
const TAU = Math.PI * 2;
const WHITE = '#fff';
const GOLD = '#ffdf18';
const ORANGE = '#ff6300';

// A tapered streak along the local X axis.
function shard(ctx, angle, start, end, width) {
  ctx.save();
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(start, -width / 2);
  ctx.lineTo(end, 0);
  ctx.lineTo(start, width / 2);
  ctx.fill();
  ctx.restore();
}

// Broken crescents taper at the ends as the pressure wave disperses.
function wave(ctx, radius, thickness, length) {
  for (let i = 0; i < 4; i++) {
    const angle = (i * TAU) / 4 + 0.14;
    ctx.beginPath();
    ctx.arc(0, 0, radius, angle, angle + length);
    ctx.arc(0, 0, radius - thickness, angle + length * 0.68, angle, true);
    ctx.fill();
  }
}

function flash(ctx, frame) {
  ctx.fillStyle = WHITE;
  // Long speed lines enter from the edge, leaving a band of negative space.
  for (let i = 0; i < 72; i++) {
    const a = (i * TAU) / 72 + 0.025 * Math.sin(i * 8);
    const tip = 110 + ((i * 79) % 137) + frame * 13;
    shard(ctx, a, 530, tip, 3 + ((i * 19) % 14));
  }

  const radius = 43 + frame * (29 - 2 * frame);
  // Small fragments fly ahead of the main wave.
  for (let i = 0; i < 27; i++) {
    const a = i * 2.4;
    const r = radius + 15 + ((i * 17) % 62);
    shard(ctx, a, r, r - 6 - (i % 11), 2 + (i % 5));
  }
  wave(ctx, radius, 9 - 3 * frame, 1.52);
  ctx.save();
  ctx.rotate(-0.2);
  wave(ctx, radius + 6, 2, 0.98);
  ctx.restore();

  // Unequal spikes and a long lance along the outgoing shot.
  for (let i = 0; i < 23; i++) {
    const a = (i * TAU) / 23 + 0.08 * Math.sin(i * 2);
    const length = i === 0 ? 175 : 42 + ((i * 37) % 73);
    shard(
      ctx,
      a,
      17 + frame * 6,
      length + frame * 9,
      (i % 3 ? 8 : 17) - frame * 2
    );
  }
  for (let i = 0; i < 4; i++) {
    ctx.rotate(TAU / 4);
    ctx.beginPath();
    ctx.moveTo(28, 4);
    ctx.lineTo(73, -19);
    ctx.lineTo(68, -9);
    ctx.lineTo(130 + 12 * frame, -35);
    ctx.lineTo(52, 1);
    ctx.lineTo(58, -10);
    ctx.fill();
  }
}

function sparks(ctx, age) {
  const radius = 58 + age * 11;
  for (const color of [ORANGE, GOLD, WHITE]) {
    const edge = color === ORANGE ? 2 : color === GOLD ? 1 : 0;
    ctx.fillStyle = color;
    if (age < 3) {
      wave(ctx, radius + edge, 3 - age + edge, 1 - age * 0.3);
    }
    for (let i = 0; i < 19; i++) {
      const angle = (i * TAU) / 19 + Math.sin(i) * 0.11;
      const r = 29 + ((i * 13) % 36) + age * (6 + (i % 8));
      const size = 5 - age + (i % 3) - (2 - edge);
      if (size > 0) shard(ctx, angle, r + edge, r - size * 4, size);
    }
  }
}

// Reuse each frozen pose and its facing. The threshold below turns yellow
// into white and keeps the outlines, ear tips and ball seam black.
function drawPose(ctx, sprite) {
  if (sprite.visible === false) return;
  const { frame, baseTexture } = sprite.texture;
  ctx.save();
  ctx.translate(sprite.x, sprite.y);
  ctx.scale(sprite.scale.x, sprite.scale.y);
  const draw = () =>
    ctx.drawImage(
      baseTexture.getDrawableSource(),
      frame.x,
      frame.y,
      frame.width,
      frame.height,
      -frame.width / 2,
      -frame.height / 2,
      frame.width,
      frame.height
    );
  // A two-pixel ink outline keeps white poses legible against the burst.
  ctx.shadowColor = '#000';
  for (const offset of [-2, 2]) {
    ctx.shadowOffsetX = offset;
    draw();
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = offset;
    draw();
    ctx.shadowOffsetY = 0;
  }
  ctx.restore();
}

export function paintSmash(ctx, impact, view, fraction = 0) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  if (impact.flashing) {
    ctx.fillStyle = impact.sniper ? '#05091c' : '#000';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.save();
  const [dx, dy] = impact.shake(fraction);
  ctx.translate(dx, dy);
  if (impact.flashing && impact.sniper) {
    sniperFlash(ctx, impact, view, impact.flashProgress(fraction), drawPose);
    ctx.restore();
    return;
  }
  ctx.save();
  const { x, y } = impact;
  ctx.translate(x, y);
  ctx.rotate(impact.angle);
  if (impact.blast && !impact.flashing) {
    drawBlastDebris(ctx, impact.sparkFrame + fraction);
  } else if (impact.flashing) {
    flash(ctx, impact.flashProgress(fraction) * 2);
  } else {
    sparks(ctx, impact.sparkFrame + fraction);
  }
  ctx.restore();
  if (impact.flashing) {
    drawPose(ctx, view.player1);
    drawPose(ctx, view.player2);
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, TAU);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = WHITE;
    ctx.stroke();
    drawPose(ctx, view.ball);
  }
  ctx.restore();

  // Quantize at 1x before Pixi scales to the display. Avoid antialiased
  // edges even at oblique angles. The fire variant has a hot yellow core
  // and a scarlet shock front against deep burgundy.
  const pixels = ctx.getImageData(0, 0, width, height);
  const data = pixels.data;
  if (impact.flashing && (impact.fire || impact.blast)) {
    const radius = 51 + 57 * impact.flashProgress(fraction);
    for (let row = 0, i = 0; row < height; row++) {
      const ry = row - y - dy;
      for (let col = 0; col < width; col++, i += 4) {
        const rx = col - x - dx;
        const r2 = rx * rx + ry * ry;
        const lit = data[i] + data[i + 1] + data[i + 2] > 350;
        const inner = r2 < radius * radius;
        data[i] = lit ? 255 : inner ? 140 : 36;
        data[i + 1] = lit ? (inner ? 243 : 49) : 0;
        data[i + 2] = lit ? (inner ? 96 : 20) : 19;
      }
    }
  } else if (impact.flashing) {
    for (let i = 0; i < data.length; i += 4) {
      const white = data[i] + data[i + 1] + data[i + 2] > 350;
      data[i] = data[i + 1] = data[i + 2] = white ? 255 : 0;
    }
  } else {
    for (let i = 3; i < data.length; i += 4) {
      data[i] = data[i] > 127 ? 255 : 0;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}
