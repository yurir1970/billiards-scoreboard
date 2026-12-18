import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePlayer, findByName, cleanTargets, recordsToCsv, makeBackup, parseBackup, playerHasRecords } from '../src/data.js';
import { createGame, apply, toRecord, ACTIONS } from '../src/engine.js';

test('선수 등록: 이름 정리와 동명이인 확인', () => {
  const kim = makePlayer([], { name: '  김  민수 ', targets: { '3c': 25 }, id: 'p1', now: 'x' });
  assert.equal(kim.name, '김 민수');
  assert.deepEqual(kim.targets, { '3c': 25, '4b': 15 });
  assert.throws(() => makePlayer([kim], { name: '김 민수' }), /이미/);
  assert.doesNotThrow(() => makePlayer([kim], { name: '김 민수', allowDuplicate: true }));
  assert.throws(() => makePlayer([], { name: '   ' }), /이름/);
  // 숨긴 선수와 같은 이름은 새로 등록 가능
  assert.doesNotThrow(() => makePlayer([{ ...kim, hidden: true }], { name: '김 민수' }));
  assert.equal(findByName([kim], '김 민수')?.id, 'p1');
});

test('수지 값 정리', () => {
  assert.deepEqual(cleanTargets({ '3c': '30', '4b': -1 }), { '3c': 30, '4b': 15 });
});

function sampleRecord() {
  let g = createGame({ mode: 'match', discipline: '4b', players: [{ id: 'a', name: '김, "민수"', target: 2 }, { id: 'b', name: '이정훈', target: 2, guest: true }], options: { finish3c: false } });
  for (const a of [ACTIONS.SCORE, ACTIONS.TURN, ACTIONS.TURN, ACTIONS.SCORE]) g = apply(g, a);
  return toRecord(g, { id: 'r1', date: '2026-12-18T19:30:00.000Z' });
}

test('엑셀 CSV: 한글 BOM, 쉼표·따옴표 처리, 선수별 한 줄', () => {
  const csv = recordsToCsv([sampleRecord()]);
  assert.ok(csv.startsWith('﻿날짜,종목'));
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes('"김, ""민수"""'));
  assert.ok(lines[1].includes('4구,경기,완료,예'));
  assert.ok(lines[1].endsWith('승,1 1'));
  assert.ok(lines[2].includes(',예,'));
});

test('백업 만들기와 복원 검사', () => {
  const data = { players: [{ id: 'a', name: '김' }], records: [sampleRecord()], resets: [] };
  const text = JSON.stringify(makeBackup(data, 'now'));
  assert.deepEqual(parseBackup(text), data);
  assert.throws(() => parseBackup('{'), /읽을 수 없습니다/);
  assert.throws(() => parseBackup('{"app":"other"}'), /백업 파일이 아닙니다/);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'my-billiards-scoreboard', players: [], records: 1, resets: [] })), /records/);
});

test('기록이 있는 선수 확인', () => {
  assert.equal(playerHasRecords([sampleRecord()], 'a'), true);
  assert.equal(playerHasRecords([sampleRecord()], 'z'), false);
});
