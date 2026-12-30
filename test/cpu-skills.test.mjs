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
    assert.equal(player.dash, null);
    step();
    assert.ok(player.dash);
    assert.equal(player.skill.remaining, 1);
    for (let i = 0; i < 3; i++) step();
    assert.equal(player.isCollisionWithBallHappened, true);
  }
});

test('CPU separates after a bump then spends one dash to spike the rising ball', () => {
  for (const side of [0, 1]) {
    const { player, ball, mirror, charge, step } = setup(side, 'dash');
    charge();
    player.x = mirror(108);
    Object.assign(ball, { x: mirror(124), y: 205, xVelocity: 0, yVelocity: 8 });
    step();
    assert.equal(player.isCollisionWithBallHappened, true);
    assert.equal(ball.powerHitThisFrame, false);
    step();
    assert.equal(player.isCollisionWithBallHappened, false);
    assert.equal(player.skill.charges, 1);
    const firstX = player.x;
    for (let i = 0; i < 12 && !ball.powerHitThisFrame; i++) step();
    assert.ok(mirror(player.x) > mirror(firstX));
    assert.equal(player.dash.dy, -1);
    assert.equal(player.skill.charges, 0);
    assert.equal(ball.powerHitThisFrame, true);
    assert.ok(ball.yVelocity > 0);
    assert.ok(mirror(ball.expectedLandingPointX) > 216);
  }
});

test('CPU feeds a slow flat shot then chases sideways and cuts it down', () => {
  for (const side of [0, 1]) {
    const { player, ball, mirror, charge, step } = setup(side, 'dash');
    charge();
    Object.assign(player, {
      x: mirror(106),
      y: 108,
      state: PlayerState.JUMPING,
    });
    Object.assign(ball, { x: mirror(126), y: 95, yVelocity: 1 });
    step();
    assert.equal(ball.powerHitThisFrame, true);
    assert.equal(Math.abs(ball.xVelocity), 10);
    assert.equal(ball.yVelocity, 0);
    assert.equal(player.skill.charges, 1);
    step();
    for (let i = 0; i < 12 && !ball.powerHitThisFrame; i++) step();
    assert.equal(player.dash.dx, side ? -1 : 1);
    assert.equal(ball.powerHitThisFrame, true);
    assert.ok(ball.yVelocity > 0);
    assert.ok(mirror(ball.expectedLandingPointX) > 216);
    assert.equal(player.skill.charges, 0);
  }
});

test('CPU cancels the chase when the ball changes course or the defender covers the finish', () => {
  for (const side of [0, 1]) {
    for (const deflected of [true, false]) {
      const { player, game, ball, mirror, charge, step } = setup(side, 'dash');
      const opponent = side ? game.player1 : game.player2;
      charge();
      player.x = mirror(108);
      Object.assign(ball, { x: mirror(124), y: 205, yVelocity: 8 });
      step();
      assert.ok(player.dashCombo);
      if (deflected) ball.xVelocity = 0;
      else opponent.x = mirror(290);
      for (let i = 0; i < 12; i++) step();
      assert.equal(player.dashCombo, null);
      assert.equal(player.skill.charges, 1);
    }
  }
});

test('CPU keeps even a full stock for routine catches and low-value chases', () => {
  for (const side of [0, 1]) {
    for (const [x, y, vy] of [
      [105, 175, 7],
      [48, 164, -7],
      [155, 100, 5],
    ]) {
      const { player, game, ball, mirror, step } = setup(side, 'dash');
      game.skillCooldownMode = 'time';
      Object.assign(ball, { x: mirror(x), y, yVelocity: vy });
      step();
      assert.equal(player.dash, null);
      assert.equal(player.skill.charges, 3);
    }
  }
});

test('CPU can aim on a later step of its last airborne dash', () => {
  for (const side of [0, 1]) {
    const { player, ball, mirror, charge, step } = setup(side, 'dash');
    charge();
    Object.assign(player, {
      x: mirror(60),
      y: 120,
      state: PlayerState.JUMPING,
    });
    Object.assign(ball, { x: mirror(180), y: 94, yVelocity: 1 });
    step();
    assert.equal(player.dash.dx, side ? -1 : 1);
    assert.equal(player.skill.charges, 0);
    assert.equal(ball.powerHitThisFrame, false);
    step();
    step();
    assert.equal(ball.powerHitThisFrame, true);
    assert.ok(mirror(ball.expectedLandingPointX) > 216);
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

test('CPU saves time stop on easy catches, reachable fast balls and outgoing shots', () => {
  for (const side of [0, 1]) {
    for (const [x, y, vx, vy] of [
      [36, 200, 0, 15],
      [100, 165, -10, 15],
      [175, 90, 18, 5],
      [95, 100, 0, 3],
    ]) {
      const { game, player, ball, mirror, charge, step } = setup(
        side,
        'time-stop'
      );
      charge();
      Object.assign(ball, {
        x: mirror(x),
        y,
        xVelocity: side ? -vx : vx,
        yVelocity: vy,
      });
      step();
      assert.equal(game.timeStop, null);
      assert.equal(player.skill.remaining, 0);
    }
  }
});

test('CPU freezes a fast unreachable shot, approaches and spikes to the other half', () => {
  for (const side of [0, 1]) {
    const { game, ball, mirror, charge, step } = setup(side, 'time-stop');
    charge();
    Object.assign(ball, {
      x: mirror(164),
      y: 136,
      xVelocity: 0,
      yVelocity: 20,
    });
    step();
    assert.equal(game.timeStop.side, side);
    for (let i = 0; i < 35 && game.timeStop; i++) step();
    assert.equal(game.timeStop, null);
    assert.equal(ball.powerHitThisFrame, true);
    assert.ok(mirror(ball.expectedLandingPointX) > 216);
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
