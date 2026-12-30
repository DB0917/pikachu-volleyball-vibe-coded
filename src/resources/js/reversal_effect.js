import { REVERSAL_DURATION } from './skills.js';

const stops = [0.53, 0.74, 0.93, 1.1, 1.25, 1.39];
const tau = 2 * Math.PI;
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);

export function reversalFrame(cast, fractionSeconds) {
  const t = Math.min(REVERSAL_DURATION, cast.elapsed + fractionSeconds);
  const base = Math.atan2(cast.vy, cast.vx);
  let turns = 0,
    steps = 0,
    kick = 0;
  for (const start of stops) {
    if (start > t) break;
    turns++;
    steps += ease((t - start) / 0.076);
    kick = (start === stops[5] ? 11 : 4) * Math.exp(-17 * (t - start));
  }

  return {
    t,
    base,
    steps,
    angle: base + (steps * Math.PI) / 6,
    kick,
    turns,
    locked: steps >= 5.999,
  };
}

// Render after Pixi. Keep the camera and every particle on the simulation
// clock so pausing the match also holds a partially completed turn.
export function drawReversal(canvas, ball, frame) {
  const { t, base, steps, angle, kick, locked: end } = frame;
  const ctx = canvas.getContext('2d');
  const w = canvas.width,
    h = canvas.height;
  const x = (ball.x * w) / 432,
    y = (ball.y * h) / 304;
  const u = Math.min(w / 840, h / 574);
  const intro = ease(t / 0.18);
  const alpha = intro * (1 - clamp((t - 1.62) / 0.1));
  const color = end ? '#ffba35' : '#41efff';
  const shake = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 0
    : kick * u;
  // Pan the frozen court with the arrow so a wall shot still has room to turn.
  const margin = 205 * u;
  const dx = Math.round(
    (Math.max(margin, Math.min(w - margin, x)) - x) * alpha +
      shake * Math.cos(183 * t)
  );
  const dy = Math.round(
    (Math.max(margin, Math.min(h - margin, y)) - y) * alpha +
      shake * 0.75 * Math.sin(149 * t)
  );
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (dx || dy) {
    ctx.drawImage(canvas, dx, dy);
    ctx.fillStyle = '#070920';
    ctx.fillRect(dx > 0 ? 0 : w, 0, dx, h);
    ctx.fillRect(0, dy > 0 ? 0 : h, w, dy);
  }
  ctx.translate(x + dx, y + dy);
  ctx.scale(u, u);
  const shade = ctx.createRadialGradient(0, 0, 30, 0, 0, 208);
  shade.addColorStop(0, '#02061a00');
  shade.addColorStop(0.16, '#02061acb');
  shade.addColorStop(1, '#02061aed');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = shade;
  ctx.fillRect((-2 * w) / u, (-2 * h) / u, (4 * w) / u, (4 * h) / u);
  const arc = (r, a, b, width, c) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, a, b);
    ctx.lineWidth = width;
    ctx.strokeStyle = c;
    ctx.stroke();
  };
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 280);
  glow.addColorStop(0, color + '55');
  glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(-280, -280, 560, 560);
  ctx.save();
  for (let i = 0; i < 112; i++) {
    ctx.rotate(2.4);
    ctx.fillStyle = i % 4 ? color + '52' : '#ffffff94';
    const r = 235 + ((i * 137 - 350 * t + 2000) % 335);
    ctx.fillRect(r, 0, i % 5 ? 27 : 148, i % 6 ? 0.8 : 2);
  }
  ctx.restore();
  if (end) {
    const p = ease((t - 1.46) / 0.26);
    ctx.globalAlpha = alpha * (1 - p);
    arc(48 + p * 285, 0, tau, 10 - 9 * p, '#fff9d7');
    ctx.save();
    for (let i = 0; i < 70; i++) {
      ctx.rotate(2.4);
      ctx.fillStyle = i % 2 ? color : '#fff';
      ctx.fillRect(
        33 + p * (100 + ((i * 93) % 310)),
        0,
        7 + (i % 26),
        1 + (i % 3)
      );
    }
    ctx.restore();
    ctx.globalAlpha = alpha;
  }
  ctx.globalAlpha = alpha;
  const grow = ease((t - 0.21) / 0.32);
  ctx.save();
  const zoom = 0.58 + 0.42 * grow;
  ctx.scale(zoom, zoom);
  arc(169, 0, tau, 1, color + '88');
  arc(150, 0, tau, 1, color + '44');
  arc(169, base, angle, 5, color);
  ctx.save();
  ctx.rotate(base);
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = i % 10 ? color + '99' : '#ffffff';
    ctx.fillRect(174, -1, i % 10 ? 4 : 14, i % 10 ? 1 : 3);
    if (i % 10 === 0 && i <= 60) {
      ctx.fillStyle = i <= steps * 10 ? color : '#657795';
      ctx.fillRect(165, -4, 8, 8);
    }
    ctx.rotate(tau / 120);
  }
  ctx.restore();
  const arrow = (a, c, opacity) => {
    ctx.save();
    ctx.rotate(a);
    ctx.globalAlpha *= opacity;
    ctx.fillStyle = c;
    ctx.shadowColor = c;
    ctx.shadowBlur = opacity === 1 ? 16 * u : 0;
    ctx.beginPath();
    ctx.moveTo(39, -8);
    ctx.lineTo(105, -8);
    ctx.lineTo(94, -34);
    ctx.lineTo(161, 0);
    ctx.lineTo(94, 34);
    ctx.lineTo(105, 8);
    ctx.lineTo(39, 8);
    ctx.closePath();
    ctx.fill();
    if (opacity === 1) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(41, -3);
      ctx.lineTo(118, -3);
      ctx.lineTo(111, -18);
      ctx.lineTo(149, 0);
      ctx.lineTo(111, 18);
      ctx.lineTo(118, 3);
      ctx.lineTo(41, 3);
      ctx.fill();
    }
    ctx.restore();
  };
  for (let i = 0; i < steps; i++)
    arrow(base + (i * Math.PI) / 6, color, 0.05 + 0.12 * (i / 6));
  arrow(angle, color, 1);
  ctx.restore();

  ctx.restore();
}
