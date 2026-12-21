// 당구 점수판 규칙 엔진
// 화면과 분리된 순수 함수만 둡니다. 경기 상태는 "설정 + 동작 목록"으로만 저장하고,
// 점수·이닝·에버리지·하이런은 매번 동작 목록을 처음부터 다시 계산합니다.
// 그래서 되돌리기는 마지막 동작을 빼는 것으로 끝나고, 숫자가 어긋날 일이 없습니다.

export const DISCIPLINES = Object.freeze({
  THREE_CUSHION: '3c', // 3구 (3쿠션)
  FOUR_BALL: '4b', // 4구
});

export const ACTIONS = Object.freeze({
  SCORE: 'score', // 득점 +1
  SCORE2: 'score2', // 득점 +2 (PBA 뱅크샷 등)
  MINUS: 'minus', // 이번 차례 점수 -1 (잘못 누른 점수 바로잡기)
  FOUL: 'foul', // 예전 기록 호환용. PBA 룰이라 지금은 버튼이 없음
  TURN: 'turn', // 차례 넘기기 (공타)
  FINISH: 'finish', // 4구 마무리 3쿠션 성공
  END: 'end', // 경기 중도 종료
});

const DEFAULT_OPTIONS = Object.freeze({
  finish3c: true, // 4구: 목표 점수를 채운 뒤 마무리 3쿠션을 쳐야 승리
  inningLimit: null, // 이닝 제한 (null = 없음)
  inningLimitResult: 'rate', // 이닝 제한 도달 시: 'rate' = 달성률(점수÷목표) 높은 쪽 승, 'draw' = 무조건 무승부
  foulEndsTurn: true, // 파울을 누르면 차례도 자동으로 넘어감
  shotClock: null, // 이닝 제한시간 (null = 없음). { seconds, reset: 'turn'|'score', onExpire: 'alert'|'auto' }
});

export const SHOT_RESETS = ['turn', 'score']; // 시간을 다시 재는 때: 차례마다 / 득점할 때마다
export const SHOT_EXPIRES = ['alert', 'auto']; // 시간이 끝나면: 알림만 / 자동 차례 넘김

/**
 * 경기 설정을 만들고 검사합니다. 문제가 있으면 오류를 던집니다.
 * @param {object} input
 *   mode: 'match' | 'practice'
 *   discipline: '3c' | '4b'
 *   players: [{ id, name, target, guest? }]  (경기 2~4명, 연습 1명, 차례 순서대로)
 *   options: { finish3c, inningLimit, inningLimitResult, foulEndsTurn, shotClock }
 *   practice: { targetInnings, targetScore }  (연습일 때만)
 */
