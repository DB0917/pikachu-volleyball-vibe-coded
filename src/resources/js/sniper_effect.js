import { SNIPER_AIM_TIME, SNIPER_DRAW, SNIPER_RECOVERY } from './skills.js';

const INK = '#091128';
const ICE = '#54f6ff';
const WHITE = '#f4ffff';
const TAU = 2 * Math.PI;
const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => t * t * (3 - 2 * t);

const TRAIL_LENGTH = 158;

export class SniperTrail {
  constructor() {
    this.path = [];
  }

  capture(ball, snap) {
    if (snap || !ball.sniperFlight || ball.sniperShot) {
      this.path.length = 0;
      return;
    }
    this.path.unshift({ x: ball.previousX, y: ball.previousY });
    if (this.path.length > 6) this.path.pop();
  }

  draw(ctx, head) {
    if (!this.path.length) return;
    // A single taper follows the sampled path, including bounces.
    ctx.fillStyle = '#0075ff';
    let from = head;
    let distance = 0;
    for (const to of this.path) {
      const dx = to.x - from.x,
        dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      for (let i = 0; i < length && i + distance < TRAIL_LENGTH; i++) {
        const size = Math.ceil(5 * (1 - (distance + i) / TRAIL_LENGTH));
        ctx.fillRect(
          Math.round(from.x + (dx * i) / length - size / 2),
          Math.round(from.y + (dy * i) / length - size / 2),
          size,
          size
        );
      }
      distance += length;
      if (distance >= TRAIL_LENGTH) break;
      from = to;
    }
  }
}

// Draw the scoped rifle once, then rotate this pixel sprite without filtering.
function makeRifle() {
  const canvas = document.createElement('canvas');
  canvas.width = 66;
  canvas.height = 26;
  const ctx = canvas.getContext('2d');
  const box = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const steel = '#586b94';
  const shine = '#b5d9fa';
  const orange = '#ff7835';
  // Stock, lower grip, magazine and receiver.
  box(INK, 0, 10, 16, 9);
  box(INK, 0, 18, 7, 4);
  box(steel, 2, 12, 12, 4);
  box(orange, 2, 13, 3, 6);
  box(INK, 11, 17, 6, 8);
  box(INK, 21, 17, 7, 8);
  box(steel, 23, 18, 3, 5);
  box(INK, 12, 9, 29, 10);
  box(steel, 14, 11, 25, 5);
  box(shine, 14, 11, 21, 1);
  box(orange, 16, 13, 9, 2);
  for (let i = 28; i < 39; i += 3) box(INK, i, 13, 2, 3);
  // Barrel, brake and scope with a bright objective lens.
  box(INK, 40, 11, 26, 5);
  box(shine, 41, 12, 16, 1);
  box(INK, 56, 10, 10, 7);
  box(steel, 57, 11, 7, 3);
  box(ICE, 60, 11, 2, 5);
  box(INK, 21, 6, 8, 4);
  box(INK, 14, 2, 20, 6);
  box(INK, 29, 0, 7, 10);
  box(steel, 15, 3, 18, 3);
  box(shine, 16, 3, 9, 1);
  box(ICE, 32, 2, 3, 6);
  box(WHITE, 33, 2, 2, 2);
  return canvas;
}

