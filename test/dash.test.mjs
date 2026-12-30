import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaKeyboard } from '../src/resources/js/keyboard.js';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { PlayerState } from '../src/resources/js/player_state.js';
import { PlayerSelection } from '../src/resources/js/selection.js';
import { SKILL_KEYS } from '../src/resources/js/skills.js';
import { DashTrail, drawDash } from '../src/resources/js/dash_effect.js';

function setup() {
  const physics = new PikaPhysics(false, false);
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  const players = [physics.player1, physics.player2];
  const pick = new PlayerSelection(false);
  pick.update({ yDirection: -1 });
  for (const player of players) {
    pick.apply(player);
    player.skill.recordWin();
    assert.equal(player.skillId, 'dash');
  }
  const step = () => physics.runEngineForNextFrame(inputs);
  return { step, players, inputs, physics, ball: physics.ball };
}

test('left, right and down lock for four steps, even if the player changes direction', () => {
  for (const [x, y] of [
    [-1, 0],
    [1, 0],
    [0, 1],
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ]) {
    const { players, inputs, step } = setup();
    const dx = y === 1 ? 0 : x;
    const dy = y === 1 ? 1 : 0;
    const start = dx === -1 ? 180 : 36;
    for (let i = 0; i < 2; i++) {
      Object.assign(players[i], {
        x: 216 * i + start,
        y: 120,
        yVelocity: -10,
        state: PlayerState.JUMPING,
      });
      Object.assign(inputs[i], { xDirection: x, yDirection: y, skillHit: 1 });
    }
    for (const distance of [36, 68, 92, 109]) {
      step();
      for (let i = 0; i < 2; i++) {
        assert.equal(players[i].x, 216 * i + start + dx * distance);
        assert.equal(players[i].y, 120 + dy * distance);
        Object.assign(inputs[i], {
          xDirection: -x,
          yDirection: -y,
          skillHit: 0,
        });
      }
    }
    step();
    for (const player of players) assert.equal(player.dash, null);
  }
});

test('jumps on any ground dash step preserve horizontal travel and the jump arc', () => {
  for (let jumpAt = 0; jumpAt < 4; jumpAt++) {
    const { players, inputs, step } = setup();
    const starts = players.map((p) => p.x);
    for (let tick = 0; tick < 5; tick++) {
      for (const [side, input] of inputs.entries()) {
        input.skillHit = Number(tick === 0);
        input.xDirection = tick === 0 ? (side ? -1 : 1) : 0;
        input.yDirection = tick >= jumpAt ? -1 : 0;
      }
      step();
      for (const [side, p] of players.entries()) {
        const distance = [36, 68, 92, 109, 109][tick];
        assert.equal(p.x, starts[side] + (side ? -distance : distance));
        const age = Math.max(0, tick - jumpAt + 1);
        assert.equal(p.y, 244 - 16 * age + (age * (age - 1)) / 2);
        if (age) assert.equal(p.state, PlayerState.JUMPING);
        if (tick < 4) assert.equal(p.dash.path[p.dash.step].y, p.y);
        else assert.equal(p.dash, null);
      }
    }
  }
});

test('a quick jump tap between dash steps is consumed once without changing aim', () => {
  global.window = new EventTarget();
  try {
    const { players, inputs, step } = setup();
    const keys = new PikaKeyboard('a', 'd', 'w', 's', 'z', null, ['KeyX']);
    inputs[0] = keys;
    const press = (type, code) =>
      window.dispatchEvent(Object.assign(new Event(type), { code }));
    const start = players[0].x;
    press('keydown', 'd');
    press('keydown', 'KeyX');
    keys.getInput();
    step();
    assert.equal(players[0].x, start + 36);
    press('keyup', 'KeyX');
    press('keyup', 'd');
    press('keydown', 'w');
    press('keyup', 'w');
    keys.getInput();
    step();
    assert.equal(keys.yDirection, 0);
    assert.equal(players[0].y, 228);
    assert.equal(players[0].x, start + 68);
    keys.getInput();
    assert.equal(keys.jumpPressed, false);
    keys.unsubscribe();
  } finally {
    delete global.window;
  }
});

