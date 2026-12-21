// 화면 그리기 (HTML 글자를 만들어 돌려줌). 동작 처리는 main.js에 있습니다.
import { computeState, allowedActions, ACTIONS, average, canRotateFirst, seatOrder } from '../engine.js';
import { playerStats, statsPeriods } from '../stats.js';
import { koreanVoices } from './speaker.js';
import { shotLeftMs, shotLeftSeconds } from '../shotclock.js';
import { MODES, PRESETS, normalizeTheme, samePreset } from '../theme.js';

// 얇은 선 아이콘 (currentColor로 칠함)
const svg = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  turn: svg('<path d="M5 12h13M13 6l6 6-6 6"/>'),
  swap: svg('<path d="M7 4L3 8l4 4"/><path d="M3 8h14"/><path d="M17 20l4-4-4-4"/><path d="M21 16H7"/>'),
  undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>'),
  play: svg('<path d="M7 5l11 7-11 7z"/>'),
  target: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'),
  list: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
  chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14a6 6 0 013.5 6"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
  timer: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
  pause: svg('<path d="M9 5v14M15 5v14"/>'),
};

export const DISC_NAME = { '3c': '3구', '4b': '4구' };
const RESULT_NAME = { win: '승', loss: '패', draw: '무' };

export function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
const avg3 = (n) => (Number.isFinite(n) ? n.toFixed(3) : '0.000');
/** 경기 시간: 시작부터 끝날 때까지 흐른 초. 예전 버전에서 시작한 경기는 시작 시각이 없어 null */
export function gameSeconds(cur) {
  if (!cur?.startedAt) return null;
  return Math.max(0, Math.floor(((cur.endedAt ?? Date.now()) - cur.startedAt) / 1000));
}
/** 초 → "12:05" 또는 "1:02:05" */
export function fmtClock(secs) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const sec = String(secs % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function fmtDate(iso, withTime = true) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  return withTime ? `${day} ${p(d.getHours())}:${p(d.getMinutes())}` : day;
}
const visiblePlayers = (st) => st.players.filter((p) => !p.hidden).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
const head = (title, back = 'home') => `
  <header class="page-head">
    <button class="back" data-do="go" data-to="${back}" aria-label="뒤로">${ICON.back}</button>
    <h1>${title}</h1>
  </header>`;
const seg = (name, value, options) =>
  `<div class="seg">${options.map(([v, label]) => `<button data-do="set" data-k="${name}" data-v="${v}" class="${String(v) === String(value) ? 'on' : ''}">${label}</button>`).join('')}</div>`;

function cumAverage(st, playerId, discipline) {
  return playerStats(st.records, st.resets, { playerId, discipline }).average;
}

// ── 홈 ───────────────────────────────
export function homeView(st) {
  let resume = '';
  if (st.current) {
    const s = computeState(st.current.game);
    const names = s.players.map((p) => esc(p.name)).join(' · ');
    resume = `
      <div class="card resume">
        <h2>진행 중인 ${s.mode === 'practice' ? '연습' : '경기'}가 있습니다</h2>
        <div class="muted">${DISC_NAME[s.discipline]} · ${names} · ${s.mode === 'practice' ? s.players[0].innings : s.inning}이닝</div>
        <div class="btn-row">
          <button class="btn primary" data-do="resume">이어서 하기</button>
          <button class="btn danger" data-do="discard-current">초기화</button>
        </div>
      </div>`;
  }
  return `
    <section class="page">
      <div class="hero"><div><h1>My 당구 <span>Setting</span></h1><p>3구·4구 · 2~4명 경기 · 1인 연습</p></div>${st.mascot?.on ? '<div class="mascot-stage" id="mascot-stage" aria-hidden="true"></div>' : ''}</div>
      ${resume}
      <div class="big-actions">
        <button class="big-btn accent" data-do="go" data-to="setup"><i>${ICON.play}</i>경기 시작<span>2~4명</span></button>
        <button class="big-btn" data-do="go" data-to="practiceSetup"><i>${ICON.target}</i>1인 연습<span>목표 이닝·목표 점수</span></button>
      </div>
      <div class="link-row">
        <button data-do="go" data-to="history">${ICON.list}기록</button>
        <button data-do="go" data-to="stats">${ICON.chart}통계</button>
        <button data-do="go" data-to="players">${ICON.users}선수</button>
        <button data-do="go" data-to="settings">${ICON.gear}설정</button>
      </div>
      <div class="card">
        <h2>데이터 보관</h2>
        <div class="muted small">기록은 이 기기 안에만 저장됩니다. 휴대폰을 바꾸거나 브라우저 데이터를 지우기 전에 백업 파일을 저장해 두세요.</div>
        <div class="btn-row">
          <button class="btn" data-do="backup">백업 파일 저장</button>
          <button class="btn" data-do="restore">백업 복원</button>
          <button class="btn" data-do="csv">엑셀(CSV) 내보내기</button>
        </div>
      </div>
    </section>`;
}

