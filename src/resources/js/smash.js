// Both players can hit at x = 216. Live shots and CPU predictions must
// use the hitter's side, even for a ball exactly on the centre line.
export function spikeVelocity(player, ball, horizontal, vertical) {
  return {
    x: (player.isPlayer2 ? -1 : 1) * (Math.abs(horizontal) + 1) * 10,
    y: Math.max(15, Math.abs(ball.yVelocity)) * vertical * 2,
  };
}

// The contact step shows frame 0. Only frames 1 and 2 cost extra ticks.
const FLASH_FRAMES = 3;
const SPARK_FRAMES = 5;

export class SmashImpact {
  constructor() {
    this.reset();
  }

  reset() {
    this.frame = -1;
    this.fire = false;
    this.blast = false;
    this.sniper = null;
  }

  get holding() {
    return this.frame >= 0 && this.frame < FLASH_FRAMES - 1;
  }

  get flashing() {
    return this.frame >= 0 && this.frame < FLASH_FRAMES;
  }

  flashProgress(fraction) {
    return (this.frame + fraction) / FLASH_FRAMES;
  }

  // Camera only. Alternate direction at 60 Hz, settling before play resumes.
  shake(fraction) {
    if (!this.flashing) return [0, 0];
    const t = this.flashProgress(fraction);
    const kick = 5 * (1 - t);
    return [
      Math.round(Math.sign(Math.cos(this.angle)) * kick * Math.cos(t * 20)),
      Math.round(kick * Math.cos(t * 17 + 0.5)),
    ];
  }

  get sparkFrame() {
    return this.frame - FLASH_FRAMES;
  }

  start(ball) {
    // Red spikes and sniper shots share the downward smash timing at any angle.
    this.fire = Boolean(ball.redTrail);
    this.blast = Boolean(ball.fishingBlast);
    this.sniper = ball.sniperShot || null;
    if (!this.sniper && !this.fire && !this.blast && ball.yVelocity <= 0) {
      this.reset();
      return;
    }
    this.x = ball.x;
    this.y = ball.y;
    this.angle = Math.atan2(ball.yVelocity, ball.xVelocity);
    this.frame = 0;
  }

  advance() {
    if (this.frame < 0) return;
    this.frame++;
    if (this.frame >= FLASH_FRAMES + SPARK_FRAMES) this.reset();
  }
}
