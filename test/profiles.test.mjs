import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';
import {
  createProfile,
  exportCode,
  importCode,
  Profiles,
} from '../src/resources/js/profiles.js';
import { PlayerSelection } from '../src/resources/js/selection.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

test('PV1 restores Unicode data and rejects damaged codes and wrong passwords', async () => {
  const profile = createProfile('測試選手');
  const password = '備份密碼-123456';
  const code = await exportCode(profile, password);
  assert.match(code, /^PV1-[A-Za-z0-9_-]+$/);
  assert.notEqual(await exportCode(profile, password), code);
  assert.deepEqual(
    await importCode(code.slice(0, 50) + '\n' + code.slice(50), password),
    profile
  );
  await assert.rejects(importCode(code, 'wrong password'), /invalid/);
  await assert.rejects(importCode(code.slice(0, -8), password), /invalid/);
  await assert.rejects(importCode('PV2-' + code.slice(4), password), /invalid/);
});

test('player preferences survive reload and stay independent of CPU and guest choices', () => {
  let stored = null;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => stored,
      setItem: (_, value) => {
        stored = value;
      },
    },
  });
  const profiles = new Profiles();
  const a = createProfile('甲');
  const b = createProfile('乙');
  profiles.assign(0, a);
  profiles.assign(1, b);
  assert.throws(() => profiles.assign(1, a), /taken/);
  const picks = [new PlayerSelection(false), new PlayerSelection(false)];
  profiles.restore(picks);
  picks[0].characterIndex = 1;
  picks[1].skillTurn = 1;
  profiles.remember(picks);
  const next = new Profiles();
  next.load();
  const fresh = [new PlayerSelection(false), new PlayerSelection(false)];
  next.restore(fresh);
  assert.equal(fresh[0].character.id, picks[0].character.id);
  assert.equal(fresh[1].skill.id, picks[1].skill.id);
  fresh[1].ready = true;
  next.assign(0, null);
  next.restore(fresh, true);
  assert.equal(fresh[0].profile, undefined);
  assert.equal(fresh[1].ready, true);
  const before = stored;
  next.remember([fresh[0], new PlayerSelection(true)]);
  assert.equal(stored, before);
  assert.throws(() => profiles.assign(1, null), /stale/);
  globalThis.localStorage.setItem = () => {
    throw Error('quota');
  };
  assert.throws(() => next.remove(1), /quota/);
  assert.equal(next.active(1).id, b.id);
  assert.equal(stored, before);
});
