import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, undo, computeState, toRecord, allowedActions, ACTIONS } from '../src/engine.js';

// 동작 약어: s 득점 +1, d 득점 +2, m 이번 차례 -1, t 차례 넘기기, F 마무리 성공, e 중도 종료
const CODE = { s: ACTIONS.SCORE, d: ACTIONS.SCORE2, m: ACTIONS.MINUS, t: ACTIONS.TURN, F: ACTIONS.FINISH, e: ACTIONS.END };
const play = (game, seq) => [...seq.replace(/\s/g, '')].reduce((g, c) => apply(g, CODE[c]), game);

const A = { id: 'a', name: '김선수', target: 3 };
const B = { id: 'b', name: '이선수', target: 5 };
const C = { id: 'c', name: '박선수', target: 4 };
const D = { id: 'd', name: '최선수', target: 4 };

const match = (over = {}) =>
  createGame({ mode: 'match', discipline: '3c', players: [A, B], ...over });

test('선수 지정 규칙: 인원·중복·빈 자리', () => {
  assert.throws(() => createGame({ mode: 'match', discipline: '3c', players: [A] }), /2~4명/);
  assert.throws(() => createGame({ mode: 'match', discipline: '3c', players: [A, B, C, D, { id: 'e', name: '오', target: 3 }] }), /2~4명/);
  assert.throws(() => createGame({ mode: 'match', discipline: '3c', players: [A, A] }), /두 번/);
  assert.throws(() => createGame({ mode: 'match', discipline: '3c', players: [A, { id: '', name: 'x', target: 3 }] }), /지정되지 않은/);
  assert.throws(() => createGame({ mode: 'practice', discipline: '3c', players: [A, B] }), /선수 1명/);
  assert.throws(() => createGame({ mode: 'match', discipline: '3c', players: [A, { ...B, target: 0 }] }), /목표 점수/);
  assert.throws(() => createGame({ mode: 'match', discipline: '9x', players: [A, B] }), /종목/);
  assert.doesNotThrow(() => createGame({ mode: 'match', discipline: '4b', players: [A, B, C, D] }));
});

test('득점·차례·이닝·하이런·에버리지', () => {
  // A: 1이닝 2점, B: 1이닝 1점, A: 2이닝 0점, B: 2이닝 3점
  const g = play(match(), 'sst st t sss t');
  const s = computeState(g);
  const [a, b] = s.players;
  assert.equal(a.score, 2);
  assert.equal(b.score, 4);
  assert.deepEqual(a.inningScores, [2, 0, 0]); // 3이닝째 차례가 시작됨
  assert.deepEqual(b.inningScores, [1, 3]);
  assert.equal(a.innings, 3);
  assert.equal(b.innings, 2);
  assert.equal(b.highRun, 3);
  assert.equal(b.average, 2);
  assert.equal(s.inning, 3);
  assert.equal(s.current, 0);
  assert.equal(a.remaining, 1);
});

test('3구: 목표 점수에 닿으면 바로 승리(후구 없음)', () => {
  const g = play(match(), 'sss');
  const s = computeState(g);
  assert.equal(s.over, true);
  assert.equal(s.endReason, 'target');
  assert.deepEqual(s.winnerIds, ['a']);
  assert.throws(() => apply(g, ACTIONS.SCORE), /할 수 없습니다/);
});

test('+2점: 점수·이번 차례·하이런에 2점씩', () => {
  const g = play(match({ players: [{ ...A, target: 10 }, B] }), 'ds');
  const p = computeState(g).players[0];
  assert.equal(p.score, 3);
  assert.equal(p.run, 3);
  assert.equal(p.highRun, 3);
  assert.deepEqual(computeState(g).events, [{ type: 'score', run: 3, points: 1 }]);
});

test('-1점: 이번 차례에 얻은 점수만 바로잡고, 하이런도 다시 계산', () => {
  const g0 = match({ players: [{ ...A, target: 10 }, B] });
  assert.ok(!allowedActions(computeState(g0)).includes(ACTIONS.MINUS)); // 이번 차례 0점이면 못 뺌
  const g = play(g0, 'sssm');
  const p = computeState(g).players[0];
  assert.equal(p.score, 2);
  assert.equal(p.run, 2);
  assert.equal(p.highRun, 2);
  assert.deepEqual(p.inningScores, [2]);
  // 차례를 넘기면 다음 사람은 0점부터라 -1 불가
  assert.ok(!allowedActions(computeState(apply(g, ACTIONS.TURN))).includes(ACTIONS.MINUS));
});

test('파울 버튼 없음(PBA 룰), 예전에 저장된 파울 기록은 그대로 계산', () => {
  assert.throws(() => apply(match(), ACTIONS.FOUL), /할 수 없습니다/);
  const old = { ...match(), actions: [ACTIONS.SCORE, ACTIONS.SCORE, ACTIONS.FOUL] };
  const s = computeState(old);
  assert.equal(s.players[0].score, 1);
  assert.equal(s.players[0].fouls, 1);
  assert.equal(s.current, 1);
});

