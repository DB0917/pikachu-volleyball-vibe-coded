import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PikaKeyboard } from '../src/resources/js/keyboard.js';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { PlayerState } from '../src/resources/js/player_state.js';
import { PlayerSelection } from '../src/resources/js/selection.js';
import { SKILLS, SKILL_KEYS } from '../src/resources/js/skills.js';
import { RedSpikeEffect } from '../src/resources/js/red_spike_effect.js';

function setup(side = 0) {
  const physics = new PikaPhysics(false, false);
  const players = [physics.player1, physics.player2];
  const pick = new PlayerSelection(false);
  pick.update({ yDirection: 1 });
  players.forEach((p) => pick.apply(p));
  for (const { skill } of players)
    for (let i = 0; i < skill.requiredWins; i++) skill.recordWin();
  const inputs = [new PikaUserInput(), new PikaUserInput()];
  return {
    ball: physics.ball,
    player: players[side],
    opponent: players[1 - side],
    input: inputs[side],
    step: () => physics.runEngineForNextFrame(inputs),
  };
}

function strike(round, special, x, y) {
  const { player, ball, input, step } = round;
  input.yDirection = -1;
  input.skillHit = special ? 1 : 0;
  input.powerHit = special ? 0 : 1;
  step();
  input.skillHit = input.powerHit = 0;
  input.xDirection = x;
  input.yDirection = y;
  ball.x = player.x + (player.isPlayer2 ? -10 : 10);
  ball.y = player.y - 25;
  ball.yVelocity = 3;
  step();
  return [ball.xVelocity, ball.yVelocity];
}

test('red spike uses the normal contact direction and multiplies both components once', () => {
  for (const side of [0, 1]) {
    for (const x of [0, side ? -1 : 1]) {
      for (const y of [-1, 0, 1]) {
        const normal = setup(side);
        const red = setup(side);
        const velocity = strike(normal, false, x, y);
        assert.deepEqual(
          strike(red, true, x, y),
          velocity.map((v) => v * 1.5)
        );
        assert.equal(normal.ball.redTrail, false);
        assert.equal(normal.player.skill.remaining, 0);
        assert.equal(red.ball.redTrail, true);
        assert.equal(red.ball.powerHitThisFrame, true);
        assert.equal(red.player.skill.remaining, 2);
        assert.equal(red.opponent.skill.remaining, 0);
        assert.equal(red.player.skillSwing, false);
      }
    }
  }
});

test('cooldown crosses serves, blocks only the skill and ends after two wins', () => {
  const round = setup();
  const { player, ball } = round;
  strike(round, true, 1, 0);
  const reset = () => {
    player.initializeForNewRound();
    ball.initializeForNewRound(false);
    assert.equal(ball.redTrail, false);
  };
  reset();
  player.skill.recordWin();
  assert.ok(player.skill.remaining > 0);
  strike(round, true, 1, 0);
  assert.equal(ball.powerHitThisFrame, false);
  reset();
  assert.deepEqual(strike(round, false, 1, 0), [20, 0]);
  reset();
  player.skill.recordWin();
  assert.equal(player.skill.remaining, 0);
  assert.deepEqual(strike(round, true, 1, 0), [30, 0]);
});

test('match wins accumulate through losses and each use needs a new charge', () => {
  const game = new PikaPhysics(false, false);
  const thresholds = {
    reversal: 2,
    'red-spike': 2,
    sniper: 2,
    'time-stop': 3,
    'fishing-tnt': 3,
  };
  for (const [id, wins] of Object.entries(thresholds)) {
    game.player1.skill = SKILLS.find((skill) => skill.id === id).create();
    const skill = game.player1.skill;
    assert.equal(skill.remaining, wins);
    for (let i = 0; i < wins; i++) {
      assert.equal(game.recordRoundWinner(0), i === wins - 1);
      game.recordRoundWinner(1);
      game.player1.initializeForNewRound();
      assert.equal(skill.remaining, wins - i - 1);
    }
    game.recordRoundWinner(0);
    skill.spend();
    assert.equal(skill.remaining, wins);
  }
});

test('both practice modes allow repeated use without spending match wins', () => {
  const game = new PikaPhysics(false, false);
  const skill = SKILLS.find((entry) => entry.id === 'dash').create();
  const player = game.player1;
  player.skill = skill;
  const direction = { xDirection: 1, yDirection: 0 };
  assert.equal(skill.startDash(player, direction), null);
  for (const mode of [
    { practiceMode: true, soloSide: null },
    { practiceMode: false, soloSide: 0 },
  ]) {
    Object.assign(game, mode);
    game.updateSkillMode();
    assert.ok(skill.startDash(player, direction));
    assert.ok(skill.startDash(player, direction));
    assert.equal(game.recordRoundWinner(0), false);
  }
  game.soloSide = null;
  game.updateSkillMode();
  assert.equal(skill.remaining, 1);
});

test('time cooldown starts ready and recharges by seconds for player and CPU', () => {
  const game = new PikaPhysics(false, true);
  const durations = {
    reversal: 10,
    'red-spike': 10,
    sniper: 10,
    'time-stop': 20,
    'fishing-tnt': 15,
  };
  game.skillCooldownMode = 'time';
  for (const [id, seconds] of Object.entries(durations)) {
    for (const player of [game.player1, game.player2]) {
      const skill = SKILLS.find((entry) => entry.id === id).create();
      player.skill = skill;
      game.updateSkillMode();
      assert.equal(skill.remaining, 0);
      skill.spend();
      assert.equal(skill.remaining, seconds);
      assert.equal(game.recordRoundWinner(Number(player.isPlayer2)), false);
      assert.equal(skill.remaining, seconds);
      assert.equal(skill.tick(seconds / 2), false);
      assert.equal(skill.tick(seconds / 2), true);
      assert.equal(skill.remaining, 0);
    }
  }
});