// ── 경기 설정 ─────────────────────────
export function setupView(st) {
  const su = st.setup;
  const used = su.slots.map((s) => s.playerId).filter(Boolean);
  const list = visiblePlayers(st);
  const problems = setupProblems(st);

  const slotHtml = su.slots
    .map((slot, i) => {
      const opts = list
        .map((p) => `<option value="${p.id}" ${slot.playerId === p.id ? 'selected' : ''} ${used.includes(p.id) && slot.playerId !== p.id ? 'disabled' : ''}>${esc(p.name)} (누적 에버리지 ${avg3(cumAverage(st, p.id, su.discipline))})</option>`)
        .join('');
      const value = slot.kind === 'new' ? '__new' : slot.kind === 'guest' ? '__guest' : slot.playerId ?? '';
      let sub = '';
      if (slot.kind === 'new') {
        sub = `<div class="sub">
            <input type="text" placeholder="새 선수 이름" maxlength="12" data-ch="slot-newname" data-i="${i}" value="${esc(slot.newName ?? '')}">
            <button class="btn primary" data-do="slot-register" data-i="${i}">등록</button>
          </div>`;
      } else if (slot.kind === 'guest') {
        sub = `<div class="sub"><input type="text" placeholder="게스트 이름" maxlength="12" data-ch="slot-guestname" data-i="${i}" value="${esc(slot.guestName ?? '')}"><span class="muted small">통계에 들어가지 않습니다</span></div>`;
      }
      return `
        <div class="slot">
          <span class="no">${i + 1}</span>
          <select data-ch="slot-player" data-i="${i}" aria-label="${i + 1}번 선수">
            <option value="" ${value === '' ? 'selected' : ''}>선수 선택…</option>
            ${opts}
            <option value="__new" ${value === '__new' ? 'selected' : ''}>+ 새 선수 등록</option>
            <option value="__guest" ${value === '__guest' ? 'selected' : ''}>게스트 (한 번만)</option>
          </select>
          <input type="number" inputmode="numeric" min="1" max="999" data-ch="slot-target" data-i="${i}" value="${slot.target ?? ''}" aria-label="${i + 1}번 목표 점수" placeholder="목표">
          <button class="order" data-do="slot-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="순서 위로">↑</button>
          ${sub}
        </div>`;
    })
    .join('');

  return `
    <section class="page">
      ${head('경기 설정')}
      ${problems.length ? `<div class="warn">${problems.map(esc).join('<br>')}</div>` : ''}
      <button class="btn primary wide start-top" data-do="start-match" ${problems.length ? 'disabled' : ''}>경기 시작</button>
      <div class="card">
        <div class="field"><span>종목</span>${seg('discipline', su.discipline, [['3c', '3구 (3쿠션)'], ['4b', '4구']])}</div>
        <div class="field"><span>인원</span>${seg('count', su.slots.length, [[2, '2명'], [3, '3명'], [4, '4명']])}</div>
      </div>
      <div class="card">
        <h2>선수와 차례 순서</h2>
        <div class="muted small">목표 점수는 선수의 ${DISC_NAME[su.discipline]} 수지로 채워집니다. 이번 경기만 바꿀 수도 있습니다.${su.discipline === '4b' ? ' 4구는 득점 개수로 셉니다(수지 150 → 15).' : ''}</div>
        ${slotHtml}
      </div>
      <div class="card">
        <h2>규칙</h2>
        <div class="field"><span>이닝 제한</span>
          <div class="inline"><input type="number" inputmode="numeric" min="1" max="200" placeholder="없음" data-ch="inningLimit" value="${su.inningLimit ?? ''}"><span class="muted">이닝 (비우면 제한 없음)</span></div>
        </div>
        ${su.inningLimit ? `<div class="field"><span>이닝 제한에 닿으면</span>${seg('inningLimitResult', su.inningLimitResult, [['rate', '달성률 높은 쪽 승'], ['draw', '무승부']])}</div>` : ''}
        ${su.discipline === '4b' ? `<div class="field"><span>4구 마무리</span>${seg('finish3c', su.finish3c, [[true, '마무리 3쿠션 사용'], [false, '사용 안 함']])}</div>` : ''}
      </div>
      ${shotCard(su.shot)}
    </section>`;
}

/** 이닝 제한시간이 켜져 있으면 5~600초인지 */
export const shotSecondsOk = (shot) => !shot?.on || (Number.isInteger(shot.seconds) && shot.seconds >= 5 && shot.seconds <= 600);

function shotCard(shot) {
  if (!shot) return '';
  const chips = [30, 40, 50, 60];
  return `
      <div class="card shot-card ${shot.on ? 'on' : ''}">
        <div class="card-title"><h2>${ICON.timer}이닝 제한시간</h2>${seg('shot-on', shot.on, [[false, '끄기'], [true, '켜기']])}</div>
        ${shot.on ? `
        <div class="field"><span>한 차례에 칠 수 있는 시간</span>
          <div class="inline chips">
            ${chips.map((c) => `<button class="chip ${shot.seconds === c ? 'on' : ''}" data-do="set" data-k="shot-secs" data-v="${c}">${c}초</button>`).join('')}
            <label class="inline small">직접 <input type="number" inputmode="numeric" min="5" max="600" data-ch="shot-secs" value="${shot.seconds}" aria-label="이닝 제한시간(초)"> 초</label>
          </div>
        </div>
        <div class="field"><span>시간이 끝나면</span>${seg('shot-expire', shot.onExpire, [['alert', '알림만'], ['auto', '자동 차례 넘김']])}</div>
        <div class="muted small">득점하거나 차례가 넘어가면 시간을 처음부터 다시 잽니다. 20초·10초 남으면 음성으로 알리고, 0초에 "시간 초과"를 알립니다. 점수판의 원형 다이얼을 누르면 일시정지·다시 시작합니다.</div>`
        : '<div class="muted small">켜면 한 차례에 칠 수 있는 시간을 초 단위로 정하고, 점수판에 원형 다이얼로 남은 시간을 보여 줍니다.</div>'}
      </div>`;
}

/** 점수판의 이닝 제한시간 다이얼. 숫자·고리는 main.js가 0.25초마다 paintShotDial로 고침 */
function shotDial(size) {
  return `
    <button class="shot ${size}" data-do="shot-pause" aria-label="이닝 제한시간, 누르면 일시정지·다시 시작">
      <svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="44"/><circle class="bar" cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>
      <span class="t"><b>–</b><small>초</small></span>
    </button>`;
}
export function paintShotDial(el, shot, cfg, now, over) {
  const ms = shotLeftMs(shot, cfg, now);
  const secs = shotLeftSeconds(shot, cfg, now);
  const paused = shot?.pausedLeft !== null && shot?.pausedLeft !== undefined;
  const frac = Math.max(0, Math.min(1, ms / (cfg.seconds * 1000)));
  el.querySelector('.bar')?.setAttribute('stroke-dashoffset', String(100 * (1 - frac)));
  const b = el.querySelector('.t b');
  if (b && b.textContent !== String(secs)) b.textContent = secs;
  el.classList.toggle('warn', secs <= 10 && secs > 0);
  el.classList.toggle('out', secs === 0);
  el.classList.toggle('paused', paused);
  el.classList.toggle('off', over);
  const cap = el.parentElement?.querySelector('.shot-cap');
  if (cap) cap.innerHTML = over ? '' : paused ? `${ICON.play}눌러서 다시 시작` : secs === 0 ? '시간 초과' : `${ICON.pause}눌러서 일시정지`;
}

export function setupProblems(st) {
  const out = [];
  st.setup.slots.forEach((s, i) => {
    if (s.kind === 'guest') {
      if (!(s.guestName ?? '').trim()) out.push(`${i + 1}번: 게스트 이름을 입력해 주세요.`);
    } else if (!s.playerId || !st.players.some((p) => p.id === s.playerId)) out.push(`${i + 1}번: 선수를 지정해 주세요.`); // 지운 선수가 남아 있어도 막음
    if (!(Number.isInteger(s.target) && s.target > 0)) out.push(`${i + 1}번: 목표 점수를 입력해 주세요.`);
  });
  return out;
}

