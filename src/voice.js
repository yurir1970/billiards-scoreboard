// 음성 안내 규칙: 방금 한 동작의 결과(state.events)를 보고 무엇을 말할지 정합니다.
// 소리를 내는 일은 app/speaker.js가 합니다. 여기는 화면·소리와 무관한 순수 함수라 테스트할 수 있습니다.
//
// 돌려주는 항목
//   { file: 'run_3' }                                  미리 녹음한 SunHi 음성 파일
//   { tts: '홍길동 선수 차례입니다', fallback: 'turn_2' } 휴대폰 음성이 읽고, 안 되면 파일로 대신

export const DEFAULT_VOICE = {
  enabled: true,
  volume: 1, // 0 ~ 1.5 (1보다 크면 증폭)
  score: true, // 득점 "3점"
  left: true, // 남은 점수 "5점 남았습니다"
  turn: true, // 차례 "홍길동 선수 차례입니다"
  foul: true, // "파울, 1점 감점" (예전 기록 호환용, 지금은 파울 버튼 없음)
  status: true, // 마무리·마지막 이닝·경기 종료·연습 결과
  undo: true, // 되돌리기·-1점 때 "취소"
  shot: true, // 이닝 제한시간 "20초 남았습니다", "10초 남았습니다", "시간 초과"
  names: true, // 차례·승리 때 선수 이름을 휴대폰 음성으로 부르기
  ttsVoice: null, // 고른 휴대폰 음성 이름(null = 한국어 기본)
};

const MAX_NUMBER = 50; // 음성 파일이 있는 숫자 범위

/**
 * @param {object} state engine.computeState 결과(방금 동작이 반영된 상태)
 * @param {string} action 방금 한 동작(ACTIONS 값) 또는 'undo'
 * @param {object} settings DEFAULT_VOICE 형태
 */
export function announce(state, action, settings = DEFAULT_VOICE) {
  const v = { ...DEFAULT_VOICE, ...settings };
  if (!v.enabled) return [];
  if (action === 'undo') return v.undo ? [{ file: 'undo' }] : [];
  // 선공 바꾸기: 새 선공 선수 안내
  if (action === 'first') return v.turn && state.players[0] ? [nameOrNumber(v, `${state.players[0].name} 선수 선공입니다`, 'turn_1')] : [];

  const out = [];
  const say = (on, item) => { if (on && item) out.push(item); };
  const types = new Set(state.events.map((e) => e.type));
  const practice = state.mode === 'practice';

  for (const e of state.events) {
    if (e.type === 'score') say(v.score, e.run >= 1 && e.run <= MAX_NUMBER ? { file: `run_${e.run}` } : null);
    if (e.type === 'foul') say(v.foul, { file: 'foul' });
    if (e.type === 'minus') say(v.undo, { file: 'undo' });
    if (e.type === 'finishing') say(v.status, { file: 'finishing' });
    if (e.type === 'finish') say(v.status, { file: 'finish_ok' });
  }

  // 경기·연습이 끝났으면 결과만 말하고 차례 안내는 하지 않음
  if (state.over) {
    if (!v.status) return out;
    if (types.has('practiceSuccess')) out.push({ file: 'practice_success' });
    else if (types.has('practiceInningsOver')) out.push({ file: 'practice_innings_over' });
    else if (types.has('practiceEnd')) out.push({ file: 'practice_end' });
    else if (types.has('abandoned')) out.push({ file: 'abandoned' });
    else if (types.has('draw')) out.push({ file: 'draw' });
    else if (types.has('gameOver') && !practice) {
      const idx = state.players.findIndex((p) => state.winnerIds.includes(p.id));
      if (idx >= 0) out.push(nameOrNumber(v, `경기 종료, ${state.players[idx].name} 선수 승리`, `win_${idx + 1}`));
    }
    return out;
  }

  const turn = state.events.find((e) => e.type === 'turn');
  if (turn) {
    const next = state.players[turn.next];
    if (practice) say(v.turn, { file: 'next_inning' });
    else say(v.turn, nameOrNumber(v, `${next.name} 선수 차례입니다`, `turn_${turn.next + 1}`));
    if (types.has('lastInning')) say(v.status, { file: 'last_inning' });
    // 차례를 받은 사람의 남은 점수 (연습은 목표 점수까지)
    const left = next.remaining;
    say(v.left, left !== null && left >= 1 && left <= MAX_NUMBER ? { file: `left_${left}` } : null);
  }
  return out;
}

function nameOrNumber(v, text, fallback) {
  return v.names ? { tts: text, fallback } : { file: fallback };
}
