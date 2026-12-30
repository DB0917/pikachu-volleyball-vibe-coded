import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlayerSelection } from '../src/resources/js/selection.js';
import { PikaPhysics } from '../src/resources/js/physics.js';
import { PLAYER_FRAMES } from '../src/resources/js/assets_path.js';
import { PikaKeyboard } from '../src/resources/js/keyboard.js';

test('F turns only the reel in selection and still aims down-right in play', () => {
  global.window = new EventTarget();
  try {
    const keys = new PikaKeyboard(
      'KeyD',
      'KeyG',
      'KeyR',
      'KeyV',
      'KeyZ',
      'KeyF'
    );
    const pick = new PlayerSelection(false);
    const tick = () => {
      keys.getInput();
      pick.update(keys.selectionInput());
    };
    keys.downKey.isDown = true;
    tick();
    assert.equal(pick.skill.id, 'none');
    keys.downKey.isDown = false;
    keys.downRightKey.isDown = true;
    tick();
    tick();
    assert.equal(pick.skill.id, 'red-spike');
    assert.equal(pick.character.id, 'default');
    assert.deepEqual([keys.xDirection, keys.yDirection], [1, 1]);
    keys.downRightKey.isDown = false;
    keys.upKey.isDown = true;
    tick();
    assert.equal(pick.skill.id, 'none');
    keys.unsubscribe();
  } finally {
    delete global.window;
  }
});

test('CPU auto-readies with the original character and no skill', () => {
  const cpu = new PlayerSelection(true);
  assert.equal(cpu.ready, true);
  assert.equal(cpu.update({ powerHit: 1 }), false);
  const player = new PikaPhysics(true, false).player1;
  cpu.apply(player);
  player.initializeForNewRound();
  assert.equal(player.character.frames, PLAYER_FRAMES);
  assert.equal(player.skillId, 'none');
  assert.deepEqual(player.skill, {});
});

test('single-player CPU selection edits the skill while keeping the default skin', () => {
  const cpu = new PlayerSelection(true);
  cpu.enableCpuSkillSelection();
  assert.equal(cpu.ready, false);
  assert.equal(cpu.update({ xDirection: 1, yDirection: 1 }), true);
  assert.equal(cpu.character.id, 'default');
  assert.equal(cpu.skill.id, 'red-spike');
  cpu.update({ powerHit: 1 });
  assert.equal(cpu.ready, true);
  const player = new PikaPhysics(true, false).player1;
  cpu.apply(player);
  assert.equal(player.isComputer, true);
  assert.equal(player.skillId, 'red-spike');
  assert.equal(player.skill.remaining, 2);
});

test('four skins cycle independently of the signed skill reel and apply to the match', () => {
  const pick = new PlayerSelection(false);
  const tap = (direction) => {
    assert.equal(pick.update(direction), true);
    assert.equal(pick.update(direction), false);
    pick.update({});
  };
  for (const id of ['mint', 'sakura', 'frost', 'default']) {
    tap({ xDirection: 1 });
    assert.equal(pick.character.id, id);
    assert.equal(pick.skill.id, 'none');
  }
  tap({ xDirection: -1 });
  for (const id of [
    'dash',
    'reversal',
    'fishing-tnt',
    'sniper',
    'time-stop',
    'red-spike',
    'none',
    'dash',
  ]) {
    tap({ yDirection: -1 });
    assert.equal(pick.skill.id, id);
    assert.equal(pick.character.id, 'frost');
  }
  assert.equal(pick.skillTurn, -8);
  assert.equal(pick.skillAt(pick.skillTurn + 1).id, 'none');
  const player = new PikaPhysics(false, false).player1;
  pick.apply(player);
  player.initializeForNewRound();
  assert.equal(player.character.id, 'frost');
  assert.equal(player.skillId, 'dash');
});

test('players can ready and unready independently and cannot edit while ready', () => {
  const left = new PlayerSelection(false);
  const right = new PlayerSelection(false);
  left.update({ powerHit: 1 });
  left.update({ yDirection: 1 });
  right.update({ yDirection: 1 });
  assert.equal(left.skill.id, 'none');
  assert.equal(right.skill.id, 'red-spike');
  assert.equal(left.ready, true);
  assert.equal(right.ready, false);
  left.update({ powerHit: 1 });
  assert.equal(left.ready, false);
});

test('roster entries wrap once per press and skill instances are per player', () => {
  const pick = new PlayerSelection(
    false,
    ['a', 'b', 'c'],
    [{ id: 'none' }, { id: 'example', create: () => ({ uses: 1 }) }]
  );
  pick.update({ xDirection: -1 });
  pick.update({ xDirection: -1 });
  assert.equal(pick.character, 'c');
  pick.update({ yDirection: 1 });
  const a = {},
    b = {};
  pick.apply(a);
  pick.apply(b);
  a.skill.uses--;
  assert.equal(a.character, 'c');
  assert.equal(b.skillId, 'example');
  assert.equal(b.skill.uses, 1);
});
