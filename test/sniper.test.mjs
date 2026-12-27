import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { PlayerSelection } from '../src/resources/js/selection.js';
import { SmashImpact } from '../src/resources/js/smash.js';
import {
  SKILLS,
  SKILL_KEYS,
  SNIPER_AIM_TIME,
} from '../src/resources/js/skills.js';
import { PikaKeyboard } from '../src/resources/js/keyboard.js';
import {
  SniperTrail,
  drawAimExtension,
} from '../src/resources/js/sniper_effect.js';

function setup(side = 0, fps = 25) {
  const game = new PikaPhysics(false, false);
  const players = [game.player1, game.player2];
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  const pick = new PlayerSelection(false);
  for (let i = 0; i < 3; i++) {
    pick.update({ yDirection: 1 });
    pick.update({});
  }
  assert.equal(pick.skill.id, 'sniper');
  players.forEach((player) => pick.apply(player));
  for (const { skill } of players)
    for (let i = 0; i < skill.requiredWins; i++) skill.recordWin();
  const ball = game.ball;
  Object.assign(ball, { x: 180, y: 75, xVelocity: 2, yVelocity: 0 });
  const step = () => {
    const landed = game.runEngineForNextFrame(inputs, 1 / fps);
    for (const input of inputs) input.skillHit = 0;
    return landed;
  };
  inputs[side].skillHit = 1;
  inputs[side].skillHeld = true;
  return {
    game,
    ball,
    players,
    inputs,
    player: players[side],
    input: inputs[side],
    step,
  };
}

function finishAim(player, ball, input) {
  // Geometry tests set the target at a precise physics step.
  player.skill.updateSniper(player, ball, input, 0);
  player.skill.updateSniper(player, ball, input, SNIPER_AIM_TIME);
}

test('both sides track the live ball and fire along the moving player-to-ball ray', () => {
  for (const side of [0, 1]) {
    for (const fps of [20, 25, 30]) {
      const { player, input, ball, step } = setup(side, fps);
      input.xDirection = side ? -1 : 1;
      const start = player.x;
      for (let i = 0; i < 12; i++) {
        step();
        assert.equal(player.skill.remaining, 0);
        assert.equal(ball.sniperShot, null);
      }
      finishAim(player, ball, input);
      input.skillHeld = false;
      step();
      assert.notEqual(start, player.x);
      assert.equal(ball.sniperShot.side, side);
      assert.equal(ball.powerHitThisFrame, true);
      assert.equal(ball.sound.powerHit, false);
      assert.equal(player.skill.remaining, 2);
      // Recoil happens after the moving shooter has locked the ray.
      assert.equal(ball.sniperShot.originX, start + input.xDirection * 6 * 13);
      const dx = ball.x - ball.sniperShot.originX,
        dy = ball.y - player.y;
      const vx = ball.xVelocity,
        vy = ball.yVelocity;
      assert.ok(Math.abs(Math.hypot(vx, vy) - 36) < 1e-9);
      assert.ok(Math.abs(dx * vy - dy * vx) < 1e-9);
      assert.ok(dx * vx + dy * vy > 0);
      const impact = new SmashImpact();
      impact.start(ball);
      assert.equal(impact.sniper.side, side);
      assert.equal(impact.holding, true);
      assert.ok(impact.shake(0).some(Boolean));
      const x = ball.x,
        y = ball.y;
      step();
      assert.equal(ball.x, x + vx);
      assert.equal(ball.y, y + vy);
      assert.equal(ball.sniperShot, null);
      assert.equal(ball.powerHitThisFrame, false);
      assert.equal(ball.sniperFlight, true);
      for (let i = 0; i < fps; i++) step();
      input.skillHit = 1;
      step();
      assert.equal(player.sniper, null);
    }
  }
});

test('jumping above a target allows a downward shot and recall clears the trail', () => {
  const { game, ball, input, player, step } = setup();
  game.soloSide = 0;
  input.yDirection = -1;
  Object.assign(ball, { x: 288, y: 160, xVelocity: 0 });
  for (let i = 0; i < 7; i++) step();
  finishAim(player, ball, input);
  input.skillHeld = false;
  step();
  assert.ok(player.y < ball.y);
  assert.ok(ball.yVelocity > 0 && ball.xVelocity > 0);
  assert.equal(ball.sniperShot.side, 0);
  game.recallBall();
  assert.equal(ball.sniperShot, null);
  assert.equal(ball.sniperFlight, false);
  assert.equal(player.skill.remaining, 0);
});

test('a low sniper shot cannot cross the net in one step', () => {
  for (const side of [0, 1]) {
    const { player, input, ball, step } = setup(side);
    Object.assign(ball, { x: side ? 246 : 186, y: 208, xVelocity: 0 });
    for (let i = 0; i < 7; i++) step();
    finishAim(player, ball, input);
    input.skillHeld = false;
    step();
    const vx = ball.xVelocity;
    assert.ok(Math.abs(vx) > 30);
    step();
    assert.equal(ball.xVelocity, -vx);
  }
});

