// 선수 목록, 백업·복원, 엑셀(CSV) 내보내기 — 화면·저장소와 분리된 순수 함수
import { average } from './engine.js';

export function newId(prefix = 'id') {
  const rand = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export const normName = (name) => String(name ?? '').trim().replace(/\s+/g, ' ');

/** 같은 이름(공백·대소문자 무시)의 숨기지 않은 선수 */
export function findByName(players, name) {
  const key = normName(name).toLowerCase();
  return players.find((p) => !p.hidden && normName(p.name).toLowerCase() === key) ?? null;
}

/**
 * 새 선수 만들기. 같은 이름이 있으면 오류(allowDuplicate로 동명이인 등록 가능).
 * targets: { '3c': 숫자, '4b': 숫자 }
 */
export function makePlayer(players, { name, targets = {}, allowDuplicate = false, id, now }) {
  const clean = normName(name);
  if (!clean) throw new Error('선수 이름을 입력해 주세요.');
  if (clean.length > 12) throw new Error('이름은 12자까지 입력할 수 있습니다.');
  if (!allowDuplicate && findByName(players, clean)) throw new Error(`이미 '${clean}' 선수가 있습니다.`);
  return {
    id: id ?? newId('p'),
    name: clean,
    targets: cleanTargets(targets),
    hidden: false,
    createdAt: now ?? new Date().toISOString(),
  };
}

export function cleanTargets(targets) {
  const out = {};
  for (const d of ['3c', '4b']) {
    const v = Number(targets?.[d]);
    out[d] = Number.isInteger(v) && v > 0 && v <= 999 ? v : d === '3c' ? 20 : 15;
  }
  return out;
}

export function playerHasRecords(records, playerId) {
  return records.some((r) => r.players.some((p) => p.playerId === playerId));
}

// ── 엑셀(CSV) ─────────────────────────
const DISC = { '3c': '3구', '4b': '4구' };
const RESULT = { win: '승', loss: '패', draw: '무' };

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 경기 기록 → CSV 글자 (엑셀에서 한글이 깨지지 않게 BOM 포함) */
export function recordsToCsv(records) {
  const head = ['날짜', '종목', '구분', '상태', '통계 포함', '선수', '게스트', '목표', '점수', '이닝', '에버리지', '하이런', '파울', '결과', '이닝별 점수'];
  const rows = [...records]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .flatMap((r) =>
      r.players.map((p) => [
        r.date.slice(0, 16).replace('T', ' '),
        DISC[r.discipline] ?? r.discipline,
        r.mode === 'practice' ? '연습' : '경기',
        r.status === 'abandoned' ? '미완료' : '완료',
        r.includeInStats === false ? '아니오' : '예',
        p.name,
        p.guest ? '예' : '',
        p.target ?? '',
        p.score,
        p.innings,
        average(p.score, p.innings).toFixed(3),
        p.highRun,
        p.fouls,
        RESULT[p.result] ?? '',
        p.inningScores.join(' '),
      ]),
    );
  return '﻿' + [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

// ── 백업·복원 ─────────────────────────
export const BACKUP_APP = 'my-billiards-scoreboard';

export function makeBackup({ players, records, resets }, now = new Date().toISOString()) {
  return { app: BACKUP_APP, version: 1, exportedAt: now, players, records, resets };
}

/** 백업 파일 글자를 읽어 검사합니다. 문제가 있으면 오류. */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('백업 파일을 읽을 수 없습니다.');
  }
  if (data?.app !== BACKUP_APP) throw new Error('이 앱의 백업 파일이 아닙니다.');
  for (const key of ['players', 'records', 'resets']) {
    if (!Array.isArray(data[key])) throw new Error(`백업 파일에 ${key} 목록이 없습니다.`);
  }
  for (const p of data.players) if (!p.id || !p.name) throw new Error('선수 정보가 잘못된 백업입니다.');
  for (const r of data.records) if (!r.id || !r.date || !Array.isArray(r.players)) throw new Error('경기 기록이 잘못된 백업입니다.');
  return { players: data.players, records: data.records, resets: data.resets };
}
