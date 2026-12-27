export const CAST_TIME = 0.28;
export const REEL_TIME = 0.4;
export const BLAST_TIME = REEL_TIME + 0.2;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export class FishingCast {
  constructor(side) {
    this.side = side;
    this.elapsed = 0;
    this.hook = null;
  }

  latch(ball, player) {
    this.hook = { x: ball.x, y: ball.y };
    this.throwOrigin = { x: player.x, y: player.y };
    this.target = { x: player.x, y: clamp(player.y - 78, 30, 72) };
    this.incomingSpeed = clamp(ball.xVelocity * (this.side ? -1 : 1), -22, 22);
    this.elapsed = 0;
    ball.isPowerHit = ball.powerHitThisFrame = false;
    ball.redTrail = ball.sniperFlight = false;
    ball.sound.powerHit = false;
    ball.punchEffectRadius = 0;
    ball.xVelocity = ball.yVelocity = 0;
  }

  reel(ball) {
    const { target } = this;
    const t = Math.min(1, this.elapsed / REEL_TIME);
    const progress = t * t * (3 - 2 * t);
    ball.previousX = ball.x;
    ball.previousY = ball.y;
    ball.x = this.hook.x + (target.x - this.hook.x) * progress;
    ball.y =
      this.hook.y +
      (target.y - this.hook.y) * progress -
      26 * Math.sin(Math.PI * t);
  }

  blast(ball, aim) {
    const forward = this.side ? -1 : 1;
    const localX = this.side ? 432 - ball.x : ball.x;
    const depth = 320 + 43 * aim * forward + this.incomingSpeed * 0.7;
    const desiredLanding = Math.round(clamp(depth, 259, 382));
    // A short shot from deep in the court needs more arc to clear the net.
    // If that angle is blocked, try the nearest reachable deeper landing.
    let vx, vy;
    for (let landing = desiredLanding; landing <= 382; landing++) {
      const distance = landing - localX;
      const minSteps = Math.max(9, Math.ceil(distance / 28) + 1);
      for (let steps = minSteps; ; steps++) {
        vx = distance / (steps - 1);
        vy = (254 - ball.y) / steps - (steps - 1) / 2;
        if (vy <= 0) break;
        const netTime = (241 - localX) / vx;
        const netY = ball.y + vy * netTime + (netTime * (netTime - 1)) / 2;
        if (netY <= 174) {
          this.launch(ball, vx * forward, vy);
          return;
        }
      }
    }
    // Deep, low-angle fallback. This stays above the net at legal anchors.
    const steps = 17;
    this.launch(
      ball,
      ((382 - localX) / (steps - 1)) * forward,
      (254 - ball.y) / steps - (steps - 1) / 2
    );
  }

  launch(ball, vx, vy) {
    ball.xVelocity = vx;
    ball.yVelocity = vy;
    ball.powerHitThisFrame = ball.isPowerHit = ball.fishingBlast = true;
    ball.previousX = ball.previousPreviousX = ball.x;
    ball.previousY = ball.previousPreviousY = ball.y;
  }
}
