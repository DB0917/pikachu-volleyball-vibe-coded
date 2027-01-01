import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import { MatchStats } from '../src/resources/js/match_stats.js';
import { MatchBackups } from '../src/resources/js/match_backups.js';
import {
  createProfile,
  backupKey,
  Profiles,
  exportCode,
  importCode,
} from '../src/resources/js/profiles.js';
import { SKILLS } from '../src/resources/js/skills.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

function roster() {
  let saved = null;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => saved,
      setItem: (_, value) => {
        saved = value;
      },
    },
  });
  const profiles = new Profiles();
  profiles.assign(0, createProfile('左'));
  profiles.assign(1, createProfile('右'));
  return profiles;
}

function match(profiles, opponent = 'player') {
  return new MatchStats(
    [
      { profile: profiles.active(0), skill: { id: 'dash' } },
      {
        profile: opponent === 'player' ? profiles.active(1) : undefined,
        cpu: opponent === 'cpu',
        skill: { id: 'sniper' },
      },
    ],
    'time'
  );
}

function connect(profiles, backups, side, key) {
  const player = profiles.active(side);
  profiles.linkBackup(player, {
    origin: 'https://example.org',
    id: 'player-' + side,
    revision: 1,
    savedAt: Date.now(),
  });
  backups.login(player.id, key);
  return player.id;
}

test('match backups serialize each player separately and skip duplicate results and guests', async () => {
  const profiles = roster();
  const calls = [];
  const upload = (origin, id, key, profile, revision) =>
    new Promise((resolve) => {
      calls.push({
        id,
        key,
        profile,
        revision,
        complete: () =>
          resolve({ origin, id, revision: revision + 1, savedAt: Date.now() }),
      });
    });
  const backups = new MatchBackups(profiles, () => {}, upload);
  const keys = await Promise.all(
    ['password-left', 'password-right'].map(backupKey)
  );
  const left = connect(profiles, backups, 0, keys[0]);
  const right = connect(profiles, backups, 1, keys[1]);
  const first = match(profiles);
  backups.finishMatch(first, [5, 3], 5);
  backups.finishMatch(first, [5, 3], 5);
  backups.finishMatch(match(profiles, 'guest'), [4, 5], 5);
  assert.equal(calls.length, 2);
  assert.deepEqual(
    calls.map((c) => c.id),
    ['player-0', 'player-1']
  );
  assert.equal(calls[0].key, keys[0]);
  assert.equal(calls[1].key, keys[1]);
  assert.equal(keys[0].extractable, false);
  assert.equal(profiles.active(0).progress.stats.history.length, 2);
  assert.equal(profiles.snapshot.includes('password-left'), false);
  profiles.load();
  calls[1].complete();
  calls[0].complete();
  await Promise.resolve();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].revision, 2);
  assert.equal(calls[2].profile.progress.stats.history.length, 2);
  calls[2].complete();
  await Promise.resolve();
  assert.equal(profiles.links[left].revision, 3);
  assert.equal(profiles.links[right].revision, 2);
  backups.logout(left);
  backups.finishMatch(match(profiles, 'cpu'), [5, 0], 5);
  assert.equal(calls.length, 3);
  assert.equal(new MatchBackups(profiles, () => {}).session(right), undefined);
});

test('offline retries retain results, conflicts stop sync and changed links lose access', async () => {
  const profiles = roster();
  let failure = 'offline';
  let attempts = 0;
  const backups = new MatchBackups(
    profiles,
    () => {},
    async (origin, id, key, profile, revision) => {
      attempts++;
      if (failure) throw Error(failure);
      return { origin, id, revision: revision + 1, savedAt: Date.now() };
    }
  );
  const left = connect(profiles, backups, 0, await backupKey('password-left'));
  const right = connect(
    profiles,
    backups,
    1,
    await backupKey('password-right')
  );
  profiles.linkBackup(profiles.active(1), {
    ...profiles.links[right],
    id: 'different',
  });
  backups.finishMatch(match(profiles), [5, 2], 5);
  await Promise.resolve();
  assert.equal(backups.session(right), undefined);
  assert.equal(attempts, 1);
  assert.equal(backups.session(left).error, 'offline');
  assert.equal(profiles.active(0).progress.stats.wins, 1);
  failure = null;
  backups.reconnect();
  await Promise.resolve();
  assert.equal(profiles.links[left].revision, 2);
  failure = 'conflict';
  backups.finishMatch(match(profiles), [5, 0], 5);
  await Promise.resolve();
  assert.equal(backups.session(left).error, 'conflict');
  backups.finishMatch(match(profiles), [5, 4], 5);
  assert.equal(attempts, 3);
  assert.equal(profiles.active(0).progress.stats.wins, 3);
});

