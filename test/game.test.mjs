import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ASSETS_PATH, PLAYER_FRAMES } from '../src/resources/js/assets_path.js';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { PlayerState } from '../src/resources/js/player_state.js';

const { frames } = JSON.parse(
  readFileSync('src/resources/assets/images/sprite_sheet.json', 'utf8')
);

test('the atlas contains all player poses, ball frames and score digits', () => {
  const textures = ASSETS_PATH.TEXTURES;
  for (const state of Object.values(PlayerState)) {
    assert.ok(PLAYER_FRAMES[state].length > 0);
    for (const path of PLAYER_FRAMES[state]) {
      assert.ok(frames[path], path);
    }
  }
  for (let i = 0; i < 5; i++) {
    assert.ok(frames[textures.BALL(i)]);
  }
  for (let i = 0; i < 10; i++) {
    assert.ok(frames[textures.NUMBER(i)]);
  }
  for (const path of Object.values(textures)) {
    if (typeof path === 'string') assert.ok(frames[path], path);
  }
});

function newRound() {
  const physics = new PikaPhysics(false, false);
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  return {
    physics,
    input: inputs[0],
    step: () => physics.runEngineForNextFrame(inputs),
  };
}

test('jumping into a power hit keeps its original timing', () => {
  const { physics, input, step } = newRound();
  const player = physics.player1;
  input.yDirection = -1;
  step();
  assert.equal(player.state, PlayerState.JUMPING);
  assert.equal(player.y, 228);
  input.yDirection = 0;
  input.powerHit = 1;
  for (const frame of [0, 0, 0, 0, 0, 1, 2, 3, 4]) {
    step();
    input.powerHit = 0;
    assert.equal(player.state, PlayerState.POWER_HIT);
    assert.equal(player.frameNumber, frame);
  }
  step();
  assert.equal(player.state, PlayerState.JUMPING);
});

test('a dive locks movement until recovery', () => {
  const { physics, input, step } = newRound();
  const player = physics.player1;
  input.xDirection = 1;
  input.powerHit = 1;
  step();
  input.powerHit = 0;
  input.xDirection = -1;
  step();
  assert.equal(player.state, PlayerState.DIVING);
  assert.equal(player.x, 50);
  for (let i = 0; i < 11; i++) step();
  assert.equal(player.state, PlayerState.LYING_DOWN);
  const landingX = player.x;
  for (let i = 0; i < 5; i++) step();
  assert.equal(player.x, landingX);
  assert.equal(player.state, PlayerState.NORMAL);
  step();
  assert.equal(player.x, landingX - 6);
});

test('a final-point dive resolves every pose through the game-end animation', () => {
  const { physics, input, step } = newRound();
  const player = physics.player1;
  player.delayBeforeNextFrame = 3;
  input.xDirection = 1;
  input.powerHit = 1;
  step();
  input.powerHit = 0;
  player.gameEnded = true;
  physics.player2.gameEnded = true;
  physics.player2.isWinner = true;
  for (let i = 0; i < 45; i++) {
    step();
    for (const { state, frameNumber } of [player, physics.player2]) {
      assert.ok(
        frames[PLAYER_FRAMES[state][frameNumber]],
        [state, frameNumber].join('/')
      );
    }
  }
  assert.equal(player.state, PlayerState.LOST);
  assert.equal(physics.player2.state, PlayerState.WON);
});

test('ground impact shrinks once per step without a renderer', () => {
  const { physics, step } = newRound();
  const ball = physics.ball;
  ball.x = 120;
  ball.y = 252;
  ball.yVelocity = 16;
  assert.equal(step(), true);
  assert.equal(ball.x, 120);
  assert.equal(ball.punchEffectRadius, 18);
  for (const radius of [16, 14, 12, 10, 8, 6, 4, 2, 0, 0]) {
    assert.equal(step(), false);
    assert.equal(ball.punchEffectRadius, radius);
  }
  ball.initializeForNewRound(true);
  assert.equal(ball.x, 376);
  assert.equal(ball.y, 0);
});
