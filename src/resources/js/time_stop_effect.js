import { waveRadius } from './time_stop_wave.js';

const TAU = Math.PI * 2;
const GOLD = '#ffdc53';
const LIGHT = '#fff7c0';
const INK = '#160e33';

// Rasterize on the court's pixel grid, including the clock hands.
function spoke(ctx, angle, start, end, size) {
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  for (let i = start; i <= end; i++) {
    ctx.fillRect(
      Math.round(dx * i - size / 2),
      Math.round(dy * i - size / 2),
      size,
      size
    );
  }
}

function ring(ctx, x, y, radius, width) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.lineWidth = width;
  ctx.stroke();
}

function clock(ctx, progress) {
  ctx.save();
  ctx.translate(216, 134);
  ctx.fillStyle = 'rgba(29, 13, 66, .48)';
  ctx.beginPath();
  ctx.arc(0, 0, 89, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#665aaa';
  ring(ctx, 0, 0, 89, 2);
  ring(ctx, 0, 0, 72, 1);
  ctx.strokeStyle = GOLD;
  ctx.beginPath();
  ctx.arc(0, 0, 86, -Math.PI / 2, TAU * progress - Math.PI / 2, true);
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i < 60; i++) {
    const major = i % 5 === 0;
    ctx.fillStyle = i / 60 < progress ? '#9e88d7' : major ? LIGHT : GOLD;
    spoke(ctx, (TAU * i) / 60, major ? 73 : 79, 82, major ? 3 : 1);
  }
  ctx.font = 'bold 13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = LIGHT;
  ctx.fillText('XII', 0, -60);
  ctx.fillText('III', 60, 0);
  ctx.fillText('VI', 0, 60);
  ctx.fillText('IX', -60, 0);
  // A full turn is the whole five-second window.
  const angle = TAU * progress;
  ctx.fillStyle = INK;
  spoke(ctx, angle, -13, 68, 5);
  ctx.fillStyle = GOLD;
  spoke(ctx, angle, -13, 68, 2);
  ctx.fillRect(-4, -4, 8, 8);
  ctx.fillStyle = LIGHT;
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
}

export function drawTimeStop(ctx, stop, caster, elapsedSeconds = 0) {
  const remaining = Math.max(0, stop.remaining - elapsedSeconds);
  const elapsed = stop.duration - remaining;
  ctx.save();
  // Reveal the frozen court behind the moving edge of the negative.
  const radius = waveRadius(stop, elapsed);
  if (Number.isFinite(radius)) {
    ctx.beginPath();
    ctx.arc(stop.x, stop.y, radius, 0, TAU);
    ctx.clip();
  }
  ctx.fillStyle = 'rgba(27, 7, 64, .65)';
  ctx.fillRect(0, 0, 432, 304);
  ctx.fillStyle = 'rgba(98,75,171,.20)';
  for (let y = 0; y < 304; y += 4) ctx.fillRect(0, y, 432, 1);
  clock(ctx, elapsed / stop.duration);
  // Rising flecks and a small marker identify the player still in motion.
  for (let i = 0; i < 12; i++) {
    const t = (i * 0.37 + elapsed * 1.7) % 1;
    const x =
      caster.x + Math.round((i % 2 ? 1 : -1) * (26 + 8 * Math.sin(t * 6 + i)));
    const y = caster.y + 28 - Math.round(t * 63);
    ctx.fillStyle = i % 3 ? GOLD : LIGHT;
    ctx.fillRect(x, y, 2, 2 + (i % 4));
  }
  const color = remaining <= 1 ? '#ff805a' : GOLD;
  ctx.fillStyle = color;
  for (let i = 0; i < 6; i++)
    ctx.fillRect(caster.x - 6 + i, caster.y - 42 + i, 12 - i * 2, 1);
  ctx.fillStyle = INK;
  ctx.fillRect(169, 9, 94, 24);
  ctx.fillStyle = color;
  ctx.fillRect(171, 11, 90, 1);
  ctx.fillRect(171, 30, 90, 1);
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    stop.side + 1 + 'P  ' + (Math.ceil(remaining * 10) / 10).toFixed(1) + 's',
    216,
    21
  );
  ctx.restore();
}