// ── 연습 설정 ─────────────────────────
export function practiceSetupView(st) {
  const ps = st.practiceSetup;
  const list = visiblePlayers(st);
  const ok = Boolean(ps.playerId);
  const hist = ps.playerId ? practiceStats(st, ps.playerId, ps.discipline) : null;
  const last = hist?.trend.at(-1);
  const lastRec = last ? st.records.find((r) => r.id === last.recordId) : null;
  const suggest = hist && hist.games && ps.targetInnings ? Math.max(1, Math.round(hist.average * ps.targetInnings)) : null;
  const innOpts = [[10, '10'], [20, '20'], [30, '30'], ['', '없음']];
  const isPreset = ps.targetInnings === null || [10, 20, 30].includes(ps.targetInnings);
  return `
    <section class="page">
      ${head('1인 연습 설정')}
      <button class="btn primary wide start-top" data-do="start-practice" ${ok ? '' : 'disabled'}>연습 시작</button>
      <div class="card">
        <div class="field"><span>선수 (필수)</span>
          <select data-ch="pr-player">
            <option value="">선수 선택…</option>
            ${list.map((p) => `<option value="${p.id}" ${ps.playerId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
          ${list.length ? '' : '<span class="muted small">먼저 선수 화면에서 선수를 등록해 주세요.</span>'}
        </div>
        <div class="field"><span>종목</span>${seg('pr-discipline', ps.discipline, [['3c', '3구'], ['4b', '4구']])}</div>
      </div>
      ${hist ? `
      <div class="card">
        <h2>지난 연습 (${DISC_NAME[ps.discipline]})</h2>
        ${hist.games ? `
        <div class="tiles">
          <div class="tile"><b>${avg3(hist.average)}</b><span>누적 연습 에버리지 · ${hist.games}회</span></div>
          <div class="tile"><b>${avg3(last.average)}</b><span>최근 ${fmtDate(last.date, false)}${lastRec?.practiceSuccess === true ? ' · 성공' : lastRec?.practiceSuccess === false ? ' · 실패' : ''}</span></div>
          <div class="tile"><b>${hist.practiceSuccesses}/${hist.practiceJudged}</b><span>목표 성공</span></div>
        </div>` : '<div class="muted">아직 이 종목 연습 기록이 없습니다.</div>'}
      </div>` : ''}
      <div class="card">
        <h2>목표</h2>
        <div class="field"><span>목표 이닝</span>
          <div class="inline">
            ${seg('pr-innings', isPreset ? ps.targetInnings ?? '' : 'custom', innOpts)}
            <input type="number" inputmode="numeric" min="1" placeholder="직접" data-ch="pr-innings" value="${isPreset ? '' : ps.targetInnings}" aria-label="목표 이닝 직접 입력">
          </div>
        </div>
        <div class="field"><span>목표 점수</span>
          <div class="inline">
            <input type="number" inputmode="numeric" min="1" placeholder="없음" data-ch="pr-score" value="${ps.targetScore ?? ''}"><span>점</span>
            ${suggest ? `<button class="btn" data-do="pr-suggest" data-v="${suggest}">내 에버리지로 정하기 (${suggest}점)</button>` : ''}
          </div>
        </div>
        <div class="muted small">${ps.targetInnings && ps.targetScore ? `${ps.targetInnings}이닝 안에 ${ps.targetScore}점을 치면 성공입니다 (필요 에버리지 ${avg3(ps.targetScore / ps.targetInnings)}).`
          : ps.targetInnings ? `${ps.targetInnings}이닝을 치고 끝냅니다.`
          : ps.targetScore ? `${ps.targetScore}점을 칠 때까지 연습합니다.`
          : '목표 없이 자유롭게 연습하고, 메뉴의 \'연습 끝내기\'로 마칩니다.'}</div>
      </div>
      ${shotCard(ps.shot)}
    </section>`;
}

function practiceStats(st, playerId, discipline) {
  return playerStats(st.records, st.resets, { playerId, discipline, mode: 'practice' });
}

// ── 점수판 ───────────────────────────
export function boardView(st) {
  const game = st.current.game;
  const s = computeState(game);
  const allowed = allowedActions(s);
  const cur = s.players[s.current];
  const n = s.players.length;
  const big = `min(${n > 2 ? 21 : 32}vmin, ${Math.round((30 / Math.max(n, 2)) * 2)}vw)`; // 점수 숫자 크기(2026-12-21 키움). 칸 높이·너비를 넘지 않게 styles.css .remaining에서 다시 줄임
  const lim = s.mode === 'practice' ? game.practice.targetInnings : game.options.inningLimit;
  const inning = s.mode === 'practice' ? s.players[0].innings : s.inning;
  const secs = gameSeconds(st.current);
  const can = (a) => (allowed.includes(a) ? '' : 'disabled');
  // 칸은 처음 앉은 자리 그대로(선공을 바꿔도 칸은 안 움직이고 테두리·캐릭터만 옮겨 감)
  const seats = seatOrder(game);
  const card = (pos) => playerCard(st, s, s.players[seats[pos]], seats[pos], pos);
  const swapOk = canRotateFirst(game);

  return `
    <header class="topbar">
      <span class="badge accent">${DISC_NAME[s.discipline]}</span>
      <span class="badge">${s.mode === 'practice' ? '1인 연습' : `${n}명 경기`}</span>
      <span class="inning">${inning}이닝${lim ? `<small>/ ${lim}</small>` : ''}</span>
      ${secs !== null ? `<span class="game-clock ${s.over ? 'stopped' : ''}" aria-label="경기 시간"><i></i><b id="game-clock">${fmtClock(secs)}</b></span>` : ''}
      <span class="spacer"></span>
      ${game.options.shotClock ? shotDial('mini') : ''}
      <button class="icon-btn" data-do="menu" aria-label="메뉴">${ICON.menu}</button>
    </header>
    ${s.mode === 'practice'
      ? `<section class="practice players" style="--n:1; --big:min(38vmin, 28vw)">${playerCard(st, s, s.players[0], 0)}${practicePanel(st, game, s)}</section>`
      : n === 2 && game.options.shotClock
        ? `<section class="players with-shot" style="--n:2; --big:${big}">${card(0)}<div class="shot-box">${shotDial('big')}<span class="shot-cap"></span></div>${card(1)}</section>`
        : `<section class="players" style="--n:${n}; --big:${big}">${seats.map((_, pos) => card(pos)).join('')}</section>`}
    <footer class="controls ${cur.finishing ? 'finishing' : ''}">
      ${cur.finishing
        ? `<button class="ctrl finish" data-do="act" data-a="finish" ${can(ACTIONS.FINISH)}>마무리 성공</button>`
        : `<button class="ctrl score plus" data-do="act" data-a="score" ${can(ACTIONS.SCORE)} aria-label="득점 1점">+1</button>
           <button class="ctrl score2 plus" data-do="act" data-a="score2" ${can(ACTIONS.SCORE2)} aria-label="득점 2점">+2</button>`}
      ${swapOk
        ? `<button class="ctrl swap" data-do="swap-first" aria-label="선공 바꾸기">${ICON.swap}<span>선공 바꾸기</span></button>`
        : `<button class="ctrl minus" data-do="act" data-a="minus" ${can(ACTIONS.MINUS)} aria-label="이번 차례 1점 빼기">−1</button>`}
      <button class="ctrl turn" data-do="act" data-a="turn" ${can(ACTIONS.TURN)}>${ICON.turn}<small>${s.mode === 'practice' ? '이닝 끝' : '차례 넘기기'}</small></button>
      <button class="ctrl undo" data-do="undo" ${game.actions.length ? '' : 'disabled'}>${ICON.undo}<small>되돌리기</small></button>
    </footer>
    ${s.over ? gameOverSheet(st, s) : ''}
    ${st.showMenu && !s.over ? menuSheet(st, s) : ''}`;
}

/** i: 차례 순서 번호, pos: 화면에 놓인 자리(왼쪽·위부터) */
function playerCard(st, s, pl, i, pos = i) {
  const isCur = !s.over && i === s.current;
  const isWinner = s.over && s.winnerIds.includes(pl.id);
  const hasTarget = pl.target !== null && pl.target !== undefined;
  const last = pl.inningScores[pl.inningScores.length - 1] ?? 0;
  // 연습은 오른쪽 패널에 연습 누적을 따로 보여 주므로 여기선 경기 누적을 생략
  const cum = s.mode === 'practice' ? null : pl.guest ? '게스트' : `누적 에버리지 ${avg3(cumAverage(st, pl.id, s.discipline))}`;
  // 세로 3~4명 화면에서는 두 줄로 나눠 보여 주려고 조각마다 span으로 감쌈
  const sub = [hasTarget ? `남은 ${pl.remaining}` : null, cum].filter(Boolean).map((t) => `<span>${t}</span>`).join('<i class="sep"> · </i>');
  // 칸 누르기: 지금 차례 칸은 득점 +1(마무리 3쿠션 중에는 실수 방지로 아래 버튼만),
  // 다음 차례 선수 칸은 '차례 넘기기'(공격이 끝나면 상대 칸을 눌러 넘김)
  const n = s.players.length;
  const isNext = !s.over && s.mode === 'match' && i === (s.current + 1) % n;
  const tap = isCur && !pl.finishing ? ['score', '눌러서 득점 +1'] : isNext ? ['turn', '눌러서 이 선수에게 차례 넘기기'] : null;
  // 2명 경기의 오른쪽 선수는 이름·목표를 칸 오른쪽에 붙임
  const right = s.mode === 'match' && n === 2 && pos === 1;
  // 첫 동작 전에는 '지금 차례' 대신 '선공', 3~4명은 이름 앞에 차례 번호
  const before1st = s.mode === 'match' && canRotateFirst(st.current.game);
  const orderNo = s.mode === 'match' && n >= 3 ? `<span class="order-no ${i === 0 ? 'first' : ''}">${i + 1}</span>` : '';
  return `
    <article class="player ${isCur ? 'current' : ''} ${isWinner ? 'winner' : ''} ${tap ? 'tappable' : ''} ${isNext ? 'next' : ''} ${right ? 'right' : ''}" ${tap ? `data-do="act" data-a="${tap[0]}" aria-label="${tap[1]}"` : ''}>
      <div class="player-head">
        <span class="player-name">${orderNo}${esc(pl.name)}</span>
        ${hasTarget ? `<span class="player-target">목표 ${pl.target}</span>` : ''}
        ${isCur ? (before1st ? '<span class="turn-tag now first">선공</span>' : '<span class="turn-tag now">지금 차례</span>') : ''}
        ${isWinner ? '<span class="turn-tag">승리</span>' : ''}
      </div>
      <div class="player-main">
        <span class="remaining-label">${sub}</span>
        <span class="remaining">${pl.score}</span>
        ${pl.finishing ? '<span class="finishing-tag">마무리 3쿠션</span>' : ''}
        ${isCur ? `<button class="turn-run ${pl.run > 0 ? '' : 'empty'}" data-do="act" data-a="minus" aria-label="이번 차례 ${pl.run}점, 누르면 1점 빼기"><span>이번 차례</span><b>${pl.run}</b></button>` : ''}
      </div>
      <div class="player-stats">
        ${stat(pl.score, '점수')}${stat(pl.innings, '이닝')}${stat(avg3(pl.average), '에버리지', 'avg')}${stat(pl.highRun, '하이런')}
      </div>
    </article>`;
}
/** 연습 중 오른쪽(세로 화면은 아래) 패널: 목표 진행, 지난 연습과 비교, 이닝별 점수 */
function practicePanel(st, game, s) {
  const p = s.players[0];
  const { targetInnings: ti, targetScore: ts } = game.practice;
  const bar = (label, value, max) => `
    <div class="bar-row"><span>${label}</span><div class="bar"><i style="width:${Math.max(0, Math.min(100, (value / max) * 100))}%"></i></div><b>${value} / ${max}</b></div>`;
  let pace = '';
  if (ti && ts && !s.over) {
    const left = ti - p.innings + 1; // 지금 이닝 포함
    const need = Math.max(0, ts - p.score);
    pace = `<div class="pace">남은 ${left}이닝 동안 ${need}점 · 이닝당 <b>${avg3(need / Math.max(left, 1))}</b>점 필요</div>`;
  }
  const goal = ti || ts
    ? `<div class="pr-goal">${ts ? bar('점수', p.score, ts) : ''}${ti ? bar('이닝', p.innings, ti) : ''}${pace}</div>`
    : '<div class="muted small">목표 없는 자유 연습 · 메뉴에서 \'연습 끝내기\'</div>';
  const hist = practiceStats(st, p.id, s.discipline);
  const prev = hist.trend.at(-1);
  const strip = p.inningScores.slice(-18);
  const skipped = p.inningScores.length - strip.length;
  return `
    <aside class="pr-panel">
      ${goal}
      <div class="pr-compare">
        <div><b>${avg3(p.average)}</b><span>이번 에버리지</span></div>
        <div><b>${prev ? avg3(prev.average) : '—'}</b><span>지난 연습</span></div>
        <div><b>${hist.games ? avg3(hist.average) : '—'}</b><span>누적 연습${hist.games && p.inningScores.length > 1 ? delta(p.average, hist.average) : ''}</span></div>
      </div>
      <div class="pr-strip" aria-label="이닝별 점수">
        ${skipped ? `<em>…</em>` : ''}${strip.map((v, i) => `<i class="${i === strip.length - 1 && !s.over ? 'now' : ''} ${v < 0 ? 'neg' : v === 0 ? 'zero' : ''}" title="${skipped + i + 1}이닝">${v}</i>`).join('')}
      </div>
    </aside>`;
}
function delta(now, base) {
  const d = now - base;
  if (Math.abs(d) < 0.0005) return '';
  return ` <em class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${avg3(Math.abs(d))}</em>`;
}

/** 연습 결과 창: 지난 연습·누적과 비교하고, 최고 기록을 넘었으면 알려 줌 */
function practiceResult(st, s) {
  const p = s.players[0];
  const hist = practiceStats(st, p.id, s.discipline); // 이번 연습은 아직 저장 전이라 빠져 있음
  const prev = hist.trend.at(-1);
  const badges = [];
  if (hist.games && p.innings > 0 && p.average > hist.bestGameAverage) badges.push('연습 최고 에버리지 갱신');
  if (hist.games && p.highRun > hist.highRun) badges.push('연습 최고 하이런 갱신');
  return `
    <div class="pr-result">
      <div class="pr-compare big">
        <div><b>${p.score}</b><span>점수</span></div>
        <div><b>${p.innings}</b><span>이닝</span></div>
        <div><b>${avg3(p.average)}</b><span>에버리지</span></div>
        <div><b>${p.highRun}</b><span>하이런</span></div>
      </div>
      ${hist.games ? `<div class="muted">지난 연습 ${avg3(prev.average)}${delta(p.average, prev.average)} · 누적 연습 ${avg3(hist.average)}${delta(p.average, hist.average)}</div>` : '<div class="muted">첫 연습 기록입니다.</div>'}
      ${badges.length ? `<div class="inline" style="justify-content:center">${badges.map((b) => `<span class="tag accent">${b}</span>`).join('')}</div>` : ''}
    </div>`;
}

const stat = (v, name, cls = '') => `<div class="stat ${cls}"><b>${v}</b><span>${name}</span></div>`;

function gameOverSheet(st, s) {
  let title;
  if (s.status === 'abandoned') title = `${s.mode === 'practice' ? '연습을' : '경기를'} <span class="hl">마쳤습니다</span>`;
  else if (s.mode === 'practice') title = s.practiceSuccess === true ? '목표 <span class="hl">달성!</span>' : s.practiceSuccess === false ? '목표 이닝이 끝났습니다' : '연습 종료';
  else if (s.draw) title = '<span class="hl">무승부</span>입니다';
  else title = `<span class="hl">${esc(s.players.find((x) => x.id === s.winnerIds[0]).name)}</span> 승리`;
  const reason = {
    target: '목표 점수에 먼저 도달했습니다.',
    finish: '마무리 3쿠션에 성공했습니다.',
    inningLimit: s.draw ? '이닝 제한에 도달했습니다.' : '이닝 제한에 도달해 달성률(점수 ÷ 목표)로 승패를 정했습니다.',
    practiceTarget: '목표 점수를 채웠습니다.',
    practiceInnings: '정한 이닝을 모두 쳤습니다.',
    practiceEnd: '자유 연습을 마쳤습니다.',
    abandoned: '끝까지 치지 않아 미완료로 저장됩니다. 친 이닝까지의 기록을 통계에 넣을지 고르세요.',
  }[s.endReason] ?? '';
  return `
    <div class="overlay">
      <div class="sheet" role="dialog" aria-modal="true">
        <h2>${title}</h2>
        <p>${reason}</p>
        ${s.mode === 'practice' ? practiceResult(st, s) : `<table>
          <tr><th>선수</th><th>점수</th><th>이닝</th><th>에버리지</th><th>하이런</th></tr>
          ${s.players.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.score}</td><td>${x.innings}</td><td>${avg3(x.average)}</td><td>${x.highRun}</td></tr>`).join('')}
        </table>`}
        ${s.status === 'abandoned' ? `<label class="check"><input type="checkbox" data-ch="include" ${st.includeAbandoned ? 'checked' : ''}> 통계에 포함</label>` : ''}
        <div class="row">
          <button data-do="undo">되돌리기</button>
          <button class="primary" data-do="save-game">저장하고 결과 보기</button>
        </div>
        <div class="row"><button data-do="save-again">저장하고 같은 설정으로 다시</button></div>
        ${s.status === 'abandoned' ? '<div class="row"><button class="danger" data-do="discard-current">저장하지 않고 초기화</button></div>' : ''}
      </div>
    </div>`;
}

