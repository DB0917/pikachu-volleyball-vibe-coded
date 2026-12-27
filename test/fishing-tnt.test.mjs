import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { SKILLS } from '../src/resources/js/skills.js';
import { SmashImpact } from '../src/resources/js/smash.js';

function setup(side, fps = 25, solo = true) {
  const game = new PikaPhysics(false, false);
  if (solo) game.soloSide = side;
  const players = [game.player1, game.player2];
  const player = players[side];
  player.skill = SKILLS.find((skill) => skill.id === 'fishing-tnt').create();
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  const input = inputs[side];
  Object.assign(game.ball, {
    x: 216,
    y: 18,
    xVelocity: side ? -2 : 2,
    yVelocity: -1,
  });
  const step = () => {
    const landed = game.runEngineForNextFrame(inputs, 1 / fps);
    inputs.forEach((keys) => {
      keys.skillHit = 0;
    });
    return landed;
  };
  const until = (cue) => {
    for (let i = 0; i < fps; i++) {
      step();
      if (game.fishingCue === cue) return;
    }
    assert.fail('missing cue ' + cue);
  };
  return { game, ball: game.ball, player, input, inputs, step, until };
}

test('locks the ball and TNT at the catch, then blasts across either half', () => {
  for (const side of [0, 1]) {
    for (const fps of [20, 25, 30]) {
      for (const start of [side ? 400 : 32, side ? 248 : 184]) {
        const { game, ball, player, input, step, until } = setup(side, fps);
        player.x = start;
        input.skillHit = 1;
        step();
        assert.equal(game.fishingCue, 'fishingCast');
        const castX = ball.x;
        until('fishingReel');
        assert.notEqual(ball.x, castX);
        const cast = game.fishing;
        const anchor = Object.assign({}, cast.target);
        const origin = Object.assign({}, cast.throwOrigin);
        input.xDirection = start === 32 || start === 248 ? 1 : -1;
        until('fishingBlast');
        assert.equal(game.fishing, null);
        assert.notEqual(player.x, origin.x);
        assert.deepEqual(cast.throwOrigin, origin);
        assert.deepEqual(cast.target, anchor);
        assert.equal(ball.x, anchor.x);
        assert.equal(ball.y, anchor.y);
        assert.ok(ball.y < player.y);
        assert.ok(ball.yVelocity > 0);
        assert.equal(Math.sign(ball.xVelocity), side ? -1 : 1);
        const impact = new SmashImpact();
        impact.start(ball);
        assert.ok(impact.blast && impact.holding);
        input.xDirection = 0;
        for (let i = 0; i < 30 && !step(); i++) {
          assert.ok(ball.y <= 252);
        }
        assert.ok(side ? ball.x < 191 : ball.x > 241);
        assert.equal(ball.y, 252);
        assert.equal(player.skill.remaining, 0);
      }
    }
  }
});

test('blast depth responds to mirrored aim input and to incoming momentum', () => {
  function land(side, aim, incoming = 0, start = 110) {
    const { game, ball, player, input, until, step } = setup(side);
    const forward = side ? -1 : 1;
    player.x = side ? 432 - start : start;
    ball.xVelocity = incoming * forward;
    input.skillHit = 1;
    until('fishingReel');
    // The caster can move freely while choosing a depth.
    input.xDirection = aim * forward;
    until('fishingBlast');
    input.xDirection = 0;
    assert.equal(game.fishing, null);
    for (let i = 0; i < 30; i++) {
      if (step()) return side ? 432 - ball.x : ball.x;
    }
    assert.fail('the shot did not land');
  }
  for (const side of [0, 1]) {
    const near = land(side, -1);
    const middle = land(side, 0);
    const deep = land(side, 1);
    assert.ok(near > 241 && near < middle && middle < deep);
    assert.ok(land(side, 0, -10) < land(side, 0, 10));
    assert.ok(land(side, -1, 0, 32) > 241);
  }
});

test('an interrupted cast preserves the charge and a caught ball spends three wins', () => {
  const { game, ball, player, input, step, until } = setup(0, 25, false);
  input.skillHit = 1;
  step();
  assert.equal(game.fishing, null);
  for (let i = 0; i < 3; i++) game.recordRoundWinner(0);
  input.skillHit = 1;
  step();
  assert.equal(game.fishingCue, 'fishingCast');
  Object.assign(ball, { y: 252, yVelocity: 2 });
  assert.ok(step());
  assert.equal(game.fishing, null);
  assert.equal(player.skill.remaining, 0);
  Object.assign(ball, { y: 60, yVelocity: 0 });
  input.skillHit = 1;
  until('fishingReel');
  assert.equal(player.skill.remaining, 3);
  until('fishingBlast');
});

test('recall cancels a hooked ball and releases it at serve height', () => {
  const { game, ball, input, step, until } = setup(0);
  input.skillHit = 1;
  until('fishingReel');
  game.recallBall();
  assert.equal(game.fishing, null);
  assert.equal(ball.y, 0);
  step();
  assert.equal(ball.y, 1);
  assert.equal(ball.fishingBlast, false);
});
