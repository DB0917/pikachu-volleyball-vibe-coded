import { BLAST_TIME, CAST_TIME } from './fishing_cast.js';

const clamp = (t) => Math.min(1, Math.max(0, t));
const lerp = (a, b, t) => a + (b - a) * t;
const RETRACT_TIME = 0.16;

export function drawFishing(ctx, art, cast, sprite, ball, elapsed) {
  const handX = sprite.x;
  const handY = sprite.y + 12;
  const dx = ball.x - handX;
  const retract = cast.hook ? clamp(elapsed / RETRACT_TIME) : 0;
  const reach = cast.hook
    ? Math.pow(1 - retract, 2)
    : clamp(elapsed / CAST_TIME);
  const sweep = cast.hook
    ? -0.6 * Math.sin(Math.PI * clamp(elapsed / BLAST_TIME))
    : -1.35 * (1 - reach) * (dx < 0 ? -1 : 1);
  const angle = Math.atan2(ball.y - handY, dx) + sweep;
  const tipX = handX + 38 * Math.cos(angle);
  const tipY = handY + 38 * Math.sin(angle);
  const target = cast.hook || ball;
  const castArc = cast.hook ? 0 : 19 * Math.sin(Math.PI * reach);
  const hookX = lerp(tipX, target.x - Math.cos(angle) * 17, reach);
  const hookY = lerp(tipY, target.y - Math.sin(angle) * 17, reach) - castArc;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (reach > 0) drawLine(ctx, tipX, tipY, hookX, hookY, reach);

  ctx.save();
  ctx.translate(Math.round(handX), Math.round(handY));
  ctx.rotate(angle + Math.PI / 4);
  ctx.drawImage(art.rod, -6, -33, 39, 39);
  ctx.restore();

  if (cast.hook) drawTnt(ctx, art.tnt, cast, elapsed);
  ctx.restore();
}

function drawLine(ctx, tipX, tipY, hookX, hookY, reach) {
  ctx.strokeStyle = '#171222';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(Math.round(tipX), Math.round(tipY));
  ctx.quadraticCurveTo(
    (tipX + hookX) / 2,
    (tipY + hookY) / 2 + 9 * reach,
    Math.round(hookX),
    Math.round(hookY)
  );
  ctx.stroke();
  ctx.strokeStyle = '#e1f4ff';
  ctx.lineWidth = 1;
  ctx.stroke();
  const bobberX = Math.round(hookX);
  const bobberY = Math.round(hookY);
  ctx.fillStyle = '#48132b';
  ctx.fillRect(bobberX - 4, bobberY - 5, 8, 10);
  ctx.fillStyle = '#fff2d5';
  ctx.fillRect(bobberX - 3, bobberY - 4, 6, 4);
  ctx.fillStyle = '#fa3848';
  ctx.fillRect(bobberX - 3, bobberY, 6, 4);
}

function drawTnt(ctx, texture, cast, elapsed) {
  const side = cast.side ? -1 : 1;
  const t = clamp(elapsed / BLAST_TIME);
  const { target, throwOrigin } = cast;
  const x = Math.round(lerp(throwOrigin.x + side * 25, target.x - side * 9, t));
  const y = Math.round(
    lerp(throwOrigin.y - 11, target.y - 24, t) - 36 * Math.sin(Math.PI * t)
  );
  const size = Math.round(lerp(23, 29, t));
  ctx.drawImage(texture, x - (size >> 1), y - (size >> 1), size, size);
  for (let i = 0; i < 7; i++) {
    const p = (elapsed * 7 + i / 7) % 1;
    ctx.fillStyle = i % 2 ? '#fff385' : '#ff7626';
    ctx.fillRect(
      x - 2 + Math.round(13 * Math.sin(i * 2) * p),
      y - 10 - Math.round(p * 24),
      p < 0.6 ? 3 : 2,
      3
    );
  }
}

export function drawBlastDebris(ctx, age) {
  const colors = ['#ff7021', '#ffdf69', '#fff5df', '#6c4b53', '#3b263d'];
  for (let i = 0; i < 32; i++) {
    const angle = i * 2.39996;
    const distance = 23 + ((i * 11) % 21) + (5 + (i % 5)) * age;
    const size = Math.max(2, Math.round(8 + (i % 6) - age));
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(
      Math.round(distance * Math.cos(angle) - size / 2),
      Math.round(distance * Math.sin(angle) + age * age - size / 2),
      size,
      size
    );
  }
}