test('up alone jumps, up with the skill dashes and stops at the ceiling', () => {
  const { players, inputs, step } = setup();
  inputs[0].yDirection = -1;
  step();
  assert.equal(players[0].state, PlayerState.JUMPING);
  assert.equal(players[0].y, 228);
  inputs[0].skillHit = 1;
  step();
  assert.equal(players[0].y, 192);
  assert.equal(players[0].yVelocity, 0);
  assert.equal(players[0].skill.charges, 0);
  players[0].skill.recordWin();
  for (let i = 0; i < 7; i++) step();
  assert.equal(players[0].y, 32);
  players[0].skill.recordWin();
  step();
  assert.equal(players[0].dash, null);
  assert.equal(players[0].skill.charges, 1);
});

test('time mode allows three chained dashes, refills sequentially and preserves partial time', () => {
  const { players, inputs, step, physics } = setup();
  physics.skillCooldownMode = 'time';
  physics.updateSkillMode();
  const p = players[0];
  const skill = p.skill;
  assert.equal(skill.charges, 3);
  for (const [dx, dy] of [
    [0, -1],
    [1, 0],
    [0, 1],
  ]) {
    Object.assign(inputs[0], { xDirection: dx, yDirection: dy, skillHit: 1 });
    step();
    assert.equal(p.dash.step, 1);
    inputs[0].skillHit = 0;
    for (let i = 0; i < 3; i++) step();
    assert.equal(skill.tick(1), false);
  }
  assert.equal(p.x, 145);
  assert.equal(p.y, 244);
  assert.equal(players[1].skill.charges, 3);
  assert.equal(skill.charges, 0);
  assert.equal(skill.remaining, 2);
  Object.assign(inputs[0], { xDirection: -1, yDirection: 0, skillHit: 1 });
  step();
  assert.equal(p.dash, null);
  assert.equal(skill.tick(2), true);
  assert.equal(skill.charges, 1);
  assert.equal(skill.remaining, 0);
  p.initializeForNewRound();
  assert.equal(skill.tick(5.25), true);
  assert.equal(skill.charges, 2);
  assert.equal(skill.secondsLeft, 4.75);
  assert.equal(skill.tick(4.75), true);
  assert.equal(skill.tick(20), false);
  assert.equal(skill.charges, 3);
  assert.equal(skill.secondsLeft, 0);
});

test('win mode banks one dash per win up to three and practice spends none', () => {
  const { players, physics } = setup();
  const skill = players[0].skill;
  assert.equal(skill.charges, 1);
  physics.recordRoundWinner(1);
  assert.equal(physics.recordRoundWinner(0), true);
  assert.equal(physics.recordRoundWinner(0), true);
  assert.equal(physics.recordRoundWinner(0), false);
  assert.equal(skill.charges, 3);
  skill.spend();
  physics.practiceMode = true;
  physics.updateSkillMode();
  for (let i = 0; i < 4; i++) skill.spend();
  physics.practiceMode = false;
  physics.updateSkillMode();
  assert.equal(skill.charges, 2);
  skill.spend();
  skill.spend();
  assert.equal(skill.remaining, 1);
  assert.equal(skill.tick(15), false);
  assert.equal(skill.charges, 0);
});

test('both halves stop at the wall, net or ground without sliding sideways', () => {
  for (const dx of [-1, 1]) {
    const { players, inputs, step } = setup();
    for (let i = 0; i < 2; i++) {
      players[i].x = 216 * i + (dx === 1 ? 177 : 40);
      Object.assign(inputs[i], { xDirection: dx, skillHit: 1 });
    }
    step();
    for (let i = 0; i < 2; i++) {
      assert.equal(players[i].x, 216 * i + (dx === 1 ? 184 : 32));
      assert.equal(players[i].dash.done, true);
    }
  }
  const { players, inputs, step } = setup();
  Object.assign(players[0], { x: 100, y: 200, state: PlayerState.JUMPING });
  Object.assign(inputs[0], { xDirection: 1, yDirection: 1, skillHit: 1 });
  step();
  step();
  assert.equal(players[0].x, 100);
  assert.equal(players[0].y, 244);
  assert.equal(players[0].state, PlayerState.NORMAL);
  assert.equal(players[0].yVelocity, 0);
});

