// Index 0 is the cool outside edge. Pixel stamps stay sharp at all angles.
const FIRE = ['#ac0029', '#ff1424', '#ff6b0c', '#ffdb21', '#fffac7'];
const TAU = Math.PI * 2;

function stamp(ctx, x, y, size) {
  ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
}

// Sample along the actual flight, including turns at the walls. Draw the
// cooler layers first, then the bright core and the two thin red speed lines.
function comet(ctx, head, path, age) {
  for (let layer = 0; layer < FIRE.length; layer++) {
    ctx.fillStyle = FIRE[layer];
    let distance = 0;
    let from = head;
    const reach = 129 - layer * 20;
    for (const to of path) {
      const dx = to.x - from.x,
        dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const ux = dx / length,
        uy = dy / length;
      for (let i = 0; i < length && distance + i < reach; i += 2) {
        const d = distance + i;
        const x = from.x + i * ux,
          y = from.y + i * uy;
        const taper = 1 - d / reach;
        const wave = Math.sin(0.14 * d - age * 2);
        const size = Math.ceil((32 - 4 * layer) * taper);
        stamp(ctx, x, y, size);
        for (const sign of [-1, 1]) {
          const flicker = Math.sin(0.19 * d - age * 1.6 + sign * 2);
          const offset =
            sign * ((19 - layer * 3) * Math.sqrt(taper) + 3 * flicker) +
            2 * wave;
          const tongue = Math.ceil((11 - 1.6 * layer) * taper + wave * 2);
          if (tongue > 0 && d < reach * 0.85)
            stamp(ctx, x - uy * offset, y + ux * offset, tongue);
          if (layer === 1 && (d < 58 || d > 70)) {
            const line = sign * (22 - d * 0.085);
            stamp(ctx, x - uy * line, y + ux * line, 2);
          }
        }
      }
      distance += length;
      if (distance >= reach) break;
      from = to;
    }
    // A scalloped rim leaves the ball sprite and its seam unobstructed.
    for (let i = 0; i < 72; i++) {
      const a = (i * TAU) / 72;
      const r = 24 - layer * 1.55 + Math.sin(a * 7 - age * 2) * 1.5;
      stamp(ctx, head.x + r * Math.cos(a), head.y + r * Math.sin(a), 6);
    }
  }
}

// A spiral at contact and a fan of rising embers on landing. All motion
// follows simulation time, so pausing and the round replay need no timers.
function burst(ctx, origin, t) {
  const { x, y, ground } = origin;
  for (let i = 0; i < 19; i++) {
    const angle = ground ? (-Math.PI * (i + 1)) / 20 : (i * TAU) / 19 + t * 0.7;
    const length = 24 + t * (42 + ((i * 31) % 47));
    const size = Math.ceil((1 - t) * (7 + (i % 4)));
    for (let j = 0; j < 5; j++) {
      const a = angle + (ground ? 0 : j * 0.05);
      const r = length - j * size * 0.62;
      ctx.fillStyle = FIRE[j];
      stamp(
        ctx,
        x + r * Math.cos(a),
        y + r * Math.sin(a) + (ground ? 20 * t * t : 0),
        Math.max(1, size - j)
      );
    }
  }
}

export class RedSpikeEffect {
  constructor() {
    this.path = [];
    this.reset();
  }

  reset() {
    this.path.length = 0;
    this.tracking = false;
    this.age = 0;
    this.burst = null;
  }

  get visible() {
    return this.tracking || this.path.length > 0 || this.burst !== null;
  }

  capture(ball, snap) {
    if (snap) {
      this.reset();
      return;
    }
    if (this.burst && ++this.burst.step >= 7) this.burst = null;
    if (ball.powerHitThisFrame && ball.redTrail) {
      this.reset();
      this.burst = { x: ball.x, y: ball.y, ground: false, step: 0 };
    } else if (this.tracking) {
      this.age++;
      this.path.unshift({ x: ball.previousX, y: ball.previousY });
      if (this.path.length > 10) this.path.pop();
      if (ball.redLanding) {
        this.burst = {
          x: ball.punchEffectX,
          y: ball.punchEffectY,
          ground: true,
          step: -1,
        };
      }
    } else {
      this.path.length = 0;
    }
    this.tracking = ball.redTrail;
  }

  draw(ctx, head, fraction) {
    if (this.tracking || this.path.length) {
      ctx.globalAlpha = this.tracking ? 1 : 1 - fraction;
      comet(ctx, head, this.path, this.age + fraction);
      ctx.globalAlpha = 1;
    }
    if (this.burst && this.burst.step >= 0) {
      burst(ctx, this.burst, (this.burst.step + fraction) / 7);
    }
  }
}
