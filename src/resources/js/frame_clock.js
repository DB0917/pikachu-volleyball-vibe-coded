const DISPLAY_FPS = 60;

// Keep fractional time: Pixi 6's maxFPS limiter rounds elapsed milliseconds
// down, which can skip refreshes at 16.67 ms. deltaMS is already capped by Pixi.
export class FrameClock {
  constructor() {
    this.displayFrames = 0.05; // tolerate jitter around the refresh boundary
    this.steps = 0;
  }

  /** @param {number} elapsedMS
   * @param {import('./pikavolley.js').PikachuVolleyball} game
   * @returns {boolean} Whether a new frame is ready to present.
   */
  advance(elapsedMS, game) {
    this.displayFrames += (elapsedMS * DISPLAY_FPS) / 1000;
    if (!game.paused) this.steps += (elapsedMS * game.normalFPS) / 1000;
    if (this.displayFrames < 1) return false;
    // Keep a late refresh's remainder without scheduling a burst of redraws.
    this.displayFrames = Math.min(0.99, this.displayFrames - 1);

    if (!game.paused) {
      while (this.steps >= 1 - 1e-9) {
        game.gameLoop();
        this.steps = Math.max(0, this.steps - 1);
      }
      game.drawFrame(this.steps);
    }
    return true;
  }
}

// Interpolate the landing at normal speed, then play six 200 ms steps.
// Lock the interval for this replay so a speed change cannot rewind a step.
export class RoundSlowMotion {
  constructor() {
    this.reset();
  }

  reset() {
    this.ticks = 0;
    this.ticksPerStep = 0;
  }

  start(normalFPS) {
    this.ticks = 0;
    this.ticksPerStep = normalFPS / 5;
  }

  get active() {
    return this.ticksPerStep > 0;
  }

  // The first tick after landing immediately supplies the next endpoint.
  advance() {
    if (this.ticks === 6 * this.ticksPerStep) {
      this.reset();
      return false;
    }
    const step = this.ticks % this.ticksPerStep === 0;
    this.ticks++;
    return step;
  }

  fraction(normalFraction) {
    if (this.ticks === 0) return normalFraction;
    const elapsed = (this.ticks - 1) % this.ticksPerStep;
    return (elapsed + normalFraction) / this.ticksPerStep;
  }
}

// Keep both simulation endpoints independent of the displayed coordinates.
export class SpriteMotion {
  constructor(sprites) {
    this.tracks = sprites.map((sprite) => ({
      sprite,
      x: sprite.x,
      y: sprite.y,
      fromX: sprite.x,
      fromY: sprite.y,
      visible: false,
    }));
  }

  capture(snap = false) {
    for (const track of this.tracks) {
      const { x, y } = track.sprite;
      // Snap on spawns, newly visible trails and clouds wrapping the court.
      const jump = snap || !track.visible || Math.abs(x - track.x) > 432;
      track.fromX = jump ? x : track.x;
      track.fromY = jump ? y : track.y;
      track.visible = track.sprite.visible;
      track.x = x;
      track.y = y;
    }
  }

  draw(fraction) {
    for (const { sprite, x, y, fromX, fromY } of this.tracks) {
      sprite.x = Math.round(fromX + (x - fromX) * fraction);
      sprite.y = Math.round(fromY + (y - fromY) * fraction);
    }
  }
}