test('neutral and fully blocked directions cost nothing, cooldown persists across serves', () => {
  const { players, inputs, step } = setup();
  const p = players[0];
  const input = inputs[0];
  input.skillHit = 1;
  step();
  input.yDirection = 1;
  step();
  assert.equal(p.skill.remaining, 0);
  assert.equal(p.dash, null);
  input.yDirection = 0;
  input.xDirection = 1;
  step();
  assert.equal(p.skill.remaining, 1);
  assert.equal(players[1].skill.remaining, 0);
  p.initializeForNewRound();
  step();
  assert.equal(p.dash, null);
  assert.equal(p.x, 42);

  assert.ok(p.skill.remaining > 0);
  p.skill.recordWin();
  step();
  assert.equal(p.x, 78);
});

test('a ground contact on the activation tick prevents spending the dash', () => {
  const { ball, players, inputs, step } = setup();
  Object.assign(inputs[0], { xDirection: 1, skillHit: 1 });
  Object.assign(ball, { x: 130, y: 252, yVelocity: 2 });
  assert.equal(step(), true);
  assert.equal(players[0].dash, null);
  assert.equal(players[0].skill.remaining, 0);
});

test('the ball can be returned during a dash and the dash is not a power hit', () => {
  const { ball, players, inputs, step } = setup();
  Object.assign(inputs[0], { xDirection: 1, skillHit: 1 });
  Object.assign(ball, { x: 90, y: 230 });
  step();
  assert.equal(players[0].isCollisionWithBallHappened, true);
  assert.ok(ball.yVelocity < 0);
  assert.equal(ball.powerHitThisFrame, false);
  assert.equal(ball.redTrail, false);
});

test('dash adds eight pixels to each side, with no extra height or lingering reach', () => {
  for (const side of [0, 1]) {
    for (const [dx, dy, hit] of [
      [40, 32, true],
      [-40, -32, true],
      [41, 0, false],
      [-41, 0, false],
      [0, -33, false],
    ]) {
      const { players, ball, inputs, step } = setup();
      const p = players[side];
      p.x = 108 + 216 * side;
      Object.assign(inputs[side], { yDirection: -1, skillHit: 1 });
      Object.assign(ball, { x: p.x + dx, y: 208 + dy, yVelocity: 0 });
      step();
      assert.equal(p.isCollisionWithBallHappened, hit);
    }
    const { players, ball, inputs, step } = setup();
    const p = players[side];
    const dir = side ? -1 : 1;
    Object.assign(inputs[side], { xDirection: dir, skillHit: 1 });
    step();
    inputs[side].skillHit = inputs[side].xDirection = 0;
    for (let i = 0; i < 3; i++) step();
    Object.assign(ball, { x: p.x + dir * 33, y: p.y, yVelocity: 0 });
    step();
    assert.equal(p.dash, null);
    assert.equal(p.isCollisionWithBallHappened, false);
  }
});

test('a wider dash cannot hit again until the ball has separated', () => {
  const { players, inputs, ball, step } = setup();
  const p = players[0];
  Object.assign(ball, { x: p.x + 12, y: 220, yVelocity: 0 });
  step();
  assert.ok(p.isCollisionWithBallHappened);
  Object.assign(inputs[0], { yDirection: -1, skillHit: 1, powerHit: 1 });
  step();
  assert.ok(p.isCollisionWithBallHappened);
  assert.equal(ball.powerHitThisFrame, false);
});

