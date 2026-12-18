// 에버리지 통계와 초기화
// 통계는 저장된 경기 기록(engine.toRecord 결과)에서 그때그때 다시 계산합니다.
// "초기화"는 기록을 지우지 않고 집계 시작 시점(reset)만 남기며, 취소(undone)할 수 있습니다.

import { average } from './engine.js';

/**
 * 초기화 기록을 하나 만듭니다.
 * @param {object} p { id, at(ISO 문자열), playerId(null = 모든 선수), discipline(null = 모든 종목) }
 */
export function createReset({ id, at, playerId = null, discipline = null }) {
  return { id, at, playerId, discipline, undone: false };
}

/** 초기화를 취소합니다(되돌리기). 원본 배열은 바꾸지 않습니다. */
export function undoReset(resets, resetId) {
  return resets.map((r) => (r.id === resetId ? { ...r, undone: true } : r));
}

/** 이 선수·종목에 적용되는, 취소되지 않은 초기화 시점들(오래된 순) */
export function applicableResets(resets, playerId, discipline) {
  return resets
    .filter((r) => !r.undone)
    .filter((r) => r.playerId === null || r.playerId === playerId)
    .filter((r) => r.discipline === null || r.discipline === discipline)
    .map((r) => r.at)
    .sort();
}

/** 집계 시작 시점. 초기화한 적이 없으면 null(처음부터) */
export function statsSince(resets, playerId, discipline) {
  const list = applicableResets(resets, playerId, discipline);
  return list.length ? list[list.length - 1] : null;
}

/**
 * 선수 한 명의 종목별 통계.
 * @param {object[]} records 경기 기록 목록
 * @param {object[]} resets 초기화 기록 목록
 * @param {object} q { playerId, discipline, mode('match'|'practice', 기본 match), from, to }
 *   from/to를 주면 그 구간(from 초과 ~ to 이하)을 계산합니다. 주지 않으면 마지막 초기화 이후 전체입니다.
 */
export function playerStats(records, resets, q) {
  const mode = q.mode ?? 'match';
  const from = q.from !== undefined ? q.from : statsSince(resets, q.playerId, q.discipline);
  const to = q.to ?? null;

  const games = records
    .filter((r) => r.mode === mode && r.discipline === q.discipline && r.includeInStats !== false)
    .filter((r) => from === null || r.date > from)
    .filter((r) => to === null || r.date <= to)
    .map((r) => ({ record: r, me: r.players.find((p) => p.playerId === q.playerId && !p.guest) }))
    .filter((g) => g.me)
    .sort((a, b) => (a.record.date < b.record.date ? -1 : a.record.date > b.record.date ? 1 : 0));

  const sum = (list, key) => list.reduce((acc, g) => acc + g.me[key], 0);
  const score = sum(games, 'score');
  const innings = sum(games, 'innings');
  const recent = games.slice(-10);

  const trend = games.map((g) => ({
    recordId: g.record.id,
    date: g.record.date,
    average: average(g.me.score, g.me.innings),
  }));

  const result = {
    playerId: q.playerId,
    discipline: q.discipline,
    mode,
    since: from,
    until: to,
    games: games.length,
    score,
    innings,
    average: average(score, innings), // 누적 에버리지 = 총점 ÷ 총 이닝
    recent10Average: average(sum(recent, 'score'), sum(recent, 'innings')),
    bestGameAverage: trend.length ? Math.max(...trend.map((t) => t.average)) : 0,
    highRun: games.length ? Math.max(...games.map((g) => g.me.highRun)) : 0,
    fouls: sum(games, 'fouls'),
    foulsPerGame: games.length ? sum(games, 'fouls') / games.length : 0,
    wins: games.filter((g) => g.me.result === 'win').length,
    losses: games.filter((g) => g.me.result === 'loss').length,
    draws: games.filter((g) => g.me.result === 'draw').length,
    trend,
  };

  if (mode === 'practice') {
    const judged = games.filter((g) => g.record.practiceSuccess !== null && g.record.practiceSuccess !== undefined);
    result.practiceSuccesses = judged.filter((g) => g.record.practiceSuccess === true).length;
    result.practiceJudged = judged.length;
  }
  return result;
}

/**
 * 초기화로 나뉜 구간별 통계(지난 구간 보기). 가장 오래된 구간부터.
 * 마지막 항목이 지금 집계 중인 구간입니다.
 */
export function statsPeriods(records, resets, q) {
  const cuts = applicableResets(resets, q.playerId, q.discipline);
  const bounds = [null, ...cuts];
  return bounds.map((from, i) => {
    const to = i + 1 < bounds.length ? bounds[i + 1] : null;
    return playerStats(records, resets, { ...q, from, to });
  });
}

/**
 * 경기 후 선수 재지정: 기록 안의 한 선수를 다른 등록 선수로 바꿉니다.
 * 통계는 기록에서 다시 계산하므로 두 선수 모두 자동으로 고쳐집니다.
 * @param {object} record
 * @param {*} fromId 바꿀 선수
 * @param {object} to { id, name, guest? }
 */
export function reassignPlayer(record, fromId, to) {
  if (!record.players.some((p) => p.playerId === fromId)) throw new Error('이 경기에 없는 선수입니다.');
  if (fromId !== to.id && record.players.some((p) => p.playerId === to.id)) {
    throw new Error('이미 이 경기에 들어 있는 선수로는 바꿀 수 없습니다.');
  }
  return {
    ...record,
    players: record.players.map((p) =>
      p.playerId === fromId ? { ...p, playerId: to.id, name: to.name, guest: Boolean(to.guest) } : p,
    ),
  };
}
