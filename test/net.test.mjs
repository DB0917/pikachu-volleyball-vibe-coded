import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { PlayerState } from '../src/resources/js/player_state.js';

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

test('rising shots still reflect off the shaft before clearing the centre', () => {
  const { ball } = shot(188, 200, 28, -30, { sniperFlight: true });
  assert.equal(ball.x, 166);
  assert.equal(ball.xVelocity, -28);
  assert.equal(ball.y, 170);
});

test('shots clipping only the corners of the old rectangle clear the cap', () => {
  for (const dir of [1, -1]) {
    const rising = shot(216 - dir * 28, 184, dir * 28, -20).ball;
    assert.equal(rising.x, 216);
    assert.equal(rising.xVelocity, dir * 28);
    const falling = shot(216 - dir * 4, 146, dir * 20, 31).ball;
    assert.equal(falling.y, 177);
    assert.equal(falling.yVelocity, 32);
    assert.equal(falling.xVelocity, dir * 20);
  }
});

test('a spike struck on the centre line travels toward the opponent on both halves', () => {
  for (const side of [0, 1]) {
    const game = new PikaPhysics(false, false);
    const inputs = [new PikaUserInput(), new PikaUserInput()];
    const player = side ? game.player2 : game.player1;
    const dir = side ? -1 : 1;
    Object.assign(player, {
      x: 216 - dir * 32,
      y: 110,
      state: PlayerState.JUMPING,
    });
    Object.assign(game.ball, { x: 216, y: 115, yVelocity: 1 });
    Object.assign(inputs[side], {
      xDirection: dir,
      yDirection: 1,
      powerHit: 1,
    });
    game.runEngineForNextFrame(inputs);
    assert.equal(game.ball.xVelocity, dir * 20);
    assert.equal(game.ball.yVelocity, 30);
    for (let i = 0; i < 3; i++) game.runEngineForNextFrame(inputs);
    assert.equal(game.ball.x, 216 + dir * 60);
    assert.ok(game.ball.yVelocity > 0);
  }
});

test('a steep shot grazing the far shoulder deflects outward on either side', () => {
  for (const dir of [-1, 1]) {
    const { ball } = shot(216, 150, dir * 12, 50);
    assert.equal(ball.x, 216 + dir * 29);
    assert.equal(ball.y, 183);
    assert.equal(ball.xVelocity, dir * 50);
    assert.equal(ball.yVelocity, 13);
  }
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