test('되돌리기: 동작 하나씩 취소, 경기 종료도 취소 가능', () => {
  let g = play(match(), 'sss');
  assert.equal(computeState(g).over, true);
  g = undo(g);
  const s = computeState(g);
  assert.equal(s.over, false);
  assert.equal(s.players[0].score, 2);
  assert.equal(undo(match()).actions.length, 0);
  // 차례 넘기기도 한 번에 취소
  const t = computeState(undo(play(match(), 's t')));
  assert.equal(t.players[0].score, 1);
  assert.equal(t.current, 0);
});

test('4구 마무리 3쿠션: 목표 도달 후 마무리 성공해야 승리', () => {
  const g0 = createGame({ mode: 'match', discipline: '4b', players: [A, B] });
  let g = play(g0, 'sss');
  let s = computeState(g);
  assert.equal(s.over, false);
  assert.equal(s.players[0].finishing, true);
  assert.deepEqual(allowedActions(s), [ACTIONS.FINISH, ACTIONS.MINUS, ACTIONS.TURN, ACTIONS.END]);
  assert.throws(() => apply(g, ACTIONS.SCORE), /할 수 없습니다/);
  // 마무리 실패 → 상대 차례 → 다시 내 차례에 성공
  g = play(g, 't t F');
  s = computeState(g);
  assert.equal(s.over, true);
  assert.equal(s.endReason, 'finish');
  assert.deepEqual(s.winnerIds, ['a']);
});

test('4구 마무리 중 -1로 바로잡으면 목표 아래로 내려가 마무리 상태 해제', () => {
  const g = play(createGame({ mode: 'match', discipline: '4b', players: [A, B] }), 'sss m');
  const a = computeState(g).players[0];
  assert.equal(a.score, 2);
  assert.equal(a.finishing, false);
});

test('4구 마무리 끄기: 목표 도달 즉시 승리', () => {
  const g = play(createGame({ mode: 'match', discipline: '4b', players: [A, B], options: { finish3c: false } }), 'sss');
  assert.equal(computeState(g).endReason, 'target');
});

test('3~4명 차례 순서', () => {
  const g = play(createGame({ mode: 'match', discipline: '3c', players: [{ ...A, target: 9 }, B, C, D] }), 't t t t s');
  const s = computeState(g);
  assert.equal(s.inning, 2);
  assert.equal(s.current, 0);
  assert.equal(s.players[0].score, 1);
  assert.deepEqual(s.players.map((p) => p.innings), [2, 1, 1, 1]);
});

test('이닝 제한: 달성률 높은 쪽 승리', () => {
  // A 목표 3, B 목표 5. 2이닝 제한. A 1점(33%), B 2점(40%) → B 승
  const g = play(match({ options: { inningLimit: 2 } }), 's t ss t t t');
  const s = computeState(g);
  assert.equal(s.over, true);
  assert.equal(s.endReason, 'inningLimit');
  assert.deepEqual(s.winnerIds, ['b']);
  assert.equal(s.players[0].innings, 2);
  assert.equal(s.players[1].innings, 2);
});

test('이닝 제한: 무승부 방식', () => {
  const g = play(match({ options: { inningLimit: 1, inningLimitResult: 'draw' } }), 'ss t s t');
  const s = computeState(g);
  assert.equal(s.draw, true);
  assert.deepEqual(s.winnerIds, []);
});

test('이닝 제한: 마지막 이닝 안내 이벤트', () => {
  const g = play(match({ options: { inningLimit: 2 } }), 't t');
  assert.ok(computeState(g).events.some((e) => e.type === 'lastInning'));
});

test('중도 종료는 미완료로 저장', () => {
  const g = play(match(), 's t e');
  const s = computeState(g);
  assert.equal(s.status, 'abandoned');
  const r = toRecord(g, { id: 'r1', date: '2026-12-18T10:00:00Z', includeInStats: true });
  assert.equal(r.status, 'abandoned');
  assert.equal(r.players[0].result, null);
});

test('끝나지 않은 경기는 기록 저장 불가', () => {
  assert.throws(() => toRecord(match(), { id: 'x', date: '2026-12-18' }), /끝나지 않은/);
});

test('경기 기록: 승패와 이닝별 점수', () => {
  const g = play(match(), 's t sss t ss');
  const r = toRecord(g, { id: 'r2', date: '2026-12-18T10:00:00Z' });
  assert.equal(r.players[0].result, 'win');
  assert.equal(r.players[1].result, 'loss');
  assert.deepEqual(r.players[0].inningScores, [1, 2]);
});