test('time stop suspends a draw and landing cancels it without consuming cooldown', () => {
  const { players, inputs, ball, player, step } = setup();
  players[1].skill = SKILLS.find((s) => s.id === 'time-stop').create();
  for (let i = 0; i < 3; i++) players[1].skill.recordWin();
  step();
  step();
  const elapsed = player.sniper.elapsed;
  inputs[1].skillHit = 1;
  for (let i = 0; i < 15; i++) step();
  assert.equal(player.sniper.elapsed, elapsed);
  Object.assign(ball, { x: players[1].x, y: players[1].y - 25 });
  step();
  Object.assign(ball, { x: 120, y: 252, yVelocity: 1 });
  assert.equal(step(), true);
  assert.equal(player.sniper, null);
  assert.equal(player.skill.remaining, 0);
  assert.equal(ball.sniperShot, null);
});

test('simultaneous shots favour the occupied ball half and never double charge', () => {
  for (const side of [0, 1]) {
    const { players, player, inputs, ball, step } = setup(side);
    ball.x = side ? 290 : 130;
    inputs[1 - side].skillHit = 1;
    inputs[1 - side].skillHeld = true;
    for (let i = 0; i < 7; i++) step();
    players.forEach((p, i) => finishAim(p, ball, inputs[i]));
    inputs[0].skillHeld = inputs[1].skillHeld = false;
    step();
    assert.equal(ball.sniperShot.side, side);
    assert.equal(player.skill.remaining, 2);
    assert.equal(players[1 - side].skill.remaining, 0);
    assert.equal(players[1 - side].sniper, null);
  }
});

test('holding aim for several seconds draws only once, then release fires once', () => {
  const { game, player, input, ball, step } = setup();
  game.soloSide = 0;
  step();
  assert.equal(player.sound.sniperDraw, true);
  player.sound.sniperDraw = false;
  for (let i = 0; i < 100; i++) {
    input.xDirection = i % 20 < 10 ? 1 : -1;
    input.yDirection = i % 40 === 0 ? -1 : 0;
    step();
    assert.equal(player.sniper.angle, null);
    assert.equal(player.sound.sniperDraw, false);
    assert.equal(player.skill.remaining, 0);
    assert.equal(ball.sniperShot, null);
  }
  input.skillHeld = false;
  step();
  assert.equal(ball.sniperShot.side, 0);
  step();
  assert.equal(ball.sniperShot, null);
  input.skillHit = 1;
  step();
  assert.equal(player.sound.sniperDraw, false);
});

test('early release cancels without spending the shot', () => {
  const { player, input, ball, step } = setup();
  step();
  assert.ok(player.sniper);
  input.skillHeld = false;
  step();
  assert.equal(player.sniper, null);
  assert.equal(ball.sniperShot, null);
  assert.equal(player.skill.remaining, 0);
});

test('aim signals readiness at the first step after a 0.3-second hold', () => {
  for (const fps of [20, 25, 30]) {
    const { game, player, input, ball, step } = setup(0, fps);
    game.soloSide = 0;
    step();
    const beats = [];
    const readyStep = Math.ceil(fps * 0.3);
    for (let i = 1; i <= readyStep; i++) {
      step();
      if (player.sound.sniperAim) beats.push(i / fps);
      player.sound.sniperAim = false;
      assert.equal(ball.sniperShot, null);
    }
    assert.deepEqual(beats, [readyStep / fps]);
    input.skillHeld = false;
    step();
    assert.equal(ball.sniperShot.side, 0);
    assert.equal(player.sound.sniperAim, false);
  }
});

test('X and both Shift keys track live holds independently of buffered presses', () => {
  global.window = new EventTarget();
  try {
    for (const { codes } of SKILL_KEYS) {
      const keys = new PikaKeyboard('a', 'd', 'w', 's', 'z', null, codes);
      const press = (type, code) =>
        window.dispatchEvent(Object.assign(new Event(type), { code }));
      press('keydown', codes[0]);
      keys.getInput(true);
      keys.getInput();
      assert.equal(keys.skillHit, 1);
      assert.equal(keys.skillHeld, true);
      keys.getInput();
      assert.equal(keys.skillHit, 0);
      if (codes.length === 2) {
        press('keydown', codes[1]);
        press('keyup', codes[0]);
        keys.getInput();
        assert.equal(keys.skillHeld, true);
      }
      press('keyup', codes[codes.length - 1]);
      keys.getInput();
      assert.equal(keys.skillHeld, false);
      keys.unsubscribe();
    }
  } finally {
    delete global.window;
  }
});

