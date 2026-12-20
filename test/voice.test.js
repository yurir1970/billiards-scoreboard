import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, apply, computeState, ACTIONS } from '../src/engine.js';
import { announce, DEFAULT_VOICE } from '../src/voice.js';

const CODE = { s: ACTIONS.SCORE, d: ACTIONS.SCORE2, m: ACTIONS.MINUS, t: ACTIONS.TURN, F: ACTIONS.FINISH, e: ACTIONS.END };
const clips = JSON.parse(readFileSync(new URL('../audio/clips.json', import.meta.url), 'utf-8'));

/** 동작을 차례로 하고, 마지막 동작의 안내를 돌려줌 */
function lastSay(game, seq, settings) {
  const codes = [...seq.replace(/\s/g, '')];
  const g = codes.reduce((acc, c) => apply(acc, CODE[c]), game);
  return announce(computeState(g), CODE[codes.at(-1)], settings);
}
const match = (opts = {}, targets = [5, 30]) =>
  createGame({ mode: 'match', discipline: '3c', players: [{ id: 'a', name: '김민수', target: targets[0] }, { id: 'b', name: '이정훈', target: targets[1] }], options: opts });

test('득점: 이번 차례 연속 점수를 부름', () => {
  assert.deepEqual(lastSay(match(), 'sss'), [{ file: 'run_3' }]);
});

test('차례 넘김: 다음 선수 이름(휴대폰 음성, 실패 시 번호) + 남은 점수', () => {
  assert.deepEqual(lastSay(match(), 'ss t'), [
    { tts: '이정훈 선수 차례입니다', fallback: 'turn_2' },
    { file: 'left_30' },
  ]);
  // 이름 안내를 끄면 번호 파일
  assert.deepEqual(lastSay(match(), 'ss t', { names: false })[0], { file: 'turn_2' });
});

test('+2점은 늘어난 연속 점수를, -1점은 "취소"를 부름', () => {
  assert.deepEqual(lastSay(match(), 's d'), [{ file: 'run_3' }]);
  assert.deepEqual(lastSay(match(), 'ss m'), [{ file: 'undo' }]);
  assert.deepEqual(lastSay(match(), 'ss m', { undo: false }), []);
});

test('경기 종료: 승자 이름, 무승부', () => {
  assert.deepEqual(lastSay(match(), 'sssss'), [{ file: 'run_5' }, { tts: '경기 종료, 김민수 선수 승리', fallback: 'win_1' }]);
  const g = match({ inningLimit: 1, inningLimitResult: 'draw' });
  assert.deepEqual(lastSay(g, 't t').at(-1), { file: 'draw' });
});

test('4구 마무리: 마무리 안내와 성공', () => {
  const g = createGame({ mode: 'match', discipline: '4b', players: [{ id: 'a', name: '김', target: 2 }, { id: 'b', name: '이', target: 2 }] });
  assert.deepEqual(lastSay(g, 'ss'), [{ file: 'run_2' }, { file: 'finishing' }]);
  assert.deepEqual(lastSay(g, 'ssF').map((x) => x.file ?? x.fallback), ['finish_ok', 'win_1']);
});

test('마지막 이닝 안내', () => {
  const say = lastSay(match({ inningLimit: 2 }), 't t');
  assert.ok(say.some((x) => x.file === 'last_inning'));
});

test('연습: 다음 이닝, 남은 점수, 목표 달성', () => {
  const g = createGame({ mode: 'practice', discipline: '3c', players: [{ id: 'a', name: '김' }], practice: { targetInnings: 5, targetScore: 3 } });
  assert.deepEqual(lastSay(g, 's t'), [{ file: 'next_inning' }, { file: 'left_2' }]);
  assert.deepEqual(lastSay(g, 'sss'), [{ file: 'run_3' }, { file: 'practice_success' }]);
});

test('끄기: 전체, 종류별, 되돌리기', () => {
  assert.deepEqual(lastSay(match(), 'sss', { enabled: false }), []);
  assert.deepEqual(lastSay(match(), 'ss t', { left: false, names: false }), [{ file: 'turn_2' }]);
  assert.deepEqual(announce(computeState(match()), 'undo', DEFAULT_VOICE), [{ file: 'undo' }]);
  assert.deepEqual(announce(computeState(match()), 'undo', { undo: false }), []);
});

test('50점이 넘는 숫자는 부르지 않음', () => {
  const g = match({}, [60, 99]);
  const seq = 's'.repeat(51);
  assert.deepEqual(lastSay(g, seq), []);
});

test('안내에 쓰는 모든 음성 파일이 실제로 만들어져 있음', () => {
  const keys = new Set(Object.keys(clips));
  const needed = ['undo', 'foul', 'finishing', 'finish_ok', 'last_inning', 'draw', 'abandoned', 'practice_success', 'practice_innings_over', 'practice_end', 'next_inning'];
  for (let n = 1; n <= 50; n++) needed.push(`run_${n}`, `left_${n}`);
  for (let k = 1; k <= 4; k++) needed.push(`turn_${k}`, `win_${k}`);
  for (const k of needed) assert.ok(keys.has(k), `${k} 파일 없음`);
});

test('선공 바꾸기 안내: 새 선공 이름(이름 끄면 1번 선수 파일)', async () => {
  const { rotateFirst } = await import('../src/engine.js');
  const { announce: say, DEFAULT_VOICE: D } = await import('../src/voice.js');
  const g = rotateFirst(createGame({ mode: 'match', discipline: '3c', players: [{ id: 'a', name: '가', target: 10 }, { id: 'b', name: '나', target: 10 }] }));
  const s = computeState(g);
  assert.deepEqual(say(s, 'first', { ...D, names: true }), [{ tts: '나 선수 선공입니다', fallback: 'turn_1' }]);
  assert.deepEqual(say(s, 'first', { ...D, names: false }), [{ file: 'turn_1' }]);
  assert.deepEqual(say(s, 'first', { ...D, turn: false }), []);
});