test('1인 연습: 목표 이닝 안에 목표 점수 → 성공', () => {
  const g0 = createGame({ mode: 'practice', discipline: '3c', players: [{ id: 'a', name: '김선수' }], practice: { targetInnings: 5, targetScore: 4 } });
  const g = play(g0, 'ss t t ss');
  const s = computeState(g);
  assert.equal(s.over, true);
  assert.equal(s.practiceSuccess, true);
  assert.equal(s.players[0].innings, 3);
  assert.deepEqual(s.players[0].inningScores, [2, 0, 2]);
});

test('1인 연습: 목표 이닝이 끝나면 실패', () => {
  const g0 = createGame({ mode: 'practice', discipline: '4b', players: [{ id: 'a', name: '김선수' }], practice: { targetInnings: 2, targetScore: 10 } });
  const g = play(g0, 's t s t');
  const s = computeState(g);
  assert.equal(s.over, true);
  assert.equal(s.practiceSuccess, false);
  assert.equal(s.players[0].innings, 2);
  assert.equal(s.endReason, 'practiceInnings');
});

test('1인 연습: 목표 없이 자유 연습 후 종료', () => {
  const g0 = createGame({ mode: 'practice', discipline: '3c', players: [{ id: 'a', name: '김선수' }] });
  const g = play(g0, 'sss t s t e');
  const s = computeState(g);
  assert.equal(s.players[0].score, 4);
  assert.equal(s.players[0].highRun, 3);
  assert.equal(s.status, 'complete');
  assert.equal(s.endReason, 'practiceEnd');
  // '이닝 끝' 뒤 바로 끝낸 빈 이닝은 세지 않음: 2이닝, 에버 2.0
  assert.equal(s.players[0].innings, 2);
  assert.equal(s.players[0].average, 2);
});

test('목표가 있는 연습을 중간에 끝내면 미완료', () => {
  const g0 = createGame({ mode: 'practice', discipline: '3c', players: [{ id: 'a', name: '김선수' }], practice: { targetInnings: 10, targetScore: null } });
  const s = computeState(play(g0, 's t s e'));
  assert.equal(s.status, 'abandoned');
  assert.equal(s.players[0].innings, 2);
});

test('중도 종료 때 막 시작한 빈 차례는 이닝에서 뺌', () => {
  const s = computeState(play(match(), 's t e'));
  assert.equal(s.players[0].innings, 1);
  assert.equal(s.players[1].innings, 0);
  assert.equal(s.players[1].average, 0);
});

test('원본 경기 객체는 바뀌지 않음', () => {
  const g = match();
  apply(g, ACTIONS.SCORE);
  assert.equal(g.actions.length, 0);
});

test('선공 바꾸기: 첫 동작 전에만, 차례 순서를 한 칸씩 돌리고 선수 칸도 함께 옮겨 왼쪽이 늘 선공', async () => {
  const { rotateFirst, canRotateFirst, seatOrder } = await import('../src/engine.js');
  const g0 = createGame({ mode: 'match', discipline: '3c', players: [
    { id: 'a', name: '가', target: 10 }, { id: 'b', name: '나', target: 10 }, { id: 'c', name: '다', target: 10 }] });
  assert.equal(canRotateFirst(g0), true);
  const g1 = rotateFirst(g0);
  assert.deepEqual(g1.players.map((p) => p.id), ['b', 'c', 'a']);
  assert.equal(g1.seats, undefined);
  assert.equal(computeState(g1).current, 0); // 새 선공(나)부터
  assert.deepEqual(seatOrder(g1), [0, 1, 2]); // 화면 칸도 나, 다, 가 순서 = 왼쪽 칸이 선공
  // 예전 버전이 남긴 seats는 선공을 다시 바꾸면 지워지고, 남아 있는 동안은 그 자리대로 보여 줌
  const old = { ...g1, seats: ['a', 'b', 'c'] };
  assert.deepEqual(seatOrder(old), [2, 0, 1]);
  assert.equal(rotateFirst(old).seats, undefined);
  const g3 = rotateFirst(rotateFirst(g1));
  assert.deepEqual(g3.players.map((p) => p.id), ['a', 'b', 'c']); // 한 바퀴 돌면 처음대로
  assert.deepEqual(seatOrder(g0), [0, 1, 2]);
  const g2 = apply(g1, ACTIONS.TURN);
  assert.equal(canRotateFirst(g2), false);
  assert.throws(() => rotateFirst(g2));
  assert.equal(canRotateFirst(undo(g2)), true); // 되돌리면 다시 바꿀 수 있음
  const pr = createGame({ mode: 'practice', discipline: '3c', players: [{ id: 'a', name: '가' }] });
  assert.equal(canRotateFirst(pr), false);
  // 기록은 차례 순서(새 선공부터)로 남음
  let g = g1; for (let i = 0; i < 10; i++) g = apply(g, ACTIONS.SCORE);
  const rec = toRecord(g, { id: 'r', date: '2026-12-21' });
  assert.equal(rec.players[0].playerId, 'b');
  assert.equal(rec.players[0].result, 'win');
});
