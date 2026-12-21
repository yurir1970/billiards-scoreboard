import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, ACTIONS } from '../src/engine.js';
import { freshShot, shotLeftSeconds, toggleShotPause, resetsShot, tickShot } from '../src/shotclock.js';

const A = { id: 'a', name: '김선수', target: 3 };
const B = { id: 'b', name: '이선수', target: 5 };
const cfg = { seconds: 40, reset: 'turn', onExpire: 'alert' };

test('이닝 제한시간 설정: 기본은 없음, 5~600초만 허용, 연습에도 쓸 수 있음', () => {
  assert.equal(createGame({ mode: 'match', discipline: '3c', players: [A, B] }).options.shotClock, null);
  const g = createGame({ mode: 'match', discipline: '3c', players: [A, B], options: { shotClock: { seconds: 45 } } });
  assert.deepEqual(g.options.shotClock, { seconds: 45, reset: 'score', onExpire: 'alert' });
  assert.throws(() => createGame({ mode: 'match', discipline: '3c', players: [A, B], options: { shotClock: { seconds: 3 } } }), /5~600초/);
  assert.throws(() => createGame({ mode: 'match', discipline: '3c', players: [A, B], options: { shotClock: { seconds: 40.5 } } }), /5~600초/);
  assert.throws(() => createGame({ mode: 'match', discipline: '3c', players: [A, B], options: { shotClock: { seconds: 40, onExpire: 'x' } } }), /올바르지/);
  const p = createGame({ mode: 'practice', discipline: '3c', players: [{ id: 'a', name: '김' }], options: { shotClock: { seconds: 30, onExpire: 'auto' } } });
  assert.equal(p.options.shotClock.onExpire, 'auto');
});

test('남은 시간: 줄어들고, 일시정지하면 멈췄다가 이어서 줄어듦', () => {
  let s = freshShot(0);
  assert.equal(shotLeftSeconds(s, cfg, 0), 40);
  assert.equal(shotLeftSeconds(s, cfg, 15_200), 25);
  s = toggleShotPause(s, cfg, 15_000); // 25초 남기고 멈춤
  assert.equal(shotLeftSeconds(s, cfg, 99_000), 25);
  s = toggleShotPause(s, cfg, 100_000); // 다시 시작
  assert.equal(shotLeftSeconds(s, cfg, 105_000), 20);
  assert.equal(shotLeftSeconds(s, cfg, 200_000), 0); // 0 아래로는 0
});

test('남은 시간 "20초", "10초" 안내와 "시간 초과"는 한 번씩만', () => {
  let r = tickShot(freshShot(0), cfg, 19_000); assert.equal(r.event, null);
  r = tickShot(r.shot, cfg, 20_200); assert.deepEqual([r.event, r.seconds], ['warn', 20]);
  r = tickShot(r.shot, cfg, 25_000); assert.equal(r.event, null);
  r = tickShot(r.shot, cfg, 30_500); assert.deepEqual([r.event, r.seconds], ['warn', 10]);
  r = tickShot(r.shot, cfg, 31_500); assert.equal(r.event, null);
  r = tickShot(r.shot, cfg, 40_000); assert.equal(r.event, 'expire');
  r = tickShot(r.shot, cfg, 45_000); assert.equal(r.event, null);
  // 15초 설정은 20초 안내 없이 10초만, 8초 설정은 안내 없이 초과만
  r = tickShot(freshShot(0), { ...cfg, seconds: 15 }, 5_500); assert.deepEqual([r.event, r.seconds], ['warn', 10]);
  r = tickShot(freshShot(0), { ...cfg, seconds: 8 }, 1_000); assert.equal(r.event, null);
  r = tickShot(r.shot, { ...cfg, seconds: 8 }, 8_000); assert.equal(r.event, 'expire');
  // 멈춘 동안에는 줄지 않음
  const s = toggleShotPause(freshShot(0), cfg, 5_000);
  assert.equal(tickShot(s, cfg, 500_000).event, null);
});

test('시간을 처음부터 다시 재는 때: 차례 넘김·되돌리기, "득점할 때마다"면 득점도', () => {
  assert.equal(resetsShot(ACTIONS.TURN, cfg), true);
  assert.equal(resetsShot('undo', cfg), true);
  // 득점(+1·+2·4구 마무리)은 예전 설정(reset: 'turn')이어도 시간을 다시 잼
  assert.equal(resetsShot(ACTIONS.SCORE, cfg), true);
  assert.equal(resetsShot(ACTIONS.SCORE2, cfg), true);
  assert.equal(resetsShot(ACTIONS.FINISH, cfg), true);
  assert.equal(resetsShot(ACTIONS.MINUS, cfg), false);
  assert.equal(resetsShot(ACTIONS.TURN, null), false);
});
