// Offset across the movement, tip position, length, thickness. The longest
// ink strokes frame the face, and short white ones break up the silhouette.
const LINES = [
  [-31, -6, 48, 1],
  [-25, 5, 87, 3],
  [-21, 18, 46, 1],
  [-16, 10, 74, 2],
  [-10, 26, 59, 1],
  [-5, 16, 97, 3],
  [2, 23, 72, 1],
  [8, 11, 83, 2],
  [13, 18, 48, 1],
  [19, 5, 81, 3],
  [24, -3, 46, 1],
  [29, 7, 66, 2],
];

const TRAIL_STEPS = 4;

// Sample poses on simulation steps, then fade at display speed. A short dash
// against the wall leaves only the poses the player actually travelled through.
export class DashTrail {
  constructor() {
    this.poses = [];
  }

  get visible() {
    return this.poses.length > 0;
  }

  capture(player, sprite, snap) {
    const { dash } = player;
    if (snap || (dash && dash.step === 1)) this.poses.length = 0;
    if (snap) return;
    for (const pose of this.poses) pose.age++;
    if (this.visible && this.poses[this.poses.length - 1].age >= TRAIL_STEPS) {
      this.poses.pop();
    }
    if (dash) {
      const { x, y } = dash.path[dash.step - 1];
      const { squeezeX, squeezeY } = compression(dash, 0);
      this.poses.unshift({
        texture: sprite.texture,
        facing: Math.sign(sprite.scale.x),
        x,
        y: y === player.bounds.bottom ? y + squeezeY : y,
        halfWidth: 32 - squeezeX,
        halfHeight: 32 - squeezeY,
        age: 0,
      });
    }
  }

  draw(ctx, fraction) {
    for (let i = this.poses.length - 1; i >= 0; i--) {
      const pose = this.poses[i];
      const age = pose.age + fraction;
      const { frame, baseTexture } = pose.texture;
      const { halfWidth, halfHeight } = pose;
      ctx.save();
      ctx.globalAlpha = 0.76 * Math.min(1, age * 2) * (1 - age / TRAIL_STEPS);
      ctx.imageSmoothingEnabled = false;
      ctx.translate(pose.x, pose.y);
      ctx.scale(pose.facing, 1);
      ctx.drawImage(
        baseTexture.getDrawableSource(),
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        -halfWidth,
        -halfHeight,
        halfWidth * 2,
        halfHeight * 2
      );
      ctx.restore();
    }
  }
}

function compression(dash, fraction) {
  const t = dash.progress(fraction);
  const strength = Math.sin(Math.PI * Math.pow(t, 0.72));
  return {
    t,
    squeezeX: Math.round(7 * strength * Math.abs(dash.dy)),
    squeezeY: Math.round(8 * strength * Math.abs(dash.dx)),
  };
}

// Draw in court pixels so the outlines stay sharp.
function speedLine(ctx, x, y, dx, dy, length, width) {
  for (let i = 0; i < length; i++) {
    const size = Math.ceil(width * (1 - i / length));
    ctx.fillRect(
      Math.round(x - dx * i - size / 2),
      Math.round(y - dy * i - size / 2),
      size,
      size
    );
  }
}

// SpriteMotion has already placed the sprite at the interpolated position.
// Only the art compresses. Collision and the shadow still use court coordinates.
export function drawDash(ctx, sprite, player, fraction) {
  const { dash, bounds } = player;
  const { dx, dy } = dash;
  const { t, squeezeX, squeezeY } = compression(dash, fraction);
  sprite.scale.x = Math.sign(sprite.scale.x) * (1 - squeezeX / 32);
  sprite.scale.y = 1 - squeezeY / 32;
  if (sprite.y === bounds.bottom) sprite.y += squeezeY;

  ctx.save();
  ctx.beginPath();
  ctx.rect(
    bounds.left - 32,
    0,
    bounds.right - bounds.left + 64,
    bounds.bottom + 32
  );
  ctx.clip();
  const reach = Math.min(1, t * 5, (1 - t) * 3);
  for (let i = 0; i < LINES.length; i++) {
    const [offset, tip, length, width] = LINES[i];
    // Stagger the strokes in three groups as they peel away from the player.
    const distance = tip + ((i * 7 + Math.floor(t * 8) * 5) % 15);
    const x = sprite.x - dx * distance - dy * offset;
    const y = sprite.y - dy * distance + dx * offset;
    const span = length * reach;
    ctx.fillStyle = '#17112e';
    speedLine(ctx, x, y, dx, dy, span, width + 2);
    ctx.fillStyle = i % 3 === 1 ? '#ffdf1e' : '#ffffff';
    speedLine(ctx, x, y, dx, dy, span * 0.87, width);
  }
  ctx.restore();
}
