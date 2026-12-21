// 이닝 제한시간(샷 클락) 계산. 화면·소리와 무관한 순수 함수라 테스트할 수 있습니다.
// 시계 상태는 경기 동작 목록과 따로 { startAt, pausedLeft, warned, expired }로 보관합니다.
//   startAt     시간을 재기 시작한 시각(ms)
//   pausedLeft  일시정지 중이면 남은 ms, 아니면 null
//   warned      마지막으로 한 남은 시간 안내(초). 20이면 "20초 남았습니다"까지 함, 없으면 null
//   expired     "시간 초과" 처리를 이미 했는지

import { ACTIONS } from './engine.js';

export const WARN_SECONDS = [20, 10]; // 남은 시간 안내: "20초 남았습니다", "10초 남았습니다"

/** 처음부터 다시 재기 */
export function freshShot(now) {
  return { startAt: now, pausedLeft: null, warned: null, expired: false };
}

/** 남은 시간(ms). 0보다 작아질 수 있음(초과한 만큼 음수) */
export function shotLeftMs(shot, cfg, now) {
  if (!shot || !cfg) return null;
  if (shot.pausedLeft !== null && shot.pausedLeft !== undefined) return shot.pausedLeft;
  return cfg.seconds * 1000 - (now - shot.startAt);
}

/** 화면에 보일 남은 초(0 아래로는 0). 올림이라 40초 설정이면 처음에 40이 보임 */
export function shotLeftSeconds(shot, cfg, now) {
  const ms = shotLeftMs(shot, cfg, now);
  return ms === null ? null : Math.max(0, Math.ceil(ms / 1000));
}

/** 일시정지 ↔ 다시 시작 */
export function toggleShotPause(shot, cfg, now) {
  if (shot.pausedLeft !== null && shot.pausedLeft !== undefined) {
    return { ...shot, pausedLeft: null, startAt: now - (cfg.seconds * 1000 - shot.pausedLeft) };
  }
  return { ...shot, pausedLeft: shotLeftMs(shot, cfg, now) };
}

/** 이 동작 뒤에 시간을 처음부터 다시 재야 하는지.
 *  PBA처럼 한 번 칠 때마다 시간을 새로 줌: 득점(+1·+2·4구 마무리), 차례 넘김, 되돌리기.
 *  −1(잘못 누른 점수 바로잡기)은 시간을 그대로 둠.
 *  (예전 설정의 reset: 'turn' 값은 무시합니다. 2026-12-21부터 득점하면 언제나 다시 잼) */
export function resetsShot(action, cfg) {
  if (!cfg) return false;
  return [ACTIONS.TURN, ACTIONS.SCORE, ACTIONS.SCORE2, ACTIONS.FINISH, 'undo'].includes(action);
}

/**
 * 1초마다 불러서 할 일을 정합니다.
 * @returns {{ shot, event: null | 'warn' | 'expire', seconds? }}  event가 있으면 안내(와 자동 차례 넘김)를 함
 *   warn이면 seconds에 남은 초(20 또는 10). 설정 시간보다 짧은 안내만 함(예: 15초 설정이면 10초만)
 */
export function tickShot(shot, cfg, now) {
  const ms = shotLeftMs(shot, cfg, now);
  if (ms === null) return { shot, event: null };
  if (ms <= 0 && !shot.expired) return { shot: { ...shot, expired: true }, event: 'expire' };
  if (ms <= 0) return { shot, event: null };
  // 아직 안 한 안내 가운데 지금 시간에 맞는 가장 작은 것 하나만(앞의 것을 놓쳤으면 건너뜀)
  const due = WARN_SECONDS.filter((w) => w < cfg.seconds && ms <= w * 1000 && (shot.warned === null || shot.warned === undefined || w < shot.warned));
  if (!due.length) return { shot, event: null };
  const w = Math.min(...due);
  return { shot: { ...shot, warned: w }, event: 'warn', seconds: w };
}