function menuSheet(st, s) {
  return `
    <div class="overlay">
      <div class="sheet" role="dialog" aria-modal="true">
        <h2>메뉴</h2>
        <p>홈으로 가도 ${s.mode === 'practice' ? '연습' : '경기'}는 저장되어 '이어서 하기'로 돌아올 수 있습니다.</p>
        <div class="row">
          <button data-do="close-menu">닫기</button>
          <button data-do="go" data-to="home">홈으로</button>
        </div>
        <div class="row">
          <button data-do="voice-quick">음성 안내 ${st.voice.enabled ? '끄기' : '켜기'}</button>
        </div>
        <div class="row">
          <button class="primary" data-do="act" data-a="end">${s.mode === 'practice' ? '연습 끝내기' : '경기 중단'}</button>
        </div>
      </div>
    </div>`;
}

// ── 경기 기록 상세(결과) ───────────────
export function recordView(st) {
  const r = st.records.find((x) => x.id === st.recordId);
  if (!r) return `<section class="page">${head('기록', 'history')}<div class="empty">기록을 찾을 수 없습니다.</div></section>`;
  const maxInn = Math.max(...r.players.map((p) => p.inningScores.length));
  const inUse = r.players.map((p) => p.playerId);
  const candidates = visiblePlayers(st);
  const title = r.mode === 'practice' ? '연습 결과' : '경기 결과';
  return `
    <section class="page">
      ${head(title, st.recordBack ?? 'history')}
      <div class="card">
        <div class="inline">
          <span class="tag accent">${DISC_NAME[r.discipline]}</span>
          <span class="tag">${r.mode === 'practice' ? '연습' : '경기'}</span>
          ${r.status === 'abandoned' ? '<span class="tag red">미완료</span>' : ''}
          ${r.includeInStats === false ? '<span class="tag">통계 제외</span>' : ''}
          <span class="muted">${fmtDate(r.date)}${r.durationSec ? ` · 경기 시간 ${fmtClock(r.durationSec)}` : ''}</span>
        </div>
        ${r.mode === 'practice' && r.practice ? `<div class="muted">목표: ${r.practice.targetInnings ? `${r.practice.targetInnings}이닝 안에 ` : ''}${r.practice.targetScore ? `${r.practice.targetScore}점` : '없음'} · ${r.practiceSuccess === true ? '성공' : r.practiceSuccess === false ? '실패' : '판정 없음'}</div>` : ''}
        <div class="tbl-wrap"><table class="tbl">
          <tr><th>선수</th><th>결과</th><th>점수</th><th>이닝</th><th>에버리지</th><th>하이런</th></tr>
          ${r.players.map((p) => `<tr><td>${esc(p.name)}${p.guest ? ' <span class="tag">게스트</span>' : ''}</td><td>${RESULT_NAME[p.result] ?? '-'}</td><td>${p.score}${p.target ? `<span class="muted small">/${p.target}</span>` : ''}</td><td>${p.innings}</td><td>${avg3(average(p.score, p.innings))}</td><td>${p.highRun}</td></tr>`).join('')}
        </table></div>
      </div>
      <div class="card">
        <h2>이닝별 점수</h2>
        <div class="tbl-wrap"><table class="tbl">
          <tr><th>선수</th>${Array.from({ length: maxInn }, (_, i) => `<th>${i + 1}</th>`).join('')}</tr>
          ${r.players.map((p) => `<tr><td>${esc(p.name)}</td>${Array.from({ length: maxInn }, (_, i) => { const v = p.inningScores[i]; return `<td class="${v < 0 ? 'neg' : ''}">${v ?? ''}</td>`; }).join('')}</tr>`).join('')}
        </table></div>
      </div>
      <div class="card">
        <h2>기록 고치기</h2>
        <div class="muted small">선수를 잘못 지정했다면 바꿀 수 있습니다. 관련 선수의 통계는 자동으로 다시 계산됩니다.</div>
        ${r.players.map((p, i) => `
          <div class="inline">
            <span style="min-width:90px">${esc(p.name)} →</span>
            <select data-ch="reassign" data-i="${i}">
              <option value="">바꿀 선수 선택…</option>
              ${candidates.filter((c) => !inUse.includes(c.id)).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
            </select>
          </div>`).join('')}
        <label class="inline"><input type="checkbox" data-ch="record-include" ${r.includeInStats === false ? '' : 'checked'}> 통계에 포함</label>
        <div class="btn-row"><button class="btn danger" data-do="delete-record">이 기록 삭제</button></div>
      </div>
      <button class="btn primary wide" data-do="go" data-to="home">홈으로</button>
    </section>`;
}

// ── 기록 목록 ─────────────────────────
export function historyView(st) {
  const f = st.historyFilter;
  const list = [...st.records]
    .filter((r) => f === 'all' || r.mode === f)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return `
    <section class="page">
      ${head('경기 기록')}
      ${seg('historyFilter', f, [['all', '전체'], ['match', '경기'], ['practice', '연습']])}
      <div class="list">
        ${list.length ? list.map((r) => {
          const winner = r.players.find((p) => p.result === 'win');
          return `
            <button class="item" data-do="open-record" data-id="${r.id}">
              <div class="top">
                <span class="tag accent">${DISC_NAME[r.discipline]}</span>
                <b>${r.players.map((p) => `${esc(p.name)} ${p.score}`).join(' · ')}</b>
                ${r.status === 'abandoned' ? '<span class="tag red">미완료</span>' : ''}
              </div>
              <div class="muted small">${fmtDate(r.date)} · ${r.mode === 'practice' ? `연습 ${r.practiceSuccess === true ? '성공' : r.practiceSuccess === false ? '실패' : ''}` : winner ? `${esc(winner.name)} 승` : r.status === 'complete' ? '무승부' : ''}${r.includeInStats === false ? ' · 통계 제외' : ''}</div>
            </button>`;
        }).join('') : '<div class="empty">아직 기록이 없습니다.</div>'}
      </div>
    </section>`;
}

// ── 통계 ─────────────────────────────
export function statsView(st) {
  const q = st.statsQuery;
  const list = st.players.filter((p) => !p.hidden || p.id === q.playerId);
  if (!list.length) return `<section class="page">${head('통계')}<div class="empty">등록된 선수가 없습니다.</div></section>`;
  if (!q.playerId || !list.some((p) => p.id === q.playerId)) q.playerId = list[0].id;
  const s = playerStats(st.records, st.resets, q);
  const periods = statsPeriods(st.records, st.resets, q);
  const player = st.players.find((p) => p.id === q.playerId);
  const myResets = st.resets
    .filter((r) => r.playerId === null || r.playerId === q.playerId)
    .sort((a, b) => (a.at < b.at ? 1 : -1));

  return `
    <section class="page">
      ${head('통계')}
      <div class="card">
        <select data-ch="stats-player">${list.map((p) => `<option value="${p.id}" ${p.id === q.playerId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
        <div class="inline">${seg('stats-discipline', q.discipline, [['3c', '3구'], ['4b', '4구']])}${seg('stats-mode', q.mode, [['match', '경기'], ['practice', '연습']])}</div>
        <div class="muted small">집계 기간: ${s.since ? `${fmtDate(s.since)} 초기화 이후` : '처음부터'} · ${s.games}경기</div>
      </div>
      ${s.games === 0 ? '<div class="empty">이 기간에 기록이 없습니다.</div>' : `
      <div class="tiles">
        <div class="tile main"><b>${avg3(s.average)}</b><span>누적 에버리지 (총점 ${s.score} ÷ ${s.innings}이닝)</span></div>
        <div class="tile"><b>${avg3(s.recent10Average)}</b><span>최근 10${q.mode === 'match' ? '경기' : '회'}</span></div>
        <div class="tile"><b>${avg3(s.bestGameAverage)}</b><span>최고 경기 에버리지</span></div>
        <div class="tile"><b>${s.highRun}</b><span>최고 하이런</span></div>
        ${q.mode === 'match'
          ? `<div class="tile"><b>${s.wins}승 ${s.losses}패${s.draws ? ` ${s.draws}무` : ''}</b><span>${s.games}경기</span></div>`
          : `<div class="tile"><b>${s.practiceSuccesses}/${s.practiceJudged}</b><span>목표 성공</span></div>`}
        <div class="tile"><b>${s.innings}</b><span>총 이닝</span></div>
      </div>
      <div class="card chart">
        <h2>${q.mode === 'match' ? '경기' : '연습'}별 에버리지</h2>
        ${trendChart(s)}
        <div class="tip" id="chart-tip">점을 누르면 그 ${q.mode === 'match' ? '경기' : '연습'}의 에버리지가 보입니다.</div>
      </div>`}
      <div class="card">
        <h2>통계 초기화</h2>
        <div class="muted small">경기 기록은 지우지 않고, 오늘부터 다시 셉니다. 잘못 눌렀으면 아래 이력에서 취소할 수 있습니다.</div>
        <div class="btn-row">
          <button class="btn" data-do="reset" data-scope="one">${esc(player.name)} · ${DISC_NAME[q.discipline]}만</button>
          <button class="btn" data-do="reset" data-scope="player">${esc(player.name)} · 전체 종목</button>
          <button class="btn danger" data-do="reset" data-scope="all">모든 선수</button>
        </div>
        ${myResets.length ? `<div class="list">${myResets.map((r) => `
          <div class="inline small">
            <span class="${r.undone ? 'muted' : ''}">${fmtDate(r.at)} · ${r.playerId === null ? '모든 선수' : esc(st.players.find((p) => p.id === r.playerId)?.name ?? '')} · ${r.discipline ? DISC_NAME[r.discipline] : '전체 종목'}${r.undone ? ' (취소됨)' : ''}</span>
            <button class="btn" data-do="${r.undone ? 'redo-reset' : 'undo-reset'}" data-id="${r.id}">${r.undone ? '다시 적용' : '초기화 취소'}</button>
          </div>`).join('')}</div>` : ''}
      </div>
      ${periods.length > 1 ? `
      <div class="card">
        <h2>지난 구간</h2>
        <div class="tbl-wrap"><table class="tbl">
          <tr><th>구간</th><th>경기</th><th>에버리지</th><th>하이런</th></tr>
          ${periods.map((p, i) => `<tr><td>${p.since ? fmtDate(p.since, false) : '처음'} ~ ${p.until ? fmtDate(p.until, false) : '지금'}${i === periods.length - 1 ? ' <span class="tag accent">현재</span>' : ''}</td><td>${p.games}</td><td>${avg3(p.average)}</td><td>${p.highRun}</td></tr>`).join('')}
        </table></div>
      </div>` : ''}
    </section>`;
}

/** 경기별 에버리지 선 그래프 + 누적 에버리지 기준선. 한 계열이라 범례 없음. */
function trendChart(s) {
  const pts = s.trend;
  const W = 460, H = 220, L = 44, R = 16, T = 16, B = 34;
  const maxY = Math.max(0.5, ...pts.map((p) => p.average), s.average) * 1.15;
  const minY = Math.min(0, ...pts.map((p) => p.average));
  const x = (i) => (pts.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1));
  const y = (v) => T + ((maxY - v) * (H - T - B)) / (maxY - minY);
  const step = niceStep((maxY - minY) / 4);
  const ticks = [];
  for (let v = Math.ceil(minY / step) * step; v <= maxY; v += step) ticks.push(Number(v.toFixed(3)));
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.average).toFixed(1)}`).join(' ');
  const ink = 'var(--accent)';
  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="경기별 에버리지 추이, 누적 ${avg3(s.average)}">
      ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--chart-grid)" stroke-width="1"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" style="fill:var(--chart-text)">${v.toFixed(step < 0.1 ? 2 : 1)}</text>`).join('')}
      <line x1="${L}" x2="${W - R}" y1="${y(s.average)}" y2="${y(s.average)}" style="stroke:var(--chart-avg)" stroke-width="1.5" stroke-dasharray="5 4"/>
      <text x="${W - R}" y="${y(s.average) - 6}" text-anchor="end" font-size="12" style="fill:var(--ink)">누적 ${avg3(s.average)}</text>
      <path d="${line}" fill="none" style="stroke:${ink}" stroke-width="2" stroke-linejoin="round"/>
      ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.average)}" r="5" style="fill:${ink};stroke:var(--panel)" stroke-width="2"/><circle cx="${x(i)}" cy="${y(p.average)}" r="16" fill="transparent" data-do="tip" data-tip="${esc(`${fmtDate(p.date)} · 에버 ${avg3(p.average)}`)}"/>`).join('')}
      <text x="${L}" y="${H - 10}" font-size="12" style="fill:var(--chart-text)">${fmtDate(pts[0].date, false)}</text>
      ${pts.length > 1 ? `<text x="${W - R}" y="${H - 10}" text-anchor="end" font-size="12" style="fill:var(--chart-text)">${fmtDate(pts[pts.length - 1].date, false)}</text>` : ''}
    </svg>`;
}
function niceStep(raw) {
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

// ── 선수 관리 ─────────────────────────
export function playersView(st) {
  const showHidden = st.showHiddenPlayers;
  const list = st.players.filter((p) => showHidden || !p.hidden).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const hiddenCount = st.players.filter((p) => p.hidden).length;
  return `
    <section class="page">
      ${head('선수 관리')}
      <div class="card">
        <h2>새 선수</h2>
        <div class="inline">
          <input type="text" id="np-name" placeholder="이름" maxlength="12" style="flex:1">
          <label class="inline small">3구 <input type="number" id="np-3c" inputmode="numeric" min="1" value="20"></label>
          <label class="inline small">4구 <input type="number" id="np-4b" inputmode="numeric" min="1" value="15"></label>
          <button class="btn primary" data-do="add-player">등록</button>
        </div>
      </div>
      <div class="list">
        ${list.length ? list.map((p) => `
          <div class="card">
            <div class="inline">
              <input type="text" data-ch="pl-name" data-id="${p.id}" value="${esc(p.name)}" maxlength="12" style="flex:1">
              ${p.hidden ? '<span class="tag">숨김</span>' : ''}
            </div>
            <div class="inline">
              <label class="inline small">3구 수지 <input type="number" inputmode="numeric" min="1" data-ch="pl-3c" data-id="${p.id}" value="${p.targets['3c']}"></label>
              <label class="inline small">4구 수지 <input type="number" inputmode="numeric" min="1" data-ch="pl-4b" data-id="${p.id}" value="${p.targets['4b']}"></label>
            </div>
            <div class="muted small">누적 에버리지 3구 ${avg3(cumAverage(st, p.id, '3c'))} · 4구 ${avg3(cumAverage(st, p.id, '4b'))}</div>
            <div class="btn-row">
              <button class="btn" data-do="${p.hidden ? 'unhide-player' : 'hide-player'}" data-id="${p.id}">${p.hidden ? '다시 보이기' : '숨기기'}</button>
              <button class="btn danger" data-do="delete-player" data-id="${p.id}">삭제</button>
            </div>
          </div>`).join('') : '<div class="empty">등록된 선수가 없습니다.</div>'}
      </div>
      ${hiddenCount ? `<label class="inline"><input type="checkbox" data-ch="show-hidden" ${showHidden ? 'checked' : ''}> 숨긴 선수 보기 (${hiddenCount}명)</label>` : ''}
      <div class="muted small">기록이 있는 선수는 지난 기록을 지키기 위해 삭제하지 않고 숨깁니다. 수지를 바꾸면 다음 경기부터 적용됩니다.</div>
    </section>`;
}

// ── 음성 설정 ─────────────────────────
/** 설정 > 화면 색: 바탕(다크·라이트) + 강조색 3가지(미리 만든 색 또는 직접 고르기) */
function themeCard(st) {
  const t = normalizeTheme(st.display);
  return `
      <div class="card theme-card">
        <h2>화면 색</h2>
        <div class="field"><span>바탕</span>${seg('theme-mode', t.mode, MODES)}</div>
        <div class="field"><span>강조색 <small class="muted">색 3가지가 그라데이션으로 이어집니다</small></span>
          <div class="theme-presets">
            ${PRESETS.map((p, i) => `<button class="preset ${samePreset(t.colors, p) ? 'on' : ''}" data-do="theme-preset" data-i="${i}" aria-pressed="${samePreset(t.colors, p)}"><i style="background:linear-gradient(90deg, ${p[1]}, ${p[2]}, ${p[3]})"></i>${p[0]}</button>`).join('')}
          </div>
        </div>
        <div class="field"><span>직접 고르기</span>
          <div class="color3">
            ${t.colors.map((c, i) => `<label>색 ${i + 1}<input type="color" value="${c}" data-ch="theme-color" data-i="${i}" aria-label="강조색 ${i + 1}"></label>`).join('')}
          </div>
        </div>
        <div class="theme-preview" aria-hidden="true"><span class="ctrl score">+1</span><span class="bar-sample"></span></div>
      </div>`;
}

export function settingsView(st) {
  const v = st.voice;
  const voices = koreanVoices();
  const kinds = [
    ['score', '득점', '"3점"'],
    ['left', '남은 점수', '"5점 남았습니다" (차례를 받을 때)'],
    ['turn', '차례', '"홍길동 선수 차례입니다"'],
    ['status', '경기 상황', '마무리 3쿠션, 마지막 이닝, 경기 종료, 연습 결과'],
    ['undo', '되돌리기·−1', '"취소"'],
    ['shot', '이닝 제한시간', '"20초 남았습니다", "10초 남았습니다", "시간 초과"'],
  ];
  const check = (k, label, desc) => `
    <label class="toggle-row"><input type="checkbox" data-ch="voice-flag" data-k="${k}" ${v[k] ? 'checked' : ''} ${v.enabled ? '' : 'disabled'}>
      <span><b>${label}</b><small>${desc}</small></span></label>`;
  return `
    <section class="page">
      ${head('설정')}
      ${themeCard(st)}
      <div class="card">
        <div class="field"><span>음성 안내</span>${seg('voice-enabled', v.enabled, [[true, '켜기'], [false, '끄기']])}</div>
        <div class="field"><span>음량 <b id="vol-label">${Math.round(v.volume * 100)}%</b></span>
          <input type="range" min="0" max="150" step="10" value="${Math.round(v.volume * 100)}" data-ch="voice-volume" aria-label="음량">
          <span class="muted small">100%보다 키우면 작은 휴대폰 스피커에서도 또렷하게 들리도록 소리를 증폭합니다.</span>
        </div>
        <div class="btn-row"><button class="btn" data-do="voice-test">안내 음성 들어 보기</button></div>
      </div>
      <div class="card">
        <h2>안내 종류</h2>
        ${kinds.map(([k, l, d]) => check(k, l, d)).join('')}
      </div>
      <div class="card">
        <h2>선수 이름 부르기</h2>
        ${check('names', '이름으로 부르기', '차례·승리 안내를 휴대폰 음성이 이름으로 읽습니다. 끄면 "2번 선수 차례입니다"로 부릅니다.')}
        ${voices.length ? `
          <div class="field"><span>휴대폰 음성</span>
            <select data-ch="voice-tts" ${v.enabled && v.names ? '' : 'disabled'}>
              <option value="">자동 선택 (기기 안 음성)</option>
              ${voices.map((x) => `<option value="${esc(x.name)}" ${v.ttsVoice === x.name ? 'selected' : ''}>${esc(x.name)}${x.localService ? '' : ' (온라인)'}</option>`).join('')}
            </select>
            <span class="muted small">'온라인' 음성은 선수 이름을 인터넷으로 보내 읽습니다. 자동 선택은 기기 안 음성만 씁니다.</span>
          </div>
          <div class="btn-row"><button class="btn" data-do="voice-test-name">이름 안내 들어 보기</button></div>`
        : '<div class="muted small">이 기기에서 한국어 휴대폰 음성을 찾지 못했습니다. 이름 대신 번호로 부릅니다. (휴대폰 설정 → 텍스트 음성 변환에서 한국어를 받으면 쓸 수 있습니다.)</div>'}
      </div>
      <div class="card">
        <h2>캐릭터 큐볼이</h2>
        <label class="toggle-row"><input type="checkbox" data-ch="mascot-flag" data-k="on" ${st.mascot.on ? 'checked' : ''}>
          <span><b>캐릭터 보이기</b><small>홈 화면과 점수판에 3D 캐릭터가 나옵니다. 점수판에서는 지금 차례 선수 칸 위에 서 있습니다.</small></span></label>
        <label class="toggle-row"><input type="checkbox" data-ch="mascot-flag" data-k="walk" ${st.mascot.walk ? 'checked' : ''} ${st.mascot.on ? '' : 'disabled'}>
          <span><b>버튼까지 걸어가 눌러 주기</b><small>홈 화면에서 버튼을 누르면 캐릭터가 걸어가 눌러 준 뒤 이동합니다(1초쯤). 끄면 바로 이동합니다.</small></span></label>
        <label class="toggle-row"><input type="checkbox" data-ch="mascot-flag" data-k="talk" ${st.mascot.talk ? 'checked' : ''} ${st.mascot.on ? '' : 'disabled'}>
          <span><b>말풍선</b><small>"안녕하세요!", "홍길동 차례!" 같은 짧은 말을 띄웁니다.</small></span></label>
      </div>
      <div class="card">
        <h2>화면</h2>
        <label class="toggle-row"><input type="checkbox" data-ch="lock-landscape" ${st.display.lockLandscape ? 'checked' : ''}>
          <span><b>경기 중 가로로 고정</b><small>안드로이드에서 홈 화면에 설치한 앱으로 열 때만 동작합니다. 아이폰은 휴대폰을 돌리는 대로 따라갑니다.</small></span></label>
      </div>
      <div class="muted small">득점·남은 점수·남은 시간 같은 안내는 앱에 넣어 둔 여성 음성(SunHi) 파일이라 인터넷 없이, 어느 기기에서나 같은 목소리로 나옵니다.</div>
    </section>`;
}