export function createGame(input) {
  const mode = input.mode ?? 'match';
  if (mode !== 'match' && mode !== 'practice') throw new Error('mode는 match 또는 practice여야 합니다.');

  const discipline = input.discipline;
  if (!Object.values(DISCIPLINES).includes(discipline)) throw new Error('종목은 3구(3c) 또는 4구(4b)여야 합니다.');

  const players = (input.players ?? []).map((p) => ({
    id: p.id,
    name: String(p.name ?? '').trim(),
    target: p.target,
    guest: Boolean(p.guest),
  }));

  if (mode === 'match' && (players.length < 2 || players.length > 4)) {
    throw new Error('경기는 선수 2~4명이 모두 지정돼야 시작할 수 있습니다.');
  }
  if (mode === 'practice' && players.length !== 1) {
    throw new Error('연습은 선수 1명을 지정해야 시작할 수 있습니다.');
  }
  for (const p of players) {
    if (p.id === undefined || p.id === null || p.id === '') throw new Error('선수가 지정되지 않은 자리가 있습니다.');
    if (!p.name) throw new Error('선수 이름이 비어 있습니다.');
  }
  const ids = players.map((p) => p.id);
  if (new Set(ids).size !== ids.length) throw new Error('같은 선수를 한 경기에 두 번 넣을 수 없습니다.');

  let practice = null;
  if (mode === 'practice') {
    const targetInnings = input.practice?.targetInnings ?? null;
    const targetScore = input.practice?.targetScore ?? null;
    if (targetInnings !== null && !(Number.isInteger(targetInnings) && targetInnings > 0)) {
      throw new Error('목표 이닝은 1 이상의 정수여야 합니다.');
    }
    if (targetScore !== null && !(Number.isInteger(targetScore) && targetScore > 0)) {
      throw new Error('목표 점수는 1 이상의 정수여야 합니다.');
    }
    practice = { targetInnings, targetScore };
    players[0].target = targetScore;
  } else {
    for (const p of players) {
      if (!(Number.isInteger(p.target) && p.target > 0)) throw new Error(`${p.name} 선수의 목표 점수가 올바르지 않습니다.`);
    }
  }

  const options = { ...DEFAULT_OPTIONS, ...(input.options ?? {}) };
  if (discipline !== DISCIPLINES.FOUR_BALL) options.finish3c = false;
  if (mode === 'practice') {
    options.finish3c = false;
    options.inningLimit = null;
  }
  if (options.inningLimit !== null && !(Number.isInteger(options.inningLimit) && options.inningLimit > 0)) {
    throw new Error('이닝 제한은 1 이상의 정수여야 합니다.');
  }
  if (!['rate', 'draw'].includes(options.inningLimitResult)) throw new Error('이닝 제한 결과 방식이 올바르지 않습니다.');
  if (options.shotClock) {
    const c = options.shotClock;
    if (!(Number.isInteger(c.seconds) && c.seconds >= 5 && c.seconds <= 600)) throw new Error('이닝 제한시간은 5~600초로 입력해 주세요.');
    if (!SHOT_RESETS.includes(c.reset ?? 'turn') || !SHOT_EXPIRES.includes(c.onExpire ?? 'alert')) throw new Error('이닝 제한시간 설정이 올바르지 않습니다.');
    options.shotClock = { seconds: c.seconds, reset: c.reset ?? 'score', onExpire: c.onExpire ?? 'alert' };
  } else options.shotClock = null;

  return { mode, discipline, players, options, practice, actions: [] };
}

/** 동작을 하나 추가합니다. 지금 상태에서 할 수 없는 동작이면 오류를 던집니다. 원본은 바꾸지 않습니다. */
export function apply(game, action) {
  const state = computeState(game);
  const allowed = allowedActions(state);
  if (!allowed.includes(action)) {
    throw new Error(`지금은 '${action}' 동작을 할 수 없습니다.`);
  }
  return { ...game, actions: [...game.actions, action] };
}

/** 선공을 바꿀 수 있는지: 경기(2~4명)이고 아직 아무 동작도 없을 때(첫 득점·차례 넘김 전)만 */
export function canRotateFirst(game) {
  return game.mode === 'match' && game.actions.length === 0 && game.players.length >= 2;
}

/**
 * 선공 바꾸기: 차례 순서를 한 칸 돌립니다(김→이→박 ⇒ 이→박→김).
 * 선수 칸도 차례 순서대로 함께 옮겨져, 언제나 왼쪽(세로 화면은 맨 위) 칸이 선공입니다(2026-12-21).
 * 예전 버전이 남긴 seats(처음 앉은 자리)는 지웁니다.
 */
export function rotateFirst(game) {
  if (!canRotateFirst(game)) throw new Error('선공은 첫 동작 전에만 바꿀 수 있습니다.');
  const { seats: _old, ...rest } = game;
  return { ...rest, players: [...game.players.slice(1), game.players[0]] };
}

/** 화면에 칸을 놓을 순서: 차례 순서의 번호(players 안의 위치) 목록. 지금은 언제나 차례 순서 그대로이고, seats는 예전 버전(v8~v10)에서 시작한 경기를 그대로 보여 주려고만 씀 */
export function seatOrder(game) {
  const idx = game.players.map((_, i) => i);
  if (!game.seats) return idx;
  const order = game.seats.map((id) => game.players.findIndex((p) => p.id === id));
  return order.length === idx.length && order.every((i) => i >= 0) ? order : idx;
}

/** 마지막 동작을 취소합니다. 경기가 끝난 뒤에도 마지막 동작(종료를 만든 동작)을 취소할 수 있습니다. */
export function undo(game) {
  if (game.actions.length === 0) return game;
  return { ...game, actions: game.actions.slice(0, -1) };
}