test('both sides share a match ID, even after a seat change, and repeat settlement is harmless', () => {
  const profiles = roster();
  const game = match(profiles);
  const left = profiles.active(0);
  const right = profiles.active(1);
  profiles.assign(0, createProfile('新'));
  profiles.finishMatch(game, [5, 3], 5);
  profiles.finishMatch(game, [5, 3], 5);
  profiles.load();
  const a = profiles.list.find((p) => p.id === left.id).progress.stats;
  const b = profiles.active(1).progress.stats;
  assert.equal(profiles.active(0).progress.stats, undefined);
  assert.equal(a.wins, 1);
  assert.equal(b.losses, 1);
  assert.equal(a.history[0].opponentId, right.id);
  assert.equal(b.history[0].opponentId, left.id);
  assert.equal(a.history[0].id, b.history[0].id);
  assert.equal(a.scored, b.conceded);
  assert.equal(b.history[0].skill, 'sniper');
  assert.equal(a.history[0].opponentSkill, 'sniper');
});

test('successful activations count per charge and winning rally, cancelled shots stay at zero', () => {
  const profiles = roster();
  const game = match(profiles);
  const [dash, sniper] = ['dash', 'sniper'].map((id) =>
    SKILLS.find((s) => s.id === id).create()
  );
  dash.timeBased = sniper.timeBased = true;
  const players = [
    {
      skill: dash,
      x: 40,
      y: 244,
      bounds: { left: 32, right: 184, top: 0, bottom: 244 },
    },
    { skill: sniper, sound: {} },
  ];
  const move = { xDirection: 1, yDirection: 0 };
  assert.equal(
    dash.startDash(players[0], { xDirection: 0, yDirection: 0 }),
    null
  );
  dash.startDash(players[0], move);
  dash.startDash(players[0], move);
  sniper.updateSniper(players[1], {}, { skillHit: 1, skillHeld: true }, 0.04);
  sniper.updateSniper(players[1], {}, { skillHeld: false }, 0.04);
  game.recordPoint(players, 0);
  dash.startDash(players[0], move);
  assert.equal(dash.startDash(players[0], move), null);
  game.recordPoint(players, 1);
  game.recordPoint(players, 0);
  profiles.finishMatch(game, [5, 1], 5);
  const stats = profiles.active(0).progress.stats;
  assert.deepEqual(stats.skills.dash, {
    played: 1,
    wins: 1,
    uses: 3,
    points: 1,
  });
  assert.equal(stats.history[0].opponentUses, 0);
});

test('career totals survive history trimming, encrypted transfer and rematches against guests and CPUs', async () => {
  const profiles = roster();
  for (let i = 0; i < 52; i++) {
    const game = match(
      profiles,
      i === 0 ? 'player' : i === 1 ? 'guest' : 'cpu'
    );
    profiles.finishMatch(game, i === 49 ? [0, 5] : [5, i % 5], 5);
  }
  const profile = profiles.active(0);
  const code = await exportCode(profile, 'my password');
  const {
    progress: { stats },
  } = await importCode(code, 'my password');
  assert.deepEqual(stats, profile.progress.stats);
  assert.equal(stats.history.length, 50);
  assert.equal(stats.history[0].conceded, 1);
  assert.equal(stats.history.at(-1).conceded, 2);
  assert.equal(stats.bestStreak, 49);
  assert.equal(stats.streak, 2);
  assert.equal(stats.wins, 51);
  assert.equal(stats.losses, 1);
  assert.equal(stats.scored, 255);
  assert.equal(stats.opponents.cpu.played, 50);
  assert.equal(stats.opponents.guest.played, 1);
  assert.equal(stats.opponents.player.played, 1);
  assert.equal(stats.skills.dash.played, 52);
  assert.equal(profiles.active(1).progress.stats.losses, 1);
});