test('switching modes preserves each progress counter and practice bypasses both', () => {
  const game = new PikaPhysics(false, false);
  const skill = SKILLS.find((entry) => entry.id === 'sniper').create();
  game.player1.skill = skill;
  game.skillCooldownMode = 'time';
  game.updateSkillMode();
  skill.spend();
  skill.tick(3);
  game.recordRoundWinner(0);
  game.skillCooldownMode = 'wins';
  game.updateSkillMode();
  assert.equal(skill.remaining, 1);
  skill.tick(2);
  game.skillCooldownMode = 'time';
  game.updateSkillMode();
  assert.equal(skill.remaining, 5);
  game.practiceMode = true;
  game.updateSkillMode();
  assert.equal(skill.remaining, 0);
  skill.spend();
  game.practiceMode = false;
  game.updateSkillMode();
  assert.equal(skill.remaining, 5);
});

test('no dive on the skill key, no cost for a miss and no boost without equipment', () => {
  const round = setup();
  const { input, player, step } = round;
  input.skillHit = input.xDirection = 1;
  step();
  assert.equal(player.state, PlayerState.NORMAL);
  input.yDirection = -1;
  step();
  assert.equal(player.skillSwing, true);
  input.skillHit = input.yDirection = 0;
  for (let i = 0; i < 10; i++) step();
  assert.equal(player.skillSwing, false);
  assert.equal(player.skill.remaining, 0);
  new PlayerSelection(false).apply(player);
  input.skillHit = 1;
  step();
  assert.equal(player.state, PlayerState.JUMPING);
});

test('a return or ground contact ends the red trail', () => {
  const round = setup();
  strike(round, true, 1, 0);
  const { ball, opponent, step } = round;
  ball.x = opponent.x - ball.xVelocity;
  ball.y = opponent.y;
  step();
  assert.equal(ball.redTrail, false);
  assert.equal(ball.redLanding, false);
  const down = setup();
  strike(down, true, 1, 1);
  down.ball.y = 250;
  assert.equal(down.step(), true);
  assert.equal(down.ball.redTrail, false);
  assert.equal(down.ball.redLanding, true);
  down.step();
  assert.equal(down.ball.redLanding, false);
});

test('only a red strike ignites, and the effect follows physics ticks and clears on recall', () => {
  const effect = new RedSpikeEffect();
  const normal = setup();
  strike(normal, false, 1, 0);
  effect.capture(normal.ball, false);
  assert.equal(effect.visible, false);
  const red = setup();
  strike(red, true, 1, 0);
  const { ball, step } = red;
  effect.capture(ball, false);
  assert.equal(effect.burst.ground, false);
  const stepEffect = () => {
    step();
    effect.capture(ball, false);
  };
  stepEffect();
  assert.equal(effect.path.length, 1);
  const draw = () => {
    const stamps = [];
    effect.draw(
      {
        fillRect(...pixels) {
          stamps.push(pixels);
        },
      },
      ball,
      0.5
    );
    return stamps;
  };
  assert.ok(draw().length > 0);
  assert.deepEqual(draw(), draw());
  assert.equal(effect.age, 1);
  Object.assign(ball, { x: 306, y: 252, yVelocity: 8 });
  stepEffect();
  assert.equal(effect.burst.ground, true);
  stepEffect();
  assert.equal(effect.path.length, 0);
  assert.ok(draw().length > 0);
  for (let i = 0; i < 7; i++) stepEffect();
  assert.equal(effect.visible, false);
  const second = setup();
  strike(second, true, 1, 0);
  effect.capture(second.ball, false);
  second.ball.initializeForNewRound(false);
  effect.capture(second.ball, true);
  assert.equal(effect.visible, false);
  assert.deepEqual(draw(), []);
});

test('left Shift cannot start, hold or release the second player skill', () => {
  global.window = new EventTarget();
  try {
    const keys = new PikaKeyboard(
      'a',
      'd',
      'w',
      's',
      'z',
      null,
      SKILL_KEYS[1].codes
    );
    const press = (type, code) =>
      window.dispatchEvent(Object.assign(new Event(type), { code }));
    press('keydown', 'ShiftLeft');
    keys.getInput(true);
    keys.getInput();
    assert.equal(keys.skillHit, 0);
    assert.equal(keys.skillHeld, false);
    press('keydown', 'ShiftRight');
    keys.getInput();
    assert.equal(keys.skillHit, 1);
    press('keyup', 'ShiftLeft');
    keys.getInput();
    assert.equal(keys.skillHeld, true);
    press('keyup', 'ShiftRight');
    keys.getInput();
    assert.equal(keys.skillHeld, false);
    keys.unsubscribe();
  } finally {
    delete global.window;
  }
});

test('X and right Shift register short taps, buffer during hit-stop and never repeat', () => {
  global.window = new EventTarget();
  try {
    for (const { codes } of SKILL_KEYS) {
      const keys = new PikaKeyboard('a', 'd', 'w', 's', 'z', null, codes);
      for (const code of codes) {
        const press = (type) =>
          window.dispatchEvent(Object.assign(new Event(type), { code }));
        press('keydown');
        press('keyup');
        keys.getInput(true);
        keys.getInput();
        assert.equal(keys.skillHit, 1);
        assert.equal(keys.powerHit, 0);
        keys.getInput();
        assert.equal(keys.skillHit, 0);
        press('keydown');
        keys.getInput();
        assert.equal(keys.skillHit, 1);
        press('keydown');
        keys.getInput();
        assert.equal(keys.skillHit, 0);
        press('keyup');
      }
      keys.unsubscribe();
    }
  } finally {
    delete global.window;
  }
});
