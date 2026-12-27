import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { SKILLS } from '../src/resources/js/skills.js';

for (const side of [0, 1]) {
  test(`test court ${
    side + 1
  }P skips movement and collisions on the empty half`, () => {
    const game = new PikaPhysics(side === 1, side === 0);
    game.soloSide = side;
    const absent = side ? game.player1 : game.player2;
    const inputs = [new PikaUserInput(), new PikaUserInput()];
    inputs[1 - side].yDirection = -1;
    const { ball } = game;
    const x = absent.x;
    Object.assign(ball, { x, y: 230, yVelocity: 9 });
    let bounces = 0;
    for (let tick = 0; tick < 120; tick++) {
      if (game.runEngineForNextFrame(inputs)) {
        bounces++;
        assert.equal(ball.y, 252);
        assert.ok(ball.yVelocity < 0);
      }
      assert.equal(absent.isCollisionWithBallHappened, false);
      assert.equal(absent.x, x);
      assert.equal(absent.y, 244);
      assert.equal(ball.x, x);
    }
    assert.ok(bounces >= 3);
  });

  test(`recall on ${
    side + 1
  }P clears shot history and preserves the active dash`, () => {
    const game = new PikaPhysics(false, false);
    game.soloSide = side;
    const player = side ? game.player2 : game.player1;
    player.skill = SKILLS.find((s) => s.id === 'dash').create();
    const inputs = [new PikaUserInput(), new PikaUserInput()];
    Object.assign(inputs[side], { xDirection: side ? -1 : 1, skillHit: 1 });
    const { ball } = game;
    Object.assign(ball, { x: 260, y: 250, yVelocity: 6 });
    assert.equal(game.runEngineForNextFrame(inputs), true);
    assert.equal(player.dash.step, 1);
    const x = player.x;
    Object.assign(ball, {
      xVelocity: 30,
      rotation: 5,
      fineRotation: 50,
      redTrail: true,
      isPowerHit: true,
      powerHitThisFrame: true,
    });
    player.isCollisionWithBallHappened = true;
    game.recallBall();
    const serveX = side ? 376 : 56;
    assert.deepEqual(
      [ball.x, ball.y, ball.xVelocity, ball.yVelocity],
      [serveX, 0, 0, 1]
    );
    assert.deepEqual(
      [
        ball.previousX,
        ball.previousPreviousX,
        ball.previousY,
        ball.previousPreviousY,
      ],
      [serveX, serveX, 0, 0]
    );
    assert.equal(
      ball.isPowerHit || ball.powerHitThisFrame || ball.redTrail,
      false
    );
    assert.equal(ball.punchEffectRadius, 0);
    assert.equal(ball.rotation, 0);
    assert.equal(ball.fineRotation, 0);
    assert.equal(ball.sound.ballTouchesGround, false);
    assert.equal(player.isCollisionWithBallHappened, false);
    assert.equal(player.x, x);
    assert.equal(player.skill.remaining, 0);
    game.runEngineForNextFrame(inputs);
    assert.equal(player.dash.step, 2);
    assert.equal(ball.y, 1);
  });
}

test('regular play ignores recall and still collides with both players', () => {
  const game = new PikaPhysics(false, false);
  for (const player of [game.player1, game.player2]) {
    Object.assign(game.ball, { x: player.x, y: 224, yVelocity: 4 });
    game.recallBall();
    assert.equal(game.ball.y, 224);
    game.runEngineForNextFrame([new PikaUserInput(), new PikaUserInput()]);
    assert.equal(player.isCollisionWithBallHappened, true);
  }
});