test('releasing an aimed shot during time stop waits for resumed play', () => {
  const { game, ball, players, inputs, step } = setup();
  players[1].skill = SKILLS.find((s) => s.id === 'time-stop').create();
  for (let i = 0; i < 3; i++) players[1].skill.recordWin();
  step();
  finishAim(players[0], ball, inputs[0]);
  inputs[1].skillHit = 1;
  inputs[0].skillHeld = false;
  step();
  assert.ok(game.timeStop);
  assert.equal(ball.sniperShot, null);
  game.timeStop.remaining = 0.04;
  step();
  assert.equal(ball.sniperShot.side, 0);
});

test('the single blue trail follows the centre through turns and clears on returns and recall', () => {
  const trail = new SniperTrail();
  const ball = { sniperFlight: true, previousX: 50, previousY: 60 };
  trail.capture(ball, false);
  Object.assign(ball, { previousX: 86, previousY: 60 });
  trail.capture(ball, false);
  const pixels = [];
  const ctx = {
    fillRect(x, y, width, height) {
      pixels.push([x + width / 2, y + height / 2, this.fillStyle]);
    },
  };
  trail.draw(ctx, { x: 86, y: 96 });
  assert.ok(pixels.some(([x, y]) => x < 60 && y < 65));
  assert.ok(pixels.some(([x, y]) => x > 75 && y > 80));
  assert.ok(
    pixels.every(
      ([x, y, c]) =>
        c === '#0075ff' && (Math.abs(x - 86) <= 0.5 || Math.abs(y - 60) <= 0.5)
    )
  );
  for (const reset of [
    { sniperFlight: false },
    { sniperShot: { side: 0 } },
    {},
  ]) {
    trail.capture(ball, false);
    trail.capture(Object.assign({}, ball, reset), !Object.keys(reset).length);
    assert.equal(trail.path.length, 0);
  }
});

test('the red preview exits the far side of the ball on the launch ray', () => {
  for (const side of [0, 1]) {
    const { player, ball, input, step } = setup(side);
    finishAim(player, ball, input);
    input.skillHeld = false;
    step();
    const ctx = {
      canvas: { width: 432, height: 304 },
      save() {},
      restore() {},
      translate(x, y) {
        this.origin = [x, y];
      },
      rotate(angle) {
        this.angle = angle;
      },
      fillRect(x, y, w, h) {
        this.line = [x, y, w, h];
      },
    };
    const angle = Math.atan2(ball.y - 244, ball.x - (side ? 396 : 36));
    drawAimExtension(ctx, ball, angle);
    assert.deepEqual(ctx.origin, [ball.x, ball.y]);
    assert.ok(
      Math.abs(ctx.angle - Math.atan2(ball.yVelocity, ball.xVelocity)) < 1e-9
    );
    const [start, y, length, h] = ctx.line;
    assert.equal(start, 20);
    assert.equal(y + h / 2, 0);
    assert.ok(length >= Math.hypot(432, 304));
  }
});

test('sniper kick moves opposite the shot and stops at each half-court boundary', () => {
  for (const side of [0, 1]) {
    for (const target of [24, 421]) {
      for (const limit of ['left', 'right', 'middle']) {
        const { player, ball, input, step } = setup(side);
        const { left, right } = player.bounds;
        const x =
          limit === 'middle' ? (left + right) / 2 : player.bounds[limit];
        player.x = x;
        Object.assign(ball, { x: target, y: 183, xVelocity: 0 });
        finishAim(player, ball, input);
        input.skillHeld = false;
        step();
        assert.equal(ball.sniperShot.originX, x);
        assert.ok(player.x >= left && player.x <= right);
        assert.ok(Math.abs(player.x - x) <= 12);
        if (limit === 'middle') assert.ok((player.x - x) * ball.xVelocity < 0);
        assert.equal(player.y, 244);
      }
    }
  }
});

test('sniper shares the three-frame flash, hold and shake of a red spike', () => {
  for (const fps of [20, 25, 30]) {
    const impact = new SmashImpact();
    const fire = new SmashImpact();
    const { player, ball, input, step } = setup(0, fps);
    finishAim(player, ball, input);
    input.skillHeld = false;
    step();
    impact.start(ball);
    fire.start(Object.assign({}, ball, { sniperShot: null, redTrail: true }));
    for (let i = 0; i < 3; i++) {
      assert.ok(impact.flashing);
      assert.equal(impact.holding, fire.holding);
      for (const fraction of [0, 0.5, 0.9]) {
        assert.equal(
          impact.flashProgress(fraction),
          fire.flashProgress(fraction)
        );
        assert.deepEqual(impact.shake(fraction), fire.shake(fraction));
      }
      impact.advance();
      fire.advance();
    }
    assert.equal(impact.flashing, false);
    assert.equal(impact.sparkFrame, 0);
    assert.equal(impact.sparkFrame, fire.sparkFrame);
  }
});
