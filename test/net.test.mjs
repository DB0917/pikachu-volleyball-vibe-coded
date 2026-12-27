import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';

function shot(x, y, xVelocity, yVelocity, flags = {}) {
  const game = new PikaPhysics(false, false);
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  Object.assign(game.ball, { x, y, xVelocity, yVelocity }, flags);
  const step = () => game.runEngineForNextFrame(inputs);
  step();
  return { ball: game.ball, step };
}

test('both net faces reflect the remaining travel for all shot types', () => {
  for (const direction of [-1, 1]) {
    for (const flags of [{}, { redTrail: true }, { sniperFlight: true }]) {
      const { ball } = shot(
        216 - direction * 30,
        200,
        direction * 36,
        0,
        flags
      );
      assert.equal(ball.xVelocity, -direction * 36);
      assert.equal(ball.x, 216 - direction * 56);
    }
  }
});

test('rising shots cannot pass through a net face before clearing the centre', () => {
  const { ball } = shot(188, 184, 28, -20, { sniperFlight: true });
  assert.equal(ball.x, 166);
  assert.equal(ball.xVelocity, -28);
  assert.equal(ball.y, 164);
});

test('a steep shot hits the cap even when its endpoint is outside the net', () => {
  const { ball } = shot(212, 170, 32, 32);
  assert.equal(ball.x, 244);
  assert.equal(ball.y, 150);
  assert.equal(ball.yVelocity, -31);
});

test('a descending ball that clears the far edge keeps its speed', () => {
  const { ball } = shot(222, 160, 36, 20);
  assert.equal(ball.x, 258);
  assert.equal(ball.y, 180);
  assert.equal(ball.xVelocity, 36);
  assert.equal(ball.yVelocity, 21);
});

test('landing prediction includes the same fast net rebound as live play', () => {
  const { ball, step } = shot(150, 210, 30, 8, { redTrail: true });
  const predicted = ball.expectedLandingPointX;
  for (let i = 0; i < 10; i++) {
    if (step()) {
      assert.equal(ball.x, predicted);
      assert.ok(ball.x < 191);
      return;
    }
  }
  assert.fail('ball did not land');
});