test('a tap records direction before key release and survives hit-stop', () => {
  global.window = new EventTarget();
  try {
    const press = (type, code) =>
      window.dispatchEvent(Object.assign(new Event(type), { code }));
    for (const [side, direction, dx, dy] of [
      [0, 'KeyF', 1, 1],
      [1, 'ArrowUp', 0, -1],
    ]) {
      const code = SKILL_KEYS[side].codes[0];
      const keys = new PikaKeyboard(
        'KeyD',
        'KeyG',
        'ArrowUp',
        'KeyV',
        'KeyZ',
        'KeyF',
        [code]
      );
      press('keydown', direction);
      press('keydown', code);
      press('keyup', code);
      press('keyup', direction);
      keys.getInput(true);
      keys.getInput();
      assert.deepEqual(keys.skillDirection, { xDirection: dx, yDirection: dy });
      assert.equal(keys.skillHit, 1);
      keys.getInput();
      assert.equal(keys.skillHit, 0);
      keys.unsubscribe();
    }
  } finally {
    delete global.window;
  }
});

test('down wins over a held jump for dash only, even if the keys are released before the tick', () => {
  global.window = new EventTarget();
  try {
    const { players, inputs, step } = setup();
    const keys = new PikaKeyboard('a', 'd', 'w', 's', 'z', null, ['KeyX']);
    for (const type of ['keydown', 'keyup']) {
      for (const code of ['w', 'd', 's', 'KeyX']) {
        window.dispatchEvent(Object.assign(new Event(type), { code }));
      }
    }
    keys.getInput();
    inputs[0] = keys;
    Object.assign(players[0], { x: 80, y: 124, state: PlayerState.JUMPING });
    step();
    assert.equal(players[0].x, 80);
    assert.equal(players[0].y, 160);
    keys.unsubscribe();
  } finally {
    delete global.window;
  }
});

test('afterimages retrace real positions, fade between steps, and clear on serve', () => {
  const { players, inputs, step } = setup();
  const trail = new DashTrail();
  const sprite = {
    scale: { x: 1 },
    texture: {
      frame: { x: 0, y: 0, width: 64, height: 64 },
      baseTexture: { getDrawableSource() {} },
    },
  };
  const draws = [];
  const ctx = {
    save() {},
    restore() {},
    scale() {},
    translate(x) {
      this.x = x;
    },
    drawImage() {
      draws.push([this.x, this.globalAlpha]);
    },
  };
  const advance = () => {
    step();
    trail.capture(players[0], sprite, false);
    inputs[0].skillHit = inputs[0].xDirection = 0;
  };
  Object.assign(inputs[0], { xDirection: 1, skillHit: 1 });
  for (let i = 0; i < 4; i++) advance();
  trail.draw(ctx, 0.5);
  assert.deepEqual(
    draws.map(([x]) => x),
    [36, 72, 104, 128]
  );
  assert.ok(
    draws.every(([, a], i) => a > 0 && a < 1 && (!i || draws[i - 1][1] < a))
  );
  trail.draw(ctx, 0.8);
  assert.ok(draws[4][1] < draws[0][1]);
  for (let i = 0; i < 4; i++) advance();
  assert.equal(trail.visible, false);
  players[0].skill.recordWin();
  Object.assign(inputs[0], { xDirection: -1, skillHit: 1 });
  advance();
  assert.equal(trail.visible, true);
  trail.capture(players[0], sprite, true);
  assert.equal(trail.visible, false);
});

test('speed lines and compression only affect the displayed pose', () => {
  const { players, inputs, step } = setup();
  Object.assign(inputs[0], { xDirection: 1, skillHit: 1 });
  step();
  const sprite = { x: 50, y: 244, scale: { x: 1, y: 1 } };
  let pixels = 0;
  const ctx = {
    save() {},
    beginPath() {},
    rect() {},
    clip() {},
    restore() {},
    fillRect() {
      pixels++;
    },
  };
  drawDash(ctx, sprite, players[0], 0.75);
  assert.ok(pixels > 0);
  assert.ok(sprite.scale.y < 1);
  assert.equal(sprite.y + 32 * sprite.scale.y, 276);
  assert.equal(players[0].y, 244);
});
