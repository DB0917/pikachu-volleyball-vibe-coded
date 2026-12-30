import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { SKILLS, REVERSAL_DURATION } from '../src/resources/js/skills.js';
import { reversalFrame } from '../src/resources/js/reversal_effect.js';

function setup() {
  const game = new PikaPhysics(false, false);
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  for (const player of [game.player1, game.player2]) {
    player.skill = SKILLS.find((s) => s.id === 'reversal').create();
    player.skill.recordWin();
    player.skill.recordWin();
  }
  Object.assign(game.ball, { x: 310, y: 90, xVelocity: 12.5, yVelocity: -8 });
  inputs[0].skillHit = 1;
  return {
    game,
    inputs,
    step: (fps = 25) => game.runEngineForNextFrame(inputs, 1 / fps),
  };
}

test('reversal holds the court and preserves speed through the release tick', () => {
  for (const fps of [20, 25, 30, 60]) {
    const { game, inputs, step } = setup();
    const { ball, player2 } = game;
    inputs[1].xDirection = 1;
    const x = player2.x;
    step(fps);
    assert.ok(game.reversal);
    const frames = Math.ceil(REVERSAL_DURATION * fps);
    for (let i = 0; i < frames; i++) {
      assert.deepEqual(
        [ball.x, ball.y, ball.xVelocity, ball.yVelocity, player2.x],
        [310, 90, 12.5, -8, x]
      );
      step(fps);
    }
    assert.equal(game.reversal, null);
    assert.deepEqual(
      [ball.x, ball.y, ball.xVelocity, ball.yVelocity],
      [310, 90, -12.5, 8]
    );
    assert.equal(game.player1.skill.remaining, 2);
    step(fps);
    assert.ok(ball.x < 310);
  }
});

test('nearest half wins, recall cancels a pending cast', () => {
  const { game, inputs, step } = setup();
  inputs[1].skillHit = 1;
  step();
  assert.equal(game.player1.skill.remaining, 0);
  assert.equal(game.player2.skill.remaining, 2);
  game.soloSide = 1;
  game.recallBall();
  assert.equal(game.reversal, null);
  assert.equal(game.ball.yVelocity, 1);
});

test('no charge is spent on zero velocity or during time stop', () => {
  const { game, step } = setup();
  game.ball.xVelocity = game.ball.yVelocity = 0;
  step();
  assert.equal(game.reversal, null);
  game.timeStop = { side: 1, remaining: 3 };
  step();
  assert.equal(game.reversal, null);
  assert.equal(game.player1.skill.remaining, 0);
});

test('arrow rests at each of six detents, ending opposite the velocity', () => {
  for (const [i, t] of [0, 0.64, 0.83, 1.02, 1.2, 1.34, 1.56].entries()) {
    const { angle, base, steps } = reversalFrame(
      { vx: -5, vy: 7, elapsed: t },
      0
    );
    assert.equal(steps, i);
    assert.ok(Math.abs(angle - base - (i * Math.PI) / 6) < 1e-9);
  }
});

test('CPU reverses an incoming ball on its own half for either side', () => {
  for (const side of [0, 1]) {
    const { game, inputs, step } = setup();
    const cpu = side ? game.player2 : game.player1;
    cpu.isComputer = true;
    inputs[0].skillHit = 0;
    Object.assign(game.ball, {
      x: side ? 285 : 147,
      y: 114,
      xVelocity: side ? 8 : -8,
      yVelocity: 8,
    });
    step();
    assert.ok(game.reversal);
    assert.equal(cpu.skill.remaining, 2);
  }
});
