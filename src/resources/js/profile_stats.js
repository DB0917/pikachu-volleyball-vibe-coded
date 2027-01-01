import { SKILLS } from './skills.js';
import { emptyStats, HISTORY_LIMIT, OPPONENTS } from './match_stats.js';

const lang = document.documentElement.lang;
const t = (en, zh, ko) => ({ en, zh, ko }[lang] || en);
const modes = {
  player: t('Player', '玩家', '플레이어'),
  guest: t('Guest', '訪客', '게스트'),
  cpu: 'CPU',
};
const cooldowns = {
  time: t('Timed', '時間 CD', '시간'),
  wins: t('Points', '得分 CD', '득점'),
  mixed: t('Mixed', '混合 CD', '혼합'),
};
const played = t('Played', '場次', '경기');
const wins = t('Wins', '勝', '승');
const losses = t('Losses', '敗', '패');
const winRate = t('Win rate', '勝率', '승률');
const skillName = (id) => SKILLS.find((s) => s.id === id)?.name[lang] || id;
const percent = (won, games) =>
  games ? +((100 * won) / games).toFixed(1) + '%' : '—';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function table(headers, rows) {
  const table = element('table');
  const header = table.createTHead().insertRow();
  for (const title of headers) header.append(element('th', title));
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  return table;
}

function career(stats, panel) {
  const games = stats.wins + stats.losses;
  const summary = element('div', undefined, 'career-summary');
  for (const [title, value] of [
    [winRate, percent(stats.wins, games)],
    [played, games],
    [wins, stats.wins],
    [losses, stats.losses],
    [t('Streak', '目前連勝', '현재 연승'), stats.streak],
    [t('Best streak', '最高連勝', '최다 연승'), stats.bestStreak],
    [t('Scored', '總得分', '득점'), stats.scored],
    [t('Allowed', '總失分', '실점'), stats.conceded],
  ]) {
    const cell = element('div');
    cell.append(element('strong', value), element('span', title));
    summary.append(cell);
  }
  panel.append(
    summary,
    table(
      [t('Opponent', '對手', '상대'), played, wins, losses, winRate],
      OPPONENTS.map((mode) => {
        const row = stats.opponents[mode] || { played: 0, wins: 0 };
        return [
          modes[mode],
          row.played,
          row.wins,
          row.played - row.wins,
          percent(row.wins, row.played),
        ];
      })
    )
  );
  panel.append(
    element(
      'p',
      t(
        'Only completed matches count. Practice and test court are excluded.',
        '只計入打到目標分數的完整比賽。練習模式、測試場及中途重開不列入。',
        '완료된 경기만 기록합니다. 연습, 테스트 및 재시작은 제외됩니다.'
      )
    )
  );
}

function skillStats(stats, panel) {
  const rows = SKILLS.map(({ id }) => {
    const row = stats.skills[id] || { played: 0, wins: 0, uses: 0, points: 0 };
    return [
      skillName(id),
      row.played,
      percent(row.wins, row.played),
      id === 'none' ? '—' : row.uses,
      id === 'none' ? '—' : row.points,
    ];
  });
  panel.append(
    table(
      [
        t('Skill', '技能', '기술'),
        played,
        winRate,
        t('Uses', '發動', '사용'),
        t('Pts*', '得分*', '득점*'),
      ],
      rows
    ),
    element(
      'p',
      t(
        '* Rallies won after using this skill. Several uses in the same rally count as one point. Win rate covers all matches with the skill equipped.',
        '* 得分指發動技能後贏下的回合，同一回合多次發動只計 1 分。勝率以選用該技能的完整比賽計算。',
        '* 기술을 사용한 뒤 이긴 랠리 수입니다. 여러 번 사용해도 랠리당 1점입니다. 승률은 해당 기술을 장착한 경기 기준입니다.'
      )
    )
  );
}

function history(stats, panel) {
  if (!stats.history.length) {
    panel.append(
      element(
        'p',
        t(
          'Finish a match to see it here.',
          '完成第一場比賽後，就能在這裡查看紀錄。',
          '경기를 마치면 여기에 기록됩니다.'
        )
      )
    );
    return;
  }
  const list = element('ol', undefined, 'match-list');
  list.tabIndex = 0;
  const date = new Intl.DateTimeFormat(lang, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  for (const game of stats.history) {
    const won = game.scored > game.conceded;
    const row = element('li', undefined, won ? 'victory' : 'defeat');
    const headline = element('div');
    const opponent = game.opponentName
      ? modes.player + ' · ' + game.opponentName
      : modes[game.mode];
    headline.append(
      element('b', won ? t('W', '勝', '승') : t('L', '敗', '패')),
      element('strong', game.scored + ' – ' + game.conceded),
      element('span', opponent),
      element('time', date.format(game.endedAt))
    );
    const skills = element('div');
    const describe = (id, uses) =>
      skillName(id) + (id === 'none' ? '' : ' ×' + uses);
    skills.append(
      element(
        'span',
        game.side +
          1 +
          'P · ' +
          describe(game.skill, game.uses) +
          '  vs  ' +
          describe(game.opponentSkill, game.opponentUses)
      ),
      element('small', cooldowns[game.cooldown])
    );
    row.append(headline, skills);
    list.append(row);
  }
  panel.append(list);
}

export function setupStats(container) {
  const nav = element('div', undefined, 'stats-tabs');
  const panel = element('div', undefined, 'stats-panel');
  const tabs = [
    [t('Career', '生涯', '통산'), career],
    [
      t(
        'Last ' + HISTORY_LIMIT,
        '近 ' + HISTORY_LIMIT + ' 場',
        '최근 ' + HISTORY_LIMIT + '경기'
      ),
      history,
    ],
    [t('Skills', '技能', '기술'), skillStats],
  ];
  let current = 0;
  let stats;
  function show(index) {
    current = index;
    [...nav.children].forEach((button, i) =>
      button.setAttribute('aria-pressed', i === index)
    );
    panel.replaceChildren();
    tabs[index][1](stats, panel);
  }
  tabs.forEach(([title], index) => {
    const button = element('button', title);
    button.type = 'button';
    button.onclick = () => show(index);
    nav.append(button);
  });
  container.append(nav, panel);
  return (profile) => {
    container.hidden = !profile;
    if (!profile) return;
    stats = profile.progress.stats || emptyStats();
    show(current);
  };
}
