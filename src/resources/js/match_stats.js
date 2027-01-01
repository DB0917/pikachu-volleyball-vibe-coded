export const HISTORY_LIMIT = 50;
export const OPPONENTS = ['player', 'guest', 'cpu'];

export function emptyStats() {
  return {
    wins: 0,
    losses: 0,
    streak: 0,
    bestStreak: 0,
    scored: 0,
    conceded: 0,
    opponents: {},
    skills: {},
    history: [],
  };
}

function counters(row, keys) {
  return (
    row && keys.every((key) => Number.isSafeInteger(row[key]) && row[key] >= 0)
  );
}

function validHistory(entry) {
  return (
    entry &&
    typeof entry.id === 'string' &&
    Number.isSafeInteger(entry.endedAt) &&
    entry.endedAt > 0 &&
    entry.endedAt <= 8640000000000000 &&
    OPPONENTS.includes(entry.mode) &&
    [0, 1].includes(entry.side) &&
    (entry.mode === 'player'
      ? typeof entry.opponentId === 'string' &&
        typeof entry.opponentName === 'string'
      : entry.opponentId === null && entry.opponentName === null) &&
    typeof entry.skill === 'string' &&
    typeof entry.opponentSkill === 'string' &&
    ['time', 'wins', 'mixed'].includes(entry.cooldown) &&
    counters(entry, ['scored', 'conceded', 'uses', 'opponentUses', 'target']) &&
    entry.scored !== entry.conceded &&
    Math.max(entry.scored, entry.conceded) === entry.target
  );
}

// First-generation PV1 saves have an empty progress object.
export function validStats(stats) {
  if (stats === undefined) return true;
  return (
    counters(stats, [
      'wins',
      'losses',
      'streak',
      'bestStreak',
      'scored',
      'conceded',
    ]) &&
    stats.opponents &&
    typeof stats.opponents === 'object' &&
    !Array.isArray(stats.opponents) &&
    Object.values(stats.opponents).every((row) =>
      counters(row, ['played', 'wins'])
    ) &&
    stats.skills &&
    typeof stats.skills === 'object' &&
    !Array.isArray(stats.skills) &&
    Object.values(stats.skills).every((row) =>
      counters(row, ['played', 'wins', 'uses', 'points'])
    ) &&
    Array.isArray(stats.history) &&
    stats.history.length <= HISTORY_LIMIT &&
    stats.history.every(validHistory)
  );
}

// Freeze identities at confirmation. A mid-game change of seats applies next match.
export class MatchStats {
  constructor(choices, cooldown) {
    this.cooldown = cooldown;
    this.sides = choices.map((choice) => ({
      id: choice.cpu ? null : choice.profile?.id ?? null,
      name: choice.cpu ? null : choice.profile?.name ?? null,
      cpu: choice.cpu,
      skill: choice.skill.id,
      uses: 0,
      points: 0,
    }));
  }

  recordPoint(players, scorer) {
    this.sides.forEach((side, i) => {
      const uses = players[i].skill.uses || 0;
      // Several dashes can contribute to a single winning rally.
      if (i === scorer && uses > side.uses) side.points++;
      side.uses = uses;
    });
  }

  results(scores, target, id, endedAt) {
    return this.sides.map((self, side) => {
      const other = this.sides[1 - side];
      return {
        id,
        endedAt,
        side,
        target,
        cooldown: this.cooldown,
        mode: other.cpu ? 'cpu' : other.id ? 'player' : 'guest',
        opponentId: other.id,
        opponentName: other.name,
        scored: scores[side],
        conceded: scores[1 - side],
        skill: self.skill,
        opponentSkill: other.skill,
        uses: self.uses,
        opponentUses: other.uses,
      };
    });
  }
}

export function addResult(profile, result, points) {
  const stats = profile.progress.stats || emptyStats();
  if (stats.history.some((entry) => entry.id === result.id)) return profile;
  const won = Number(result.scored > result.conceded);
  const streak = won ? stats.streak + 1 : 0;
  const mode = stats.opponents[result.mode] || { played: 0, wins: 0 };
  const skill = stats.skills[result.skill] || {
    played: 0,
    wins: 0,
    uses: 0,
    points: 0,
  };
  const next = {
    wins: stats.wins + won,
    losses: stats.losses + (1 - won),
    streak,
    bestStreak: Math.max(streak, stats.bestStreak),
    scored: stats.scored + result.scored,
    conceded: stats.conceded + result.conceded,
    opponents: {
      ...stats.opponents,
      [result.mode]: { played: mode.played + 1, wins: mode.wins + won },
    },
    skills: {
      ...stats.skills,
      [result.skill]: {
        played: skill.played + 1,
        wins: skill.wins + won,
        uses: skill.uses + result.uses,
        points: skill.points + points,
      },
    },
    history: [result, ...stats.history].slice(0, HISTORY_LIMIT),
  };
  return {
    ...profile,
    updated: result.endedAt,
    progress: { ...profile.progress, stats: next },
  };
}
