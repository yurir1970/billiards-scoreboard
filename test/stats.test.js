import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, toRecord, ACTIONS } from '../src/engine.js';
import { playerStats, statsPeriods, createReset, undoReset, statsSince, reassignPlayer } from '../src/stats.js';

const CODE = { s: ACTIONS.SCORE, d: ACTIONS.SCORE2, m: ACTIONS.MINUS, t: ACTIONS.TURN, F: ACTIONS.FINISH, e: ACTIONS.END };
const play = (game, seq) => [...seq.replace(/\s/g, '')].reduce((g, c) => apply(g, CODE[c]), game);

const A = { id: 'a', name: '김선수', target: 3 };
const B = { id: 'b', name: '이선수', target: 3 };

function record(id, date, seq, opts = {}) {
  const g = createGame({ mode: 'match', discipline: opts.discipline ?? '3c', players: opts.players ?? [A, B] });
  return toRecord(play(g, seq), { id, date, includeInStats: opts.includeInStats });
}

// r1: A 3점/2이닝 승, B 1점/1이닝
const r1 = record('r1', '2026-01-10T10:00:00Z', 's t s t ss');
// r2: B 3점/1이닝 승, A 0점/1이닝
const r2 = record('r2', '2026-02-10T10:00:00Z', 't sss');
// r3: 4구 경기 (종목 분리 확인용)
const r3 = record('r3', '2026-03-10T10:00:00Z', 'sss F', { discipline: '4b' });
const records = [r2, r1, r3]; // 날짜순이 아니어도 정렬돼야 함

test('누적 에버리지는 총점 ÷ 총 이닝 (경기별 에버리지 평균이 아님)', () => {
  const st = playerStats(records, [], { playerId: 'a', discipline: '3c' });
  assert.equal(st.games, 2);
  assert.equal(st.score, 3);
  assert.equal(st.innings, 3);
  assert.equal(st.average, 1); // 3 ÷ 3. 경기별 평균이면 (1.5 + 0) / 2 = 0.75
  assert.equal(st.bestGameAverage, 1.5);
  assert.equal(st.highRun, 2);
  assert.equal(st.wins, 1);
  assert.equal(st.losses, 1);
  assert.deepEqual(st.trend.map((t) => t.recordId), ['r1', 'r2']);
});

test('종목별로 따로 집계', () => {
  const st4 = playerStats(records, [], { playerId: 'a', discipline: '4b' });
  assert.equal(st4.games, 1);
  assert.equal(st4.score, 3);
});

test('게스트와 통계 제외 경기는 누적에 들어가지 않음', () => {
  const g = record('g1', '2026-04-01T10:00:00Z', 'sss', { players: [{ ...A, guest: true }, B] });
  const x = record('x1', '2026-04-02T10:00:00Z', 's t e', { includeInStats: false });
  const st = playerStats([...records, g, x], [], { playerId: 'a', discipline: '3c' });
  assert.equal(st.games, 2);
});

test('최근 10경기 에버리지', () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    record(`m${i}`, `2026-05-${String(i + 1).padStart(2, '0')}T10:00:00Z`, i < 2 ? 't sss' : 'sss'),
  );
  const st = playerStats(many, [], { playerId: 'a', discipline: '3c' });
  assert.equal(st.games, 12);
  assert.equal(st.recent10Average, 3); // 앞의 2경기(0점)는 최근 10경기에서 빠짐
  assert.equal(st.average, 30 / 12);
});

test('초기화: 기록은 남기고 그 뒤 경기부터 다시 집계', () => {
  const resets = [createReset({ id: 'z1', at: '2026-02-01T00:00:00Z', playerId: 'a', discipline: '3c' })];
  const st = playerStats(records, resets, { playerId: 'a', discipline: '3c' });
  assert.equal(st.since, '2026-02-01T00:00:00Z');
  assert.equal(st.games, 1);
  assert.equal(st.score, 0);
  // 다른 선수·다른 종목에는 영향 없음
  assert.equal(playerStats(records, resets, { playerId: 'b', discipline: '3c' }).games, 2);
  assert.equal(playerStats(records, resets, { playerId: 'a', discipline: '4b' }).games, 1);
});