/** 지금 상태에서 누를 수 있는 동작 목록 */
export function allowedActions(state) {
  if (state.over) return [];
  const cur = state.players[state.current];
  const minus = cur.run > 0 ? [ACTIONS.MINUS] : []; // 이번 차례에 얻은 점수가 있을 때만 뺄 수 있음
  if (cur.finishing) return [ACTIONS.FINISH, ...minus, ACTIONS.TURN, ACTIONS.END];
  return [ACTIONS.SCORE, ACTIONS.SCORE2, ...minus, ACTIONS.TURN, ACTIONS.END];
}

/**
 * 설정과 동작 목록으로 현재 상태를 계산합니다.
 * 반환값의 players[i]:
 *   score 총점, innings 친 이닝 수(지금 치는 차례 포함), average 에버리지,
 *   highRun 하이런, fouls 파울 수(예전 기록용), inningScores 이닝별 점수, run 이번 차례 연속 득점,
 *   remaining 남은 점수, finishing 4구 마무리 중 여부
 */
export function computeState(game) {
  const n = game.players.length;
  const players = game.players.map((p) => ({
    id: p.id,
    name: p.name,
    guest: p.guest,
    target: p.target,
    score: 0,
    innings: 0,
    highRun: 0,
    fouls: 0,
    inningScores: [],
    run: 0,
    finishing: false,
  }));

  const s = {
    mode: game.mode,
    discipline: game.discipline,
    players,
    current: 0,
    inning: 1, // 지금 진행 중인 이닝 (모든 선수가 한 번씩 치면 1 증가)
    over: false,
    status: 'playing', // playing | complete | abandoned
    endReason: null, // target | finish | inningLimit | practiceTarget | practiceInnings | abandoned
    winnerIds: [],
    draw: false,
    practiceSuccess: null,
    events: [], // 음성 안내 등 화면 쪽에서 쓸 마지막 동작의 결과
  };

  let turnActions = 0; // 지금 차례에 누른 동작 수
  const startTurn = (idx) => {
    turnActions = 0;
    const p = players[idx];
    p.innings += 1;
    p.inningScores.push(0);
    p.run = 0;
  };
  startTurn(0);

  for (const action of game.actions) {
    s.events = [];
    const p = players[s.current];
    if ([ACTIONS.SCORE, ACTIONS.SCORE2, ACTIONS.MINUS, ACTIONS.FOUL].includes(action)) turnActions += 1;

    if (action === ACTIONS.SCORE || action === ACTIONS.SCORE2) {
      const pts = action === ACTIONS.SCORE2 ? 2 : 1;
      p.score += pts;
      p.run += pts;
      p.inningScores[p.inningScores.length - 1] += pts;
      p.highRun = Math.max(p.highRun, p.run);
      s.events.push({ type: 'score', run: p.run, points: pts });
      afterScoreChange(s, game, p);
    } else if (action === ACTIONS.MINUS) {
      p.score -= 1;
      p.run -= 1;
      p.inningScores[p.inningScores.length - 1] -= 1;
      p.highRun = Math.max(0, ...p.inningScores); // 바로잡은 점수로 하이런 다시 계산
      s.events.push({ type: 'minus', run: p.run });
      afterScoreChange(s, game, p);
    } else if (action === ACTIONS.FOUL) {
      p.score -= 1;
      p.fouls += 1;
      p.inningScores[p.inningScores.length - 1] -= 1;
      s.events.push({ type: 'foul' });
      afterScoreChange(s, game, p);
      if (game.options.foulEndsTurn) endTurn(s, game, startTurn);
    } else if (action === ACTIONS.TURN) {
      endTurn(s, game, startTurn);
    } else if (action === ACTIONS.FINISH) {
      s.events.push({ type: 'finish' });
      finishGame(s, 'finish', [p.id]);
    } else if (action === ACTIONS.END) {
      // 막 시작해서 아무것도 안 한 차례는 이닝으로 세지 않음(에버리지가 억울하게 낮아지지 않게)
      if (turnActions === 0 && p.innings > 0) {
        p.innings -= 1;
        p.inningScores.pop();
      }
      s.over = true;
      // 목표 없는 자유 연습은 '끝내기'가 정상 종료, 그 밖에는 미완료
      const freePractice = game.mode === 'practice' && game.practice.targetInnings === null && game.practice.targetScore === null;
      s.status = freePractice ? 'complete' : 'abandoned';
      s.endReason = freePractice ? 'practiceEnd' : 'abandoned';
      s.events.push({ type: freePractice ? 'practiceEnd' : 'abandoned' });
    }
    if (s.over) break;
  }

  for (const p of players) {
    p.remaining = p.target === null || p.target === undefined ? null : Math.max(0, p.target - p.score);
    p.average = average(p.score, p.innings);
  }
  return s;
}

