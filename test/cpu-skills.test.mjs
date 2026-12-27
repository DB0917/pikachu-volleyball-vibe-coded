import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { PlayerState } from '../src/resources/js/player_state.js';
import { SKILLS, SNIPER_AIM_TIME } from '../src/resources/js/skills.js';

function setup(side, id) {
  const game = new PikaPhysics(side === 0, side === 1);
  const player = side ? game.player2 : game.player1;
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  const mirror = (x) => (side ? 432 - x : x);
  const skill = SKILLS.find((entry) => entry.id === id);
  player.skill = skill.create();
  player.skillId = id;
  const charge = () => {
    for (let i = 0; i < skill.requiredWins; i++) game.recordRoundWinner(side);
  };
  return {
    game,
    player,
    ball: game.ball,
    mirror,
    charge,
    step: (allowSkills = true) =>
      game.runEngineForNextFrame(inputs, 0.04, allowSkills),
  };
}

test('CPU saves dash until it has a win and a distant defensive ball', () => {
  for (const side of [0, 1]) {
    const { player, ball, mirror, charge, step } = setup(side, 'dash');
    Object.assign(ball, { x: mirror(155), y: 155, xVelocity: 0, yVelocity: 9 });
    step();
    assert.equal(player.dash, null);
    charge();
    step();
    assert.ok(player.dash);
    assert.equal(player.skill.remaining, 1);
  }
});

test('CPU boosts an airborne contact with red spike', () => {
  for (const side of [0, 1]) {
    const { player, ball, mirror, charge, step } = setup(side, 'red-spike');
    charge();
    Object.assign(player, {
      x: mirror(173),
      y: 115,
      state: PlayerState.JUMPING,
    });
    Object.assign(ball, { x: mirror(190), y: 113, xVelocity: 0, yVelocity: 2 });
    step();
    assert.ok(ball.redTrail);
    assert.equal(player.skill.remaining, 2);
  }
});

test('CPU freezes a threatening ball and moves to break the freeze with a return', () => {
  for (const side of [0, 1]) {
    const { game, player, ball, mirror, charge, step } = setup(
      side,
      'time-stop'
    );
    charge();
    Object.assign(ball, {
      x: mirror(121),
      y: 215,
      xVelocity: 0,
      yVelocity: 12,
    });
    step();
    assert.equal(game.timeStop.side, side);
    for (let i = 0; i < 24 && game.timeStop; i++) step();
    assert.equal(game.timeStop, null);
    assert.ok(ball.yVelocity < 0);
    assert.equal(player.skill.remaining, 3);
  }
});

test('CPU gives sniper its mandatory warning and releases at an open angle', () => {
  for (const side of [0, 1]) {
    const { player, ball, mirror, charge, step } = setup(side, 'sniper');
    charge();
    for (let i = 0; i < 30 && !ball.sniperShot; i++) {
      // Feed a reachable shot during the hold without ending the rally.
      player.x = mirror(152);
      Object.assign(ball, {
        x: mirror(270),
        y: 155,
        xVelocity: 0,
        yVelocity: 0,
      });
      step();
      if (i * 0.04 < SNIPER_AIM_TIME) assert.equal(ball.sniperShot, null);
    }
    assert.ok(ball.sniperShot);
    assert.equal(ball.sniperShot.side, side);
    assert.equal(player.skill.remaining, 2);
  }
});

test('CPU casts and completes fishing TNT and cannot initiate after a point', () => {
  for (const side of [0, 1]) {
    const { game, ball, player, mirror, charge, step } = setup(
      side,
      'fishing-tnt'
    );
    charge();
    Object.assign(ball, { x: mirror(170), y: 26, xVelocity: 0, yVelocity: 0 });
    step(false);
    assert.equal(game.fishing, null);
    step();
    assert.equal(game.fishingCue, 'fishingCast');
    for (let i = 0; i < 28 && !ball.fishingBlast; i++) step();
    assert.ok(ball.fishingBlast);
    assert.ok(ball.yVelocity > 0);
    assert.equal(player.skill.remaining, 3);
  }
});