let rifle;
function weapon(ctx, sprite, angle, draw, recoil, color, distance) {
  if (!rifle) rifle = makeRifle();
  const facing = Math.cos(angle) < 0 ? -1 : 1;
  // Seat the stock below the cheek. Account for this offset when aiming
  // so even steep shots converge on the centre of the ball.
  const pitch = Math.atan2(
    distance * Math.sin(angle) - 10,
    distance * Math.abs(Math.cos(angle)) - 6
  );
  const lift = Math.sin(Math.PI * draw);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(sprite.x, sprite.y);
  ctx.scale(facing, 1);
  // The stock travels from the back hip, up past the ear, then seats
  // against the shoulder. Shorten the reach for point-blank shots.
  const x = -19 + 25 * draw;
  const y = 12 - 2 * draw - 15 * lift;
  const rotation = -2.15 * (1 - draw) + pitch * draw - 0.07 * recoil;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  const scale = Math.min(1, Math.max(0.43, (distance - 30) / 70));
  ctx.scale(scale * (0.5 + 0.5 * draw), 0.68 + 0.32 * draw);
  ctx.translate(4 - 7 * recoil, 0);
  ctx.drawImage(rifle, 0, -13);
  // A small paw wraps over the grip in the selected coat colour.
  ctx.fillStyle = INK;
  ctx.fillRect(7, 2, 11, 7);
  ctx.fillRect(9, 1, 7, 9);
  ctx.fillStyle = color ? 'rgb(' + color.join(',') + ')' : '#ffed00';
  ctx.fillRect(8, 3, 9, 5);
  ctx.fillRect(10, 2, 5, 7);
  ctx.restore();
  const length = (70 - 7 * recoil) * scale * (0.5 + 0.5 * draw);
  return {
    x: sprite.x + facing * (x + length * Math.cos(rotation)),
    y: sprite.y + y + length * Math.sin(rotation),
  };
}

function tracer(ctx, muzzle, ball, impactDepth = 0) {
  const dx = ball.x - muzzle.x,
    dy = ball.y - muzzle.y;
  const end = Math.hypot(dx, dy) - 20 + impactDepth;
  if (end <= 0) return;
  ctx.save();
  ctx.translate(muzzle.x, muzzle.y);
  ctx.rotate(Math.atan2(dy, dx));
  if (impactDepth) {
    ctx.fillStyle = '#ff6a26';
    ctx.fillRect(0, -3, end, 6);
    ctx.fillStyle = WHITE;
    ctx.fillRect(0, -1, end, 2);
    ctx.fillStyle = '#ffdc44';
    ctx.fillRect(Math.max(0, end - 9), -2, Math.min(9, end), 4);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      ctx.fillStyle = i % 2 ? WHITE : '#ffd446';
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.lineTo(i % 2 ? 11 : 17, 0);
      ctx.lineTo(0, 3);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#ff314e';
    ctx.fillRect(0, -1, end, 2);
    ctx.fillStyle = WHITE;
    for (let i = 0; i < end; i += 9) ctx.fillRect(i, -1, 4, 1);
  }
  ctx.restore();
}

// The stock is offset below the cheek. Beyond the ball use the actual
// player-to-ball launch angle, independent of the muzzle animation.
export function drawAimExtension(ctx, ball, angle) {
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(angle);
  ctx.fillStyle = '#ff193a';
  ctx.fillRect(20, -1, Math.hypot(ctx.canvas.width, ctx.canvas.height), 2);
  ctx.restore();
}

function reticle(ctx, ball, t, ready) {
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate((1 - t) * 0.75);
  const r = 23 + Math.round(15 * (1 - t));
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0.24, 1.33);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = ready ? '#ff3740' : ICE;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillRect(r - 4, -2, 13, 4);
    ctx.fillStyle = WHITE;
    ctx.fillRect(r - 3, -1, 11, 2);
  }
  ctx.restore();
}

export function drawSniper(back, front, sprite, player, ball, extra) {
  const aim = player.sniper;
  const aiming = aim.angle === null;
  const dx = ball.x - sprite.x,
    dy = ball.y - sprite.y;
  const angle = aiming ? Math.atan2(dy, dx) : aim.angle;
  const age = aim.elapsed + extra;
  const recovery = clamp((age - SNIPER_DRAW) / SNIPER_RECOVERY);
  const draw = aiming
    ? ease(clamp(age / (SNIPER_DRAW * 0.84)))
    : 1 - ease(clamp((recovery - 0.3) / 0.7));
  if (!draw) return;
  const distance = aiming ? Math.hypot(dx, dy) : aim.distance;
  sprite.scale.x = Math.cos(angle) < 0 ? -1 : 1;
  if (aiming) {
    if (distance && draw > 0.82) drawAimExtension(back, ball, angle);
    reticle(back, ball, draw, aim.elapsed >= SNIPER_AIM_TIME - 1e-9);
  }
  const layer = draw < 0.48 ? back : front;
  layer.save();
  layer.globalAlpha = clamp(draw * 5);
  const muzzle = weapon(
    layer,
    sprite,
    angle,
    draw,
    aiming ? 0 : 1 - recovery,
    player.character && player.character.color,
    distance
  );
  layer.restore();
  if (aiming && draw > 0.82) tracer(back, muzzle, ball);
}

