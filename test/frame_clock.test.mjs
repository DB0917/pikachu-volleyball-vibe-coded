import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FrameClock,
  RoundSlowMotion,
  SpriteMotion,
} from '../src/resources/js/frame_clock.js';
import { FpsCounter } from '../src/resources/js/fps_counter.js';
import { SmashImpact } from '../src/resources/js/smash.js';

function counter(normalFPS) {
  return {
    normalFPS,
    steps: 0,
    frames: 0,
    gameLoop() {
      this.steps++;
    },
    drawFrame(fraction) {
      assert.ok(fraction >= 0 && fraction < 1);
      this.frames++;
    },
  };
}

test('all speeds render at 60 FPS without speeding up the simulation', () => {
  for (const hz of [60, 90, 120, 144, 240]) {
    for (const speed of [20, 25, 30]) {
      const game = counter(speed);
      const clock = new FrameClock();
      for (let i = 0; i < hz * 10; i++) clock.advance(1000 / hz, game);
      assert.equal(game.frames, 600);
      assert.equal(game.steps, speed * 10);
    }
  }
});

test('late frames catch up, pause adds no elapsed time, speed changes keep the fraction', () => {
  const clock = new FrameClock();
  const game = counter(25);
  clock.advance(100, game);
  assert.equal(game.steps, 2);
  game.paused = true;
  for (let i = 0; i < 60; i++) clock.advance(1000 / 60, game);
  assert.equal(game.steps, 2);
  game.normalFPS = 30;
  game.paused = false;
  clock.advance(1000 / 60, game);
  assert.equal(game.steps, 3);
});

test('interpolation uses fixed endpoints and snaps on a serve', () => {
  const sprite = { x: 56, y: 0, visible: true };
  const motion = new SpriteMotion([sprite]);
  motion.capture();
  sprite.x = 76;
  sprite.y = 30;
  motion.capture();
  motion.draw(0.5);
  assert.deepEqual([sprite.x, sprite.y], [66, 15]);
  motion.draw(0.8);
  assert.deepEqual([sprite.x, sprite.y], [72, 24]);
  sprite.x = 376;
  sprite.y = 0;
  motion.capture(true);
  motion.draw(0.1);
  assert.deepEqual([sprite.x, sprite.y], [376, 0]);
});

test('landing completes at normal speed before six uninterrupted slow steps', () => {
  for (const speed of [20, 25, 30]) {
    const slow = new RoundSlowMotion();
    slow.start(speed);
    assert.equal(slow.fraction(0.75), 0.75);
    const interval = speed / 5;
    for (let step = 0; step < 6; step++) {
      for (let tick = 0; tick < interval; tick++) {
        assert.equal(slow.advance(), tick === 0);
        assert.equal(slow.active, true);
        assert.equal(slow.fraction(0.5), (tick + 0.5) / interval);
      }
    }
    assert.equal(slow.advance(), false);
    assert.equal(slow.active, false);
    assert.equal(slow.fraction(0.25), 0.25);
  }
});

test('FPS counts rendered frames at high refresh rates and includes stalls', () => {
  const label = {};
  const fps = new FpsCounter(label);
  assert.equal(label.hidden, true);
  fps.setEnabled(true);
  const clock = new FrameClock();
  const game = counter(25);
  for (let i = 1; i <= 120; i++) {
    if (clock.advance(1000 / 120, game)) fps.record((i * 1000) / 120);
  }
  assert.equal(label.textContent, '60 FPS');
  fps.setEnabled(false);
  fps.setEnabled(true);
  assert.equal(label.hidden, false);
  assert.equal(label.textContent, '-- FPS');
  for (let i = 0; i <= 15; i++) fps.record(2000 + i * (1000 / 60));
  fps.record(2500);
  assert.equal(label.textContent, '32 FPS');
});

test('the 120 ms downward smash flash animates between simulation steps', () => {
  const clock = new FrameClock();
  const impact = new SmashImpact();
  const progress = [];
  const game = {
    normalFPS: 25,
    gameLoop() {
      impact.advance();
    },
    drawFrame(fraction) {
      if (impact.flashing) progress.push(impact.flashProgress(fraction));
    },
  };
  impact.start({ x: 100, y: 150, xVelocity: 20, yVelocity: 30 });
  for (let i = 0; i < 12; i++) clock.advance(1000 / 60, game);
  assert.equal(progress.length, 7);
  assert.equal(new Set(progress).size, 7);
});
