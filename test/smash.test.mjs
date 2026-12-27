import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { PikaKeyboard } from '../src/resources/js/keyboard.js';
import { SmashImpact } from '../src/resources/js/smash.js';

test('ordinary smash shake alternates only during the downward flash and returns to zero', () => {
  const impact = new SmashImpact();
  for (const yVelocity of [-30, 0, 30]) {
    const ball = { x: 100, y: 120, xVelocity: 20, yVelocity };
    impact.start(ball);
    if (yVelocity > 0) {
      assert.ok(impact.shake(0)[0] > 0);
      assert.ok(impact.shake(0.45)[0] < 0);
      assert.equal(impact.x, ball.x);
      assert.equal(impact.y, ball.y);
      for (let i = 0; i < 3; i++) impact.advance();
    }
    assert.deepEqual(impact.shake(0), [0, 0]);
  }
});

test('a smash needs contact and only fires once, even on a counter-smash', () => {
  const physics = new PikaPhysics(false, false);
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  const { ball, player1 } = physics;
  inputs[0].yDirection = -1;
  inputs[0].powerHit = 1;
  physics.runEngineForNextFrame(inputs);
  assert.equal(ball.powerHitThisFrame, false);

  inputs[0].powerHit = 0;
  inputs[0].yDirection = 0;
  ball.isPowerHit = true;
  ball.x = player1.x + 10;
  ball.y = player1.y;
  physics.runEngineForNextFrame(inputs);
  assert.equal(ball.powerHitThisFrame, true);
  assert.equal(ball.xVelocity, 10);
  assert.equal(ball.yVelocity, 0);
  physics.runEngineForNextFrame(inputs);
  assert.equal(ball.isPowerHit, true);
  assert.equal(ball.powerHitThisFrame, false);
});

test('only downward ordinary power hits trigger the impact on either side', () => {
  for (const side of [0, 1]) {
    for (const direction of [-1, 0, 1]) {
      const physics = new PikaPhysics(false, false);
      const inputs = [new PikaUserInput(), new PikaUserInput()];
      const player = side === 0 ? physics.player1 : physics.player2;
      const ball = physics.ball;
      inputs[side].yDirection = -1;
      inputs[side].powerHit = 1;
      physics.runEngineForNextFrame(inputs);
      inputs[side].powerHit = 0;
      inputs[side].yDirection = direction;
      ball.x = player.x + (side === 0 ? 10 : -10);
      ball.y = player.y;
      physics.runEngineForNextFrame(inputs);
      assert.equal(ball.powerHitThisFrame, true);
      assert.equal(ball.isPowerHit, true);
      assert.equal(ball.sound.powerHit, true);

      const impact = new SmashImpact();
      impact.start(ball);
      assert.equal(impact.holding, direction === 1);
      assert.equal(impact.flashing, direction === 1);
      assert.equal(impact.frame, direction === 1 ? 0 : -1);
    }
  }
});

test('every red spike matches a downward smash for hit-stop, flash and shake', () => {
  for (const xVelocity of [-30, 30]) {
    for (const yVelocity of [-45, 0, 45]) {
      const normal = new SmashImpact();
      const fire = new SmashImpact();
      normal.start({ x: 118, y: 110, xVelocity, yVelocity: 30 });
      fire.start({ x: 118, y: 110, xVelocity, yVelocity, redTrail: true });
      for (let tick = 0; tick < 8; tick++) {
        assert.equal(fire.fire, true);
        assert.equal(fire.holding, normal.holding);
        assert.equal(fire.flashing, normal.flashing);
        assert.equal(fire.sparkFrame, normal.sparkFrame);
        for (const fraction of [0, 0.45, 0.9]) {
          assert.deepEqual(fire.shake(fraction), normal.shake(fraction));
          assert.equal(
            fire.flashProgress(fraction),
            normal.flashProgress(fraction)
          );
        }
        normal.advance();
        fire.advance();
      }
      assert.equal(fire.frame, -1);
      assert.equal(fire.fire, false);
    }
  }
});

test('ordinary contact and ground impacts do not trigger hit-stop', () => {
  const physics = new PikaPhysics(false, false);
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  const { ball, player2 } = physics;
  ball.initializeForNewRound(true);
  ball.y = player2.y;
  physics.runEngineForNextFrame(inputs);
  assert.ok(ball.yVelocity < 0);
  assert.equal(ball.powerHitThisFrame, false);
  ball.x = 290;
  ball.y = 252;
  ball.yVelocity = 1;
  assert.equal(physics.runEngineForNextFrame(inputs), true);
  assert.equal(ball.powerHitThisFrame, false);
});

test('the contact frame and two extra ticks flash, then five spark frames play', () => {
  const impact = new SmashImpact();
  const ball = { x: 344, y: 98, xVelocity: -20, yVelocity: 30 };
  impact.start(ball);
  assert.equal(impact.angle, Math.atan2(30, -20));
  for (let i = 0; i < 3; i++) {
    assert.equal(impact.flashing, true);
    assert.equal(impact.holding, i < 2);
    impact.advance();
  }
  ball.x = 324;
  for (let i = 0; i < 5; i++) {
    assert.equal(impact.x, 344);
    assert.equal(impact.flashing, false);
    assert.equal(impact.holding, false);
    assert.equal(impact.sparkFrame, i);
    impact.advance();
  }
  assert.equal(impact.frame, -1);
  impact.start(ball);
  impact.reset();
  assert.equal(impact.flashing, false);
  assert.equal(impact.holding, false);
});

test('hit-stop buffers a dive or jump once and never repeats a held attack', () => {
  global.window = new EventTarget();
  try {
    const keys = new PikaKeyboard('a', 'd', 'w', 's', 'z');
    keys.rightKey.isDown = keys.powerHitKey.isDown = true;
    keys.getInput(true);
    keys.rightKey.isDown = keys.powerHitKey.isDown = false;
    keys.getInput(true);
    keys.getInput();
    assert.equal(keys.xDirection, 1);
    assert.equal(keys.powerHit, 1);
    keys.getInput();
    assert.equal(keys.powerHit, 0);
    keys.upKey.isDown = true;
    keys.getInput(true);
    keys.upKey.isDown = false;
    keys.getInput();
    assert.equal(keys.yDirection, -1);
    keys.getInput();
    assert.equal(keys.yDirection, 0);
    keys.powerHitKey.isDown = true;
    keys.getInput();
    keys.getInput(true);
    keys.getInput();
    assert.equal(keys.powerHit, 0);
    keys.unsubscribe();
  } finally {
    delete global.window;
  }
});