// Rotate the actual ball into shot space. Compress only its incoming half
// in one-pixel strips, with maximum displacement at the bullet's tip.
let ballBuffer;
function dent(ctx, sprite, angle, depth) {
  if (!ballBuffer) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    ballBuffer = canvas.getContext('2d');
    ballBuffer.imageSmoothingEnabled = false;
  }
  const { frame, baseTexture } = sprite.texture;
  ballBuffer.clearRect(0, 0, 48, 48);
  ballBuffer.save();
  ballBuffer.translate(24, 24);
  ballBuffer.rotate(-angle);
  ballBuffer.drawImage(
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
  ballBuffer.restore();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(ballBuffer.canvas, 24, 0, 24, 48, 0, -24, 24, 48);
  for (let y = -24; y < 24; y++) {
    const inset = Math.round(
      depth * Math.pow(clamp(1 - Math.abs(y) / 12), 1.5)
    );
    ctx.drawImage(
      ballBuffer.canvas,
      0,
      y + 24,
      24,
      1,
      -24 + inset,
      y,
      24 - inset,
      1
    );
  }
}

export function sniperFlash(ctx, impact, view, t, drawPose) {
  const shooter = impact.sniper.side ? view.player2 : view.player1;
  // Physics has already applied the kick. Animate the body and the rifle
  // together from the original firing point to the bounded landing point.
  const offset = Math.round(
    (impact.sniper.originX - shooter.x) * (1 - ease(clamp(t * 2)))
  );
  const shoulder = { x: shooter.x + offset, y: shooter.y };
  const distance = Math.hypot(impact.x - shoulder.x, impact.y - shoulder.y);
  const depth = 3 + 5 * Math.sin(t * Math.PI);
  ctx.save();
  ctx.translate(impact.x, impact.y);
  ctx.rotate(impact.angle);
  // Concentric scope marks and a high contrast shock cone on the shot axis.
  for (let i = 0; i < 48; i++) {
    ctx.rotate(TAU / 48);
    const r = 42 + 44 * t;
    ctx.fillStyle = i % 3 ? '#197cae' : ICE;
    ctx.fillRect(r, -1, i % 6 ? 4 : 17, 2);
    ctx.beginPath();
    ctx.moveTo(78 + ((i * 37) % 112) + t * 72, 0);
    ctx.lineTo(520, -7);
    ctx.lineTo(520, 7);
    ctx.fill();
  }
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.arc(0, 0, 36 + 44 * t, 0.09, 1.48);
    ctx.lineWidth = 3;
    ctx.strokeStyle = WHITE;
    ctx.stroke();
    ctx.fillStyle = ICE;
    ctx.fillRect(26, -1, 110, 2);
  }
  ctx.translate(-20 + depth, 0);
  for (let i = 0; i < 17; i++) {
    ctx.rotate(TAU / 17);
    const length = (24 + ((i * 53) % 65)) * (1 - 0.42 * t);
    ctx.fillStyle = i % 2 ? ICE : WHITE;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(length, 0);
    ctx.lineTo(0, 5);
    ctx.fill();
  }
  ctx.restore();
  drawPose(ctx, impact.sniper.side ? view.player1 : view.player2);
  ctx.save();
  ctx.translate(offset, 0);
  drawPose(ctx, shooter);
  ctx.restore();
  const muzzle = weapon(
    ctx,
    shoulder,
    Math.atan2(impact.y - shoulder.y, impact.x - shoulder.x),
    1,
    Math.sin(t * Math.PI * 0.7),
    impact.sniper.color,
    distance
  );
  tracer(ctx, muzzle, impact, depth);
  ctx.save();
  ctx.translate(impact.x, impact.y);
  ctx.rotate(impact.angle);
  dent(ctx, view.ball, impact.angle, depth);
  ctx.restore();
}