function afterScoreChange(s, game, p) {
  const target = p.target;
  if (target === null || target === undefined) return;

  if (game.mode === 'practice') {
    if (p.score >= target) {
      s.practiceSuccess = true;
      finishGame(s, 'practiceTarget', [p.id]);
      s.events.push({ type: 'practiceSuccess' });
    }
    return;
  }

  if (game.options.finish3c) {
    const wasFinishing = p.finishing;
    p.finishing = p.score >= target;
    if (p.finishing && !wasFinishing) s.events.push({ type: 'finishing' });
    return;
  }

  if (p.score >= target) finishGame(s, 'target', [p.id]);
}

function endTurn(s, game, startTurn) {
  if (s.over) return;
  const n = s.players.length;
  const lastInOrder = s.current === n - 1;

  if (game.mode === 'practice') {
    const p = s.players[0];
    const limit = game.practice.targetInnings;
    if (limit !== null && p.innings >= limit) {
      s.practiceSuccess = game.practice.targetScore === null ? null : false;
      finishGame(s, 'practiceInnings', []);
      s.events.push({ type: 'practiceInningsOver' });
      return;
    }
    s.inning += 1;
    startTurn(0);
    s.events.push({ type: 'turn', next: 0 });
    return;
  }

  if (lastInOrder) {
    const limit = game.options.inningLimit;
    if (limit !== null && s.inning >= limit) {
      decideByInningLimit(s, game);
      return;
    }
    s.inning += 1;
  }
  s.current = (s.current + 1) % n;
  startTurn(s.current);
  s.events.push({ type: 'turn', next: s.current });
  if (game.options.inningLimit !== null && s.inning === game.options.inningLimit && s.current === 0) {
    s.events.push({ type: 'lastInning' });
  }
}

function decideByInningLimit(s, game) {
  if (game.options.inningLimitResult === 'draw') {
    finishGame(s, 'inningLimit', []);
    return;
  }
  const rates = s.players.map((p) => p.score / p.target);
  const best = Math.max(...rates);
  const winners = s.players.filter((_, i) => rates[i] === best).map((p) => p.id);
  finishGame(s, 'inningLimit', winners.length === 1 ? winners : []);
}

function finishGame(s, reason, winnerIds) {
  s.over = true;
  s.status = 'complete';
  s.endReason = reason;
  s.winnerIds = winnerIds;
  s.draw = s.mode === 'match' && winnerIds.length === 0;
  s.events.push(s.draw ? { type: 'draw' } : { type: 'gameOver', winnerIds });
}

export function average(score, innings) {
  return innings > 0 ? score / innings : 0;
}

/**
 * 끝난 경기를 기록으로 바꿉니다. 통계 모듈은 이 기록만 읽습니다.
 * @param {object} game
 * @param {object} meta { id, date(ISO 문자열), includeInStats(미완료 경기용, 기본 true) }
 */
export function toRecord(game, meta) {
  const s = computeState(game);
  if (!s.over) throw new Error('끝나지 않은 경기는 기록으로 저장할 수 없습니다.');
  return {
    id: meta.id,
    date: meta.date,
    mode: game.mode,
    discipline: game.discipline,
    status: s.status,
    includeInStats: meta.includeInStats ?? true,
    endReason: s.endReason,
    practice: game.practice,
    practiceSuccess: s.practiceSuccess,
    players: s.players.map((p) => ({
      playerId: p.id,
      name: p.name,
      guest: p.guest,
      target: p.target,
      score: p.score,
      innings: p.innings,
      highRun: p.highRun,
      fouls: p.fouls,
      inningScores: [...p.inningScores],
      result: s.mode !== 'match' || s.status !== 'complete' ? null : s.draw ? 'draw' : s.winnerIds.includes(p.id) ? 'win' : 'loss',
    })),
  };
}