test('초기화 범위: 선수 전체 종목, 모든 선수', () => {
  const allDisc = [createReset({ id: 'z2', at: '2026-12-31T00:00:00Z', playerId: 'a' })];
  assert.equal(playerStats(records, allDisc, { playerId: 'a', discipline: '4b' }).games, 0);
  assert.equal(playerStats(records, allDisc, { playerId: 'b', discipline: '3c' }).games, 2);
  const everyone = [createReset({ id: 'z3', at: '2026-12-31T00:00:00Z' })];
  assert.equal(playerStats(records, everyone, { playerId: 'b', discipline: '3c' }).games, 0);
});

test('초기화 취소하면 원래대로', () => {
  let resets = [createReset({ id: 'z1', at: '2026-02-01T00:00:00Z', playerId: 'a', discipline: '3c' })];
  resets = undoReset(resets, 'z1');
  assert.equal(statsSince(resets, 'a', '3c'), null);
  assert.equal(playerStats(records, resets, { playerId: 'a', discipline: '3c' }).games, 2);
});

test('지난 구간 보기', () => {
  const resets = [createReset({ id: 'z1', at: '2026-02-01T00:00:00Z', playerId: 'a', discipline: '3c' })];
  const periods = statsPeriods(records, resets, { playerId: 'a', discipline: '3c' });
  assert.equal(periods.length, 2);
  assert.equal(periods[0].games, 1); // 초기화 이전: r1
  assert.equal(periods[0].average, 1.5);
  assert.equal(periods[1].games, 1); // 지금 구간: r2
});

test('경기 후 선수 재지정 → 두 선수 통계 모두 다시 계산', () => {
  const fixed = reassignPlayer(r1, 'a', { id: 'c', name: '박선수' });
  const recs = [fixed, r2];
  assert.equal(playerStats(recs, [], { playerId: 'a', discipline: '3c' }).games, 1);
  assert.equal(playerStats(recs, [], { playerId: 'c', discipline: '3c' }).wins, 1);
  assert.throws(() => reassignPlayer(r1, 'a', { id: 'b', name: '이선수' }), /이미/);
  assert.equal(r1.players[0].playerId, 'a'); // 원본은 그대로
});

test('예전 기록의 파울 수와 경기당 파울도 그대로 집계', () => {
  // 예전 버전에서 저장된 경기: A 파울(-1, 차례 넘어감) → B 공타 → A 4점 연속(누적 3점, 목표 도달)
  const g = createGame({ mode: 'match', discipline: '3c', players: [A, B] });
  const r = toRecord({ ...g, actions: ['foul', 'turn', 'score', 'score', 'score', 'score'] }, { id: 'f1', date: '2026-06-01T10:00:00Z' });
  const st = playerStats([r], [], { playerId: 'a', discipline: '3c' });
  assert.equal(st.fouls, 1);
  assert.equal(st.foulsPerGame, 1);
  assert.equal(st.score, 3);
  assert.equal(st.innings, 2);
  assert.equal(st.wins, 1);
});

test('연습 통계는 경기 통계와 따로, 성공률 포함', () => {
  const p = (id, date, seq, practice) =>
    toRecord(
      play(createGame({ mode: 'practice', discipline: '3c', players: [{ id: 'a', name: '김선수' }], practice }), seq),
      { id, date },
    );
  const recs = [
    ...records,
    p('p1', '2026-07-01T10:00:00Z', 'ss', { targetInnings: 3, targetScore: 2 }),
    p('p2', '2026-07-02T10:00:00Z', 't t t', { targetInnings: 3, targetScore: 2 }),
  ];
  const st = playerStats(recs, [], { playerId: 'a', discipline: '3c', mode: 'practice' });
  assert.equal(st.games, 2);
  assert.equal(st.practiceSuccesses, 1);
  assert.equal(st.practiceJudged, 2);
  assert.equal(playerStats(recs, [], { playerId: 'a', discipline: '3c' }).games, 2); // 경기 통계는 그대로
});
