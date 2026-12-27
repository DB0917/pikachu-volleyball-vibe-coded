import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { PlayerSelection } from '../src/resources/js/selection.js';
import { PlayerState } from '../src/resources/js/player_state.js';

function setup(side = 0) {
  const game = new PikaPhysics(false, false);
  const players = [game.player1, game.player2];
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  const pick = new PlayerSelection(false);
  pick.update({ yDirection: 1 });
  pick.update({});
  pick.update({ yDirection: 1 });
  assert.equal(pick.skill.id, 'time-stop');
  players.forEach((p) => pick.apply(p));
  for (const { skill } of players)
    for (let i = 0; i < skill.requiredWins; i++) skill.recordWin();
  const input = inputs[side];
  input.skillHit = 1;
  const step = (fps = 25) => {
    const landed = game.runEngineForNextFrame(inputs, 1 / fps);
    for (const keys of inputs) keys.skillHit = 0;
    return landed;
  };
  return {
    game,
    input,
    player: players[side],
    other: players[1 - side],
    rival: inputs[1 - side],
    ball: game.ball,
    step,
  };
}

for (const side of [0, 1]) {
  test(`time stop freezes the world for exactly five seconds for ${
    side + 1
  }P`, () => {
    for (const fps of [20, 25, 30]) {
      const { game, input, player, other, rival, ball, step } = setup(side);
      Object.assign(ball, {
        x: 155,
        y: 46,
        xVelocity: 9,
        yVelocity: -5,
        punchEffectRadius: 12,
      });
      const dx = side ? -1 : 1;
      input.xDirection = dx;
      input.yDirection = -1;
      rival.xDirection = -dx;
      rival.yDirection = -1;
      Object.assign(other, {
        y: 120,
        yVelocity: -9,
        state: PlayerState.JUMPING,
      });
      const frozenBall = JSON.stringify(ball);
      const frozenRival = JSON.stringify(other);
      const start = player.x;
      for (let i = 0; i < fps * 5; i++) {
        assert.equal(step(fps), false);
        if (i === 0) {
          assert.equal(player.x, start + dx * 6);
          assert.equal(player.y, 228);
          assert.equal(player.skill.remaining, 3);
          input.yDirection = 0;
        }
        assert.equal(game.timeStop.side, side);
        assert.equal(JSON.stringify(ball), frozenBall);
        assert.equal(JSON.stringify(other), frozenRival);
      }
      assert.equal(player.x, side ? player.bounds.left : player.bounds.right);
      step(fps);
      assert.equal(game.timeStop, null);
      assert.deepEqual(
        [ball.x, ball.y, ball.xVelocity, ball.yVelocity],
        [164, 41, 9, -4]
      );
      assert.equal(other.y, 111);
    }
  });

  test(`a ${
    side + 1
  }P spike releases time at contact with normal directional control`, () => {
    const { game, input, player, ball, step } = setup(side);
    const dx = side ? -1 : 1;
    Object.assign(ball, {
      x: player.x + dx * 50,
      y: 180,
      xVelocity: -dx * 13,
      yVelocity: 6,
    });
    input.xDirection = dx;
    input.yDirection = -1;
    step();
    input.powerHit = 1;
    input.yDirection = 1;
    step();
    assert.ok(game.timeStop);
    assert.equal(ball.powerHitThisFrame, false);
    input.powerHit = 0;
    step();
    assert.equal(game.timeStop, null);
    assert.equal(ball.powerHitThisFrame, true);
    assert.equal(ball.xVelocity, 20 * dx);
    assert.equal(ball.yVelocity, 30);
    const hitX = ball.x;
    step();
    assert.equal(ball.x, hitX + 20 * dx);
    assert.equal(ball.powerHitThisFrame, false);
  });
}

test('a normal return ends time stop, a swing alone does not, cooldown blocks recast', () => {
  const { game, player, ball, input, step } = setup();
  Object.assign(ball, { x: 78, y: 232, yVelocity: 8 });
  input.xDirection = 1;
  step();
  assert.ok(game.timeStop);
  step();
  assert.equal(game.timeStop, null);
  assert.equal(ball.powerHitThisFrame, false);
  assert.ok(ball.yVelocity < 0);
  player.skill.recordWin();
  player.skill.recordWin();
  input.skillHit = 1;
  step();
  assert.equal(game.timeStop, null);
  player.skill.recordWin();
  // Put the ball out of reach so this swing really misses.
  Object.assign(ball, { x: 175, y: 120 });
  input.skillHit = 1;
  step();
  assert.ok(game.timeStop);
  input.yDirection = -1;
  input.powerHit = 1;
  step();
  assert.equal(player.state, PlayerState.POWER_HIT);
  assert.ok(game.timeStop);
});

test('a simultaneous cast favours the ball side and never spends the frozen skill', () => {
  for (const side of [0, 1]) {
    const { game, ball, other, rival, step } = setup(side);
    ball.x = side ? 340 : 90;
    rival.skillHit = 1;
    step();
    assert.equal(game.timeStop.side, side);
    rival.skillHit = 1;
    step();
    assert.equal(game.timeStop.side, side);
    assert.equal(other.skill.remaining, 0);
  }
});

test('a frozen ball cannot land, and the empty test court cannot cast', () => {
  const { game, ball, rival, step } = setup();
  game.soloSide = 0;
  Object.assign(ball, { x: 334, y: 252, yVelocity: 5 });
  for (let i = 0; i < 125; i++) assert.equal(step(), false);
  rival.skillHit = 1;
  assert.equal(step(), true);
  assert.equal(game.timeStop, null);
  assert.equal(ball.yVelocity, -5);
});
