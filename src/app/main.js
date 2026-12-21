// 앱 동작: 화면 전환, 버튼 처리, 저장. 화면 모양은 views.js에 있습니다.
import { createGame, apply, undo, computeState, toRecord, ACTIONS, rotateFirst, canRotateFirst, seatOrder } from '../engine.js';
import { fireworks } from './fireworks.js';
import { createReset, undoReset, reassignPlayer } from '../stats.js';
import { makePlayer, findByName, cleanTargets, playerHasRecords, recordsToCsv, makeBackup, parseBackup, newId, normName } from '../data.js';
import { db, requestPersistence } from './db.js';
import { announce, DEFAULT_VOICE } from '../voice.js';
import * as speaker from './speaker.js';
import { freshShot, toggleShotPause, resetsShot, tickShot } from '../shotclock.js';
import * as V from './views.js';
import { PRESETS, normalizeTheme, themeVars, themeBg } from '../theme.js';

const app = document.getElementById('app');

const st = {
  view: 'loading',
  players: [],
  records: [],
  resets: [],
  current: null, // 진행 중인 경기 { id, game }
  showMenu: false,
  includeAbandoned: true,
  setup: null,
  practiceSetup: null,
  recordId: null,
  recordBack: 'history',
  historyFilter: 'all',
  statsQuery: { playerId: null, discipline: '3c', mode: 'match' },
  showHiddenPlayers: false,
  voice: { ...DEFAULT_VOICE },
  display: { lockLandscape: true }, // 경기 중 가로 고정(설치한 앱에서만 동작)
  shotPrefs: { on: false, seconds: 40, reset: 'score', onExpire: 'alert' }, // 이닝 제한시간: 지난번 고른 값으로 시작
  mascot: { on: true, talk: true, walk: true }, // 캐릭터 큐볼이: 보이기, 말풍선, 버튼까지 걸어가 눌러 주기
};

// 캐릭터(3D)는 앱이 뜬 뒤 따로 불러옴. 못 불러오거나 3D를 못 그리는 기기면 캐릭터 없이 동작.
let mascot = null;

const VIEWS = {
  home: V.homeView,
  setup: V.setupView,
  practiceSetup: V.practiceSetupView,
  board: V.boardView,
  record: V.recordView,
  history: V.historyView,
  stats: V.statsView,
  players: V.playersView,
  settings: V.settingsView,
};

function render() {
  const fn = VIEWS[st.view] ?? VIEWS.home;
  if (st.view === 'board' && !st.current) st.view = 'home';
  app.className = st.view === 'board' ? 'is-board' : '';
  app.innerHTML = (VIEWS[st.view] ?? fn)(st);
  if (st.view === 'board') paintShot();
  syncMascot();
}

// ── 캐릭터 ────────────────────────────
function syncMascot() {
  if (!mascot) return;
  if (st.view === 'home') return mascot.sync('home', { stage: app.querySelector('#mascot-stage') });
  if (st.view === 'board' && st.current) {
    const s = computeState(st.current.game);
    const solo = s.players.length < 2;
    // 캐릭터는 화면의 칸 자리 기준으로 찾아가므로, 차례 번호를 칸 자리로 바꿔 넘김
    const pos = Math.max(0, seatOrder(st.current.game).indexOf(s.current));
    return mascot.sync('board', { app, cur: pos, n: s.players.length, name: solo ? null : s.players[s.current].name, front: s.over });
  }
  mascot.sync('other');
}
/** 점수판 동작에 맞춰 캐릭터가 반응 (차례가 바뀌면 syncMascot이 옆 칸으로 옮김) */
function mascotReact(action, s0, s) {
  // 승리·연습 목표 달성: 불꽃놀이(캐릭터를 꺼 둬도 나옴)
  if (s.over && !s0.over && s.status !== 'abandoned' && (s.mode === 'practice' ? s.practiceSuccess : !s.draw)) fireworks();
  if (!mascot) return;
  if (s.over && !s0.over) {
    if (s.status === 'abandoned') return;
    if (s.mode === 'practice') return mascot.react(s.practiceSuccess ? 'win' : 'bow', { text: s.practiceSuccess ? '목표 달성!' : '수고했어요' });
    if (s.draw) return mascot.react('bow', { text: '무승부!' });
    const w = s.players.find((x) => x.id === s.winnerIds[0]);
    return mascot.react('win', { text: `${w?.name ?? ''} 승리!` });
  }
  const p = s.players[s.current];
  if (action === ACTIONS.SCORE || action === ACTIONS.SCORE2) {
    if (p.run > 0 && p.run % 5 === 0) return mascot.react('celebrate', { text: `이번 차례 ${p.run}점!` });
    return mascot.react(action === ACTIONS.SCORE2 ? 'spin' : 'fist', { float: action === ACTIONS.SCORE2 ? '+2' : '+1' });
  }
  if (action === ACTIONS.MINUS) return mascot.react('scratch', { float: '−1' });
}

// ── 화면 이동 (휴대폰 '뒤로' 버튼도 동작) ──
function go(view, { replace = false } = {}) {
  if (view === 'setup' && !st.setup) st.setup = freshSetup();
  if (view === 'practiceSetup' && !st.practiceSetup) st.practiceSetup = { playerId: null, discipline: '3c', targetInnings: 20, targetScore: null };
  if (view === 'practiceSetup' && !st.practiceSetup.shot) st.practiceSetup.shot = { ...st.shotPrefs };
  st.view = view;
  if (st.showMenu) pauseShotForMenu(false);
  st.showMenu = false;
  history[replace ? 'replaceState' : 'pushState']({ view }, '');
  render();
  if (view !== 'board') app.scrollTop = 0;
  if (view === 'board') keepScreenOn();
  setOrientation(view === 'board');
}
window.addEventListener('popstate', (e) => {
  st.view = e.state?.view ?? 'home';
  st.showMenu = false;
  // 앞으로 가기로 점수판에 돌아오면 '이어서 하기'처럼 이번 차례 시간을 처음부터(나가 있던 시간에 시간 초과가 나지 않게)
  if (st.view === 'board' && st.current?.shot) { st.current = { ...st.current, shot: freshShot(Date.now()) }; saveCurrent(); }
  render();
  if (st.view === 'board') keepScreenOn();
  setOrientation(st.view === 'board');
});

/** 화면 색 적용: html data-theme(바탕)과 강조색 변수, 휴대폰 위쪽 상태 표시줄 색(theme-color).
 *  다음 실행 때 첫 화면부터 같은 색이 보이게 localStorage에도 적어 둠(index.html이 먼저 읽음) */
function applyTheme() {
  const t = normalizeTheme(st.display);
  const root = document.documentElement;
  root.dataset.theme = t.mode;
  const vars = themeVars(t);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeBg(t));
  try { localStorage.setItem('theme', JSON.stringify({ mode: t.mode, vars })); } catch { /* 저장 못 해도 다음 실행 때 잠깐 기본색으로 보일 뿐 */ }
}
function setTheme(patch, { save = true } = {}) {
  st.display = { ...st.display, ...normalizeTheme({ ...normalizeTheme(st.display), ...patch }) };
  delete st.display.theme; // 예전 시안 값(light/blue)은 mode·colors로 바뀜
  applyTheme();
  if (save) db.setMeta('display', st.display).catch(() => {});
}

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

// ── 경기 설정 ─────────────────────────
function freshSetup() {
  return { discipline: '3c', slots: [emptySlot(), emptySlot()], inningLimit: null, inningLimitResult: 'rate', finish3c: true, foulEndsTurn: true, shot: { ...st.shotPrefs } };
}
function emptySlot() {
  return { kind: 'player', playerId: null, target: null, newName: '', guestName: '' };
}
function defaultTarget(playerId, discipline) {
  const p = st.players.find((x) => x.id === playerId);
  return p ? p.targets[discipline] : discipline === '3c' ? 20 : 15;
}
/** 설정 화면의 이닝 제한시간 → 엔진 옵션. 고른 값은 다음 설정 화면에도 그대로 */
function shotOption(shot) {
  st.shotPrefs = { ...shot };
  db.setMeta('shotPrefs', st.shotPrefs).catch(() => {});
  return shot.on ? { seconds: shot.seconds, reset: shot.reset, onExpire: shot.onExpire } : null;
}
/** 지금 보고 있는 설정 화면(경기 또는 연습)의 이닝 제한시간 */
const shotTarget = () => (st.view === 'practiceSetup' ? st.practiceSetup : st.setup).shot;

const intOrNull = (v) => {
  const n = Number(v);
  return v === '' || v === null || !Number.isInteger(n) || n <= 0 ? null : n;
};

/** 글자를 칠 때마다 화면 전체를 다시 그리지 않고 경고와 시작 버튼만 고칩니다. */
function refreshSetupState() {
  const problems = V.setupProblems(st);
  const btn = app.querySelector('[data-do="start-match"]');
  if (btn) btn.disabled = problems.length > 0;
  let warn = app.querySelector('.warn');
  if (problems.length) {
    if (!warn) {
      warn = document.createElement('div');
      warn.className = 'warn';
      btn.before(warn);
    }
    warn.innerHTML = problems.map(V.esc).join('<br>');
  } else warn?.remove();
}

async function registerFromSlot(i) {
  const slot = st.setup.slots[i];
  try {
    const p = makePlayer(st.players, { name: slot.newName, targets: { '3c': 20, '4b': 15 } });
    await db.put('players', p);
    st.players.push(p);
    Object.assign(slot, { kind: 'player', playerId: p.id, target: p.targets[st.setup.discipline], newName: '' });
    toast(`${p.name} 선수를 등록했습니다.`);
    render();
  } catch (err) {
    toast(err.message);
  }
}

/** 진행 중인 경기가 있으면 새로 시작하기 전에 물어봄(뒤로 가기로 설정 화면에 왔을 때 경기를 잃지 않게) */
const okToReplaceCurrent = () => !st.current || confirm('진행 중인 경기가 있습니다. 저장하지 않고 초기화한 뒤 새로 시작할까요?');

async function startMatch() {
  const su = st.setup;
  if (V.setupProblems(st).length) return;
  if (!okToReplaceCurrent()) return;
  const players = su.slots.map((s) => {
    if (s.kind === 'guest') return { id: newId('g'), name: normName(s.guestName), target: s.target, guest: true };
    const p = st.players.find((x) => x.id === s.playerId);
    return { id: p.id, name: p.name, target: s.target };
  });
  if (!V.shotSecondsOk(su.shot)) return toast('이닝 제한시간은 5~600초로 입력해 주세요.');
  const options = { inningLimit: su.inningLimit, inningLimitResult: su.inningLimitResult, foulEndsTurn: su.foulEndsTurn, shotClock: shotOption(su.shot) };
  if (su.discipline === '4b') options.finish3c = su.finish3c;
  // 다음에 앱을 다시 열어도 같은 설정으로 바로 시작할 수 있게 저장(게스트는 한 번만이라 빈칸으로)
  db.setMeta('matchSetup', { ...su, slots: su.slots.map((s) => (s.kind === 'player' ? { ...emptySlot(), playerId: s.playerId, target: s.target } : emptySlot())) }).catch(() => {});
  await beginGame(createGame({ mode: 'match', discipline: su.discipline, players, options }));
}

async function startPractice() {
  const ps = st.practiceSetup;
  const p = st.players.find((x) => x.id === ps.playerId);
  if (!p) return toast('선수를 지정해 주세요.');
  if (!V.shotSecondsOk(ps.shot)) return toast('이닝 제한시간은 5~600초로 입력해 주세요.');
  if (!okToReplaceCurrent()) return;
  const options = { shotClock: shotOption(ps.shot) };
  db.setMeta('practiceSetup', { ...ps }).catch(() => {}); // 다음 연습 때 같은 설정으로 시작
  await beginGame(createGame({
    mode: 'practice',
    discipline: ps.discipline,
    players: [{ id: p.id, name: p.name }],
    practice: { targetInnings: ps.targetInnings, targetScore: ps.targetScore },
    options,
  }));
}

/** 메뉴를 여는 동안 이닝 제한시간을 멈추고, 닫으면 이어서 잼(이미 일시정지였으면 그대로) */
let menuPausedShot = false;
function pauseShotForMenu(open) {
  const cfg = st.current?.game.options.shotClock;
  const shot = st.current?.shot;
  if (!cfg || !shot || shot.expired) { menuPausedShot = false; return; }
  const paused = shot.pausedLeft !== null && shot.pausedLeft !== undefined;
  if (open && !paused) { st.current = { ...st.current, shot: toggleShotPause(shot, cfg, Date.now()) }; menuPausedShot = true; }
  else if (!open && menuPausedShot && paused) { st.current = { ...st.current, shot: toggleShotPause(shot, cfg, Date.now()) }; menuPausedShot = false; }
  else if (!open) menuPausedShot = false;
  saveCurrent();
}

async function beginGame(game, { replace = false } = {}) {
  st.current = { id: newId('r'), game, startedAt: Date.now(), endedAt: null, shot: game.options.shotClock ? freshShot(Date.now()) : null };
  st.includeAbandoned = true;
  st.showMenu = false;
  await saveCurrent();
  go('board', { replace });
}

// ── 점수판 동작 ───────────────────────
let saving = Promise.resolve();
function saveCurrent() {
  // 누를 때마다 저장해서, 앱이 꺼져도 '이어서 하기'로 돌아올 수 있게 합니다.
  const snapshot = st.current;
  saving = saving.then(() => (snapshot ? db.setMeta('current', snapshot) : db.removeMeta('current'))).catch(() => toast('저장에 실패했습니다.'));
  return saving;
}

/** prefix: 동작 안내 앞에 붙일 음성(예: 시간 초과 뒤 자동 차례 넘김) */
function act(action, prefix = []) {
  if (!st.current) return;
  const s0 = computeState(st.current.game);
  try {
    st.current = { ...st.current, game: apply(st.current.game, action) };
  } catch {
    return; // 지금 누를 수 없는 버튼이면 무시
  }
  const s = computeState(st.current.game);
  if (s.over && !st.current.endedAt) st.current = { ...st.current, endedAt: Date.now() }; // 경기 시간 멈춤
  if (resetsShot(action, st.current.game.options.shotClock)) st.current = { ...st.current, shot: freshShot(Date.now()) };
  if (navigator.vibrate) navigator.vibrate(action === ACTIONS.MINUS ? [30, 40, 30] : 25);
  speaker.speak([...prefix, ...announce(s, action, st.voice)]);
  if (st.showMenu) pauseShotForMenu(false); // 메뉴에서 고른 동작이면 멈춘 시간을 풀어 줌
  st.showMenu = false;
  saveCurrent();
  render();
  mascotReact(action, s0, s);
}

/** 선공 바꾸기: 첫 동작 전에만, 차례 순서를 한 칸 돌림(칸 자리는 그대로) */
function swapFirst() {
  if (!st.current || !canRotateFirst(st.current.game)) return;
  st.current = { ...st.current, game: rotateFirst(st.current.game) };
  if (st.current.shot) st.current = { ...st.current, shot: freshShot(Date.now()) }; // 새 선공 시간 처음부터
  const s = computeState(st.current.game);
  if (navigator.vibrate) navigator.vibrate(25);
  speaker.speak(announce(s, 'first', st.voice));
  saveCurrent();
  render();
  const pos = seatOrder(st.current.game).indexOf(s.current);
  app.querySelectorAll('.players .player')[pos]?.classList.add('flash');
  toast(`선공: ${s.players[0].name}`);
}

function doUndo() {
  if (!st.current?.game.actions.length) return;
  const before = computeState(st.current.game).current;
  st.current = { ...st.current, game: undo(st.current.game) };
  if (!computeState(st.current.game).over) st.current = { ...st.current, endedAt: null }; // 종료를 취소하면 시계 다시 감
  if (resetsShot('undo', st.current.game.options.shotClock)) st.current = { ...st.current, shot: freshShot(Date.now()) };
  speaker.speak(announce(computeState(st.current.game), 'undo', st.voice));
  saveCurrent();
  render();
  if (mascot && computeState(st.current.game).current === before) mascot.react('rewind');
}

let savingGame = false;
async function saveGame({ again = false } = {}) {
  if (!st.current || savingGame) return; // 두 번 눌러도 한 번만 저장
  savingGame = true;
  try { await saveGameNow(again); } finally { savingGame = false; }
}
async function saveGameNow(again) {
  const { id, game } = st.current;
  const s = computeState(game);
  const record = toRecord(game, { id, date: new Date().toISOString(), includeInStats: s.status === 'abandoned' ? st.includeAbandoned : true });
  const secs = V.gameSeconds(st.current);
  if (secs !== null) record.durationSec = secs;
  await db.put('records', record);
  if (!st.records.some((r) => r.id === id)) st.records.push(record);
  st.current = null;
  if (again) {
    // 같은 선수·순서·목표로 새 판 시작
    toast('저장했습니다. 새로 시작합니다.');
    // 지난 판과 같은 칸 순서(왼쪽이 선공). 예전 버전 경기는 seats(앉은 자리) 순서로
    const players = game.seats ? game.seats.map((sid) => game.players.find((p) => p.id === sid)).filter(Boolean) : game.players;
    return beginGame(createGame({ mode: game.mode, discipline: game.discipline, players: players.length === game.players.length ? players : game.players, options: game.options, practice: game.practice }), { replace: true });
  }
  await saveCurrent();
  st.recordId = id;
  st.recordBack = 'home';
  go('record', { replace: true });
}

async function discardCurrent() {
  if (!confirm('진행 중인 경기를 저장하지 않고 초기화할까요? 되돌릴 수 없습니다.')) return;
  st.current = null;
  await saveCurrent();
  go('home', { replace: true });
}

// ── 기록 ─────────────────────────────
async function updateRecord(record) {
  await db.put('records', record);
  st.records = st.records.map((r) => (r.id === record.id ? record : r));
  render();
}

// ── 통계 초기화 ───────────────────────
async function addReset(scope) {
  const q = st.statsQuery;
  const name = st.players.find((p) => p.id === q.playerId)?.name;
  const label = { one: `${name} 선수의 ${V.DISC_NAME[q.discipline]}`, player: `${name} 선수의 모든 종목`, all: '모든 선수의 모든 종목' }[scope];
  if (!confirm(`${label} 통계를 지금부터 다시 셀까요?\n경기 기록은 지워지지 않고, 나중에 취소할 수 있습니다.`)) return;
  const reset = createReset({
    id: newId('reset'),
    at: new Date().toISOString(),
    playerId: scope === 'all' ? null : q.playerId,
    discipline: scope === 'one' ? q.discipline : null,
  });
  await db.put('resets', reset);
  st.resets.push(reset);
  toast('초기화했습니다.');
  render();
}
async function setResetUndone(id, undone) {
  st.resets = undone ? undoReset(st.resets, id) : st.resets.map((r) => (r.id === id ? { ...r, undone: false } : r));
  await db.put('resets', st.resets.find((r) => r.id === id));
  render();
}

// ── 선수 관리 ─────────────────────────
async function savePlayer(p) {
  await db.put('players', p);
  st.players = st.players.map((x) => (x.id === p.id ? p : x));
}
async function addPlayer() {
  const name = app.querySelector('#np-name').value;
  const targets = { '3c': app.querySelector('#np-3c').value, '4b': app.querySelector('#np-4b').value };
  try {
    const p = makePlayer(st.players, { name, targets });
    await db.put('players', p);
    st.players.push(p);
    toast(`${p.name} 선수를 등록했습니다.`);
    render();
  } catch (err) {
    toast(err.message);
  }
}
async function deletePlayer(id) {
  const p = st.players.find((x) => x.id === id);
  if (playerHasRecords(st.records, id)) {
    if (!confirm(`${p.name} 선수는 경기 기록이 있어 삭제하면 지난 기록이 망가집니다. 대신 숨길까요?`)) return;
    await savePlayer({ ...p, hidden: true });
  } else {
    if (!confirm(`${p.name} 선수를 삭제할까요?`)) return;
    await db.remove('players', id);
    st.players = st.players.filter((x) => x.id !== id);
  }
  render();
}

// ── 백업·내보내기 ─────────────────────
function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const today = () => new Date().toISOString().slice(0, 10);

function restoreBackup() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = parseBackup(await file.text());
      const msg = `백업에 선수 ${data.players.length}명, 기록 ${data.records.length}개가 있습니다.\n지금 이 기기의 선수·기록을 모두 백업 내용으로 바꿀까요?`;
      if (!confirm(msg)) return;
      await db.replaceAll(data);
      Object.assign(st, data);
      toast('복원했습니다.');
      render();
    } catch (err) {
      toast(err.message);
    }
  });
  input.click();
}

// ── 화면 꺼짐 방지 ────────────────────
let wakeLock = null;
async function keepScreenOn() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* 지원하지 않으면 넘어감 */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && st.view === 'board') keepScreenOn();
});

// ── 버튼 처리 ─────────────────────────
const SETTERS = {
  discipline(v) {
    st.setup.discipline = v;
    for (const s of st.setup.slots) s.target = s.kind === 'guest' ? defaultTarget(null, v) : s.playerId ? defaultTarget(s.playerId, v) : null;
  },
  count(v) {
    const n = Number(v);
    const slots = st.setup.slots;
    while (slots.length < n) slots.push(emptySlot());
    slots.length = n;
  },
  inningLimitResult(v) { st.setup.inningLimitResult = v; },
  finish3c(v) { st.setup.finish3c = v === 'true'; },
  foulEndsTurn(v) { st.setup.foulEndsTurn = v === 'true'; },
  'theme-mode'(v) { setTheme({ mode: v }); },
  'shot-on'(v) { shotTarget().on = v === 'true'; },
  'shot-secs'(v) { shotTarget().seconds = Number(v); },
  'shot-expire'(v) { shotTarget().onExpire = v; },
  'voice-enabled'(v) { setVoice({ enabled: v === 'true' }); },
  'pr-discipline'(v) { st.practiceSetup.discipline = v; },
  'pr-innings'(v) { st.practiceSetup.targetInnings = v === '' || v === 'custom' ? null : Number(v); },
  historyFilter(v) { st.historyFilter = v; },
  'stats-discipline'(v) { st.statsQuery.discipline = v; },
  'stats-mode'(v) { st.statsQuery.mode = v; },
};

app.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-do]');
  if (!btn || btn.disabled) return;
  const d = btn.dataset;
  // 홈 버튼: 캐릭터가 걸어가 눌러 준 뒤 실행(걷는 중에 다른 버튼을 누르면 바로 실행)
  if (st.view === 'home' && mascot && (d.do === 'go' || d.do === 'resume') && !btn.dataset.mascotRun) {
    if (mascot.busy) mascot.cancel();
    else if (mascot.pressThen(btn, () => { btn.dataset.mascotRun = '1'; btn.click(); })) return;
  }
  switch (d.do) {
    case 'go': return go(d.to);
    case 'set': SETTERS[d.k]?.(d.v); return render();
    case 'resume':
      // 홈에 나가 있던 동안의 시간은 세지 않고 이번 차례 시간을 처음부터
      if (st.current.shot) { st.current = { ...st.current, shot: freshShot(Date.now()) }; saveCurrent(); }
      return go('board');
    case 'discard-current': return discardCurrent();
    case 'theme-preset': setTheme({ colors: PRESETS[Number(d.i)].slice(1) }); return render();
    // 점수판
    case 'act': return act(d.a);
    case 'undo': return doUndo();
    case 'swap-first': return swapFirst();
    case 'shot-pause': {
      const cfg = st.current?.game.options.shotClock;
      if (!cfg || st.current.shot?.expired) return;
      st.current = { ...st.current, shot: toggleShotPause(st.current.shot, cfg, Date.now()) };
      saveCurrent();
      return paintShot();
    }
    case 'menu':
      st.showMenu = true;
      pauseShotForMenu(true);
      return render();
    case 'close-menu':
      st.showMenu = false;
      pauseShotForMenu(false);
      return render();
    case 'save-game': return saveGame();
    case 'save-again': return saveGame({ again: true });
    case 'voice-quick': setVoice({ enabled: !st.voice.enabled }); toast(`음성 안내를 ${st.voice.enabled ? '켰' : '껐'}습니다.`); return render();
    case 'voice-test': speaker.speak([{ file: 'test' }]); return;
    case 'voice-test-name': {
      const name = st.players.find((p) => !p.hidden)?.name ?? '홍길동';
      speaker.speak([{ tts: `${name} 선수 차례입니다`, fallback: 'turn_1' }]);
      return;
    }
    case 'pr-suggest': st.practiceSetup.targetScore = Number(d.v); return render();
    // 설정
    case 'slot-register': return registerFromSlot(Number(d.i));
    case 'slot-up': {
      const s = st.setup.slots;
      const i = Number(d.i);
      [s[i - 1], s[i]] = [s[i], s[i - 1]];
      return render();
    }
    case 'start-match': return startMatch();
    case 'start-practice': return startPractice();
    // 기록·통계
    case 'open-record': st.recordId = d.id; st.recordBack = 'history'; return go('record');
    case 'delete-record': {
      if (!confirm('이 경기 기록을 삭제할까요? 통계에서도 빠지고 되돌릴 수 없습니다.')) return;
      await db.remove('records', st.recordId);
      st.records = st.records.filter((r) => r.id !== st.recordId);
      return go('history', { replace: true });
    }
    case 'reset': return addReset(d.scope);
    case 'undo-reset': return setResetUndone(d.id, true);
    case 'redo-reset': return setResetUndone(d.id, false);
    case 'tip': { const tip = app.querySelector('#chart-tip'); if (tip) tip.textContent = d.tip; return; }
    // 선수
    case 'add-player': return addPlayer();
    case 'hide-player': await savePlayer({ ...st.players.find((p) => p.id === d.id), hidden: true }); return render();
    case 'unhide-player': await savePlayer({ ...st.players.find((p) => p.id === d.id), hidden: false }); return render();
    case 'delete-player': return deletePlayer(d.id);
    // 보관
    case 'backup': download(`당구점수판-백업-${today()}.json`, JSON.stringify(makeBackup(st), null, 1), 'application/json'); return toast('백업 파일을 저장했습니다.');
    case 'restore': return restoreBackup();
    case 'csv': return download(`당구점수판-기록-${today()}.csv`, recordsToCsv(st.records), 'text/csv;charset=utf-8');
  }
});

// 글자 입력 중에는 화면을 다시 그리지 않습니다(입력 칸이 사라지지 않게).
app.addEventListener('input', (e) => {
  const el = e.target;
  const i = Number(el.dataset.i);
  switch (el.dataset.ch) {
    case 'slot-newname': st.setup.slots[i].newName = el.value; return;
    case 'slot-guestname': st.setup.slots[i].guestName = el.value; return refreshSetupState();
    case 'slot-target': st.setup.slots[i].target = intOrNull(el.value); return refreshSetupState();
    case 'pr-innings': st.practiceSetup.targetInnings = intOrNull(el.value); return;
    case 'voice-volume': {
      setVoice({ volume: Number(el.value) / 100 });
      const label = app.querySelector('#vol-label');
      if (label) label.textContent = `${el.value}%`;
      return;
    }
    case 'pr-score': st.practiceSetup.targetScore = intOrNull(el.value); return;
    case 'theme-color': { // 색을 고르는 동안 바로 보여 줌(저장은 다 고른 뒤 change에서)
      const colors = [...normalizeTheme(st.display).colors];
      colors[i] = el.value;
      setTheme({ colors }, { save: false });
      return;
    }
    case 'shot-secs': {
      shotTarget().seconds = Number(el.value);
      app.querySelectorAll('.chips [data-k="shot-secs"]').forEach((b) => b.classList.toggle('on', b.dataset.v === el.value));
      return;
    }
  }
});

app.addEventListener('change', async (e) => {
  const el = e.target;
  const i = Number(el.dataset.i);
  switch (el.dataset.ch) {
    case 'theme-color': {
      const colors = [...normalizeTheme(st.display).colors];
      colors[i] = el.value;
      setTheme({ colors });
      return render(); // 미리 만든 색 표시(on) 다시 그림
    }
    case 'slot-player': {
      const slot = st.setup.slots[i];
      const v = el.value;
      if (v === '__new') Object.assign(slot, { kind: 'new', playerId: null });
      else if (v === '__guest') Object.assign(slot, { kind: 'guest', playerId: null, target: slot.target ?? defaultTarget(null, st.setup.discipline) });
      else Object.assign(slot, { kind: 'player', playerId: v || null, target: v ? defaultTarget(v, st.setup.discipline) : null });
      render();
      if (v === '__new' || v === '__guest') app.querySelectorAll('.slot')[i]?.querySelector('input[type=text]')?.focus();
      return;
    }
    case 'inningLimit': st.setup.inningLimit = intOrNull(el.value); return render();
    case 'pr-player': st.practiceSetup.playerId = el.value || null; return render();
    case 'include': st.includeAbandoned = el.checked; return;
    case 'reassign': {
      if (!el.value) return;
      const r = st.records.find((x) => x.id === st.recordId);
      const from = r.players[i];
      const to = st.players.find((p) => p.id === el.value);
      if (!confirm(`이 경기의 '${from.name}' 기록을 '${to.name}' 선수로 바꿀까요?`)) { el.value = ''; return; }
      try { await updateRecord(reassignPlayer(r, from.playerId, { id: to.id, name: to.name })); } catch (err) { toast(err.message); }
      return;
    }
    case 'record-include': {
      const r = st.records.find((x) => x.id === st.recordId);
      return updateRecord({ ...r, includeInStats: el.checked });
    }
    case 'stats-player': st.statsQuery.playerId = el.value; return render();
    case 'pl-name': {
      const p = st.players.find((x) => x.id === el.dataset.id);
      const name = normName(el.value);
      const dup = findByName(st.players, name);
      if (!name || (dup && dup.id !== p.id)) { toast(name ? `이미 '${name}' 선수가 있습니다.` : '이름을 비울 수 없습니다.'); el.value = p.name; return; }
      await savePlayer({ ...p, name });
      return toast('이름을 바꿨습니다. 지난 기록의 이름은 그대로 둡니다.');
    }
    case 'pl-3c':
    case 'pl-4b': {
      const p = st.players.find((x) => x.id === el.dataset.id);
      const disc = el.dataset.ch.slice(3);
      const targets = cleanTargets({ ...p.targets, [disc]: el.value });
      el.value = targets[disc];
      return savePlayer({ ...p, targets });
    }
    case 'show-hidden': st.showHiddenPlayers = el.checked; return render();
    case 'voice-flag': setVoice({ [el.dataset.k]: el.checked }); return render();
    case 'voice-tts': setVoice({ ttsVoice: el.value || null }); return;
    case 'mascot-flag':
      st.mascot = { ...st.mascot, [el.dataset.k]: el.checked };
      mascot?.setPrefs(st.mascot);
      db.setMeta('mascot', st.mascot).catch(() => {});
      return render();
    case 'lock-landscape':
      st.display = { ...st.display, lockLandscape: el.checked };
      db.setMeta('display', st.display).catch(() => {});
      return;
    case 'voice-volume': speaker.speak([{ file: 'test' }]); return; // 음량을 바꾸면 바로 들려 줌
  }
});

// 블루투스 키보드·리모컨용 단축키 (스페이스 +1, 2 +2, - 이번 차례 -1, Enter 차례, Backspace 되돌리기)
document.addEventListener('keydown', (e) => {
  if (st.view !== 'board' || !st.current || st.showMenu) return;
  if (e.repeat) return; // 키를 누르고 있어도 한 번만
  if (e.target.closest?.('input, select, textarea')) return;
  if (e.key === 'Backspace') { e.preventDefault(); return doUndo(); }
  if (e.key === 's' || e.key === 'S') { e.preventDefault(); return swapFirst(); }
  const map = { ' ': ACTIONS.SCORE, 1: ACTIONS.SCORE, 2: ACTIONS.SCORE2, '-': ACTIONS.MINUS, Enter: ACTIONS.TURN };
  const action = map[e.key];
  if (!action) return;
  e.preventDefault();
  const s = computeState(st.current.game);
  if (s.over) return;
  act(action === ACTIONS.SCORE && s.players[s.current]?.finishing ? ACTIONS.FINISH : action);
});

// ── 경기 시간·이닝 제한시간 ───────────
// 점수판 시계를 자주 고침(화면 전체를 다시 그리지 않고 글자·다이얼만)
function paintShot() {
  const cfg = st.current?.game.options.shotClock;
  if (!cfg) return;
  const over = computeState(st.current.game).over;
  for (const el of app.querySelectorAll('.shot')) V.paintShotDial(el, st.current.shot, cfg, Date.now(), over);
}
setInterval(() => {
  if (!st.current) return;
  const cfg = st.current.game.options.shotClock;
  // 시간이 끝났는지는 점수판을 보고 있을 때만 셈(홈에 나가 있는 동안 자동으로 차례가 넘어가지 않게)
  if (cfg && st.view === 'board' && !st.showMenu && !computeState(st.current.game).over) {
    const tick = tickShot(st.current.shot, cfg, Date.now());
    const { shot, event } = tick;
    if (event) {
      st.current = { ...st.current, shot };
      saveCurrent();
      const sayShot = st.voice.enabled && st.voice.shot;
      if (event === 'warn') {
        if (sayShot) speaker.speak([{ file: `shot_${tick.seconds}` }]);
        if (tick.seconds === 10) mascot?.react('nervous');
      } else if (cfg.onExpire === 'auto') {
        return act(ACTIONS.TURN, sayShot ? [{ file: 'shot_over' }] : []);
      } else {
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        if (sayShot) speaker.speak([{ file: 'shot_over' }]);
        mascot?.react('surprise');
      }
    }
  }
  if (st.view !== 'board') return;
  const el = app.querySelector('#game-clock');
  const secs = V.gameSeconds(st.current);
  if (el && secs !== null) el.textContent = V.fmtClock(secs);
  paintShot();
}, 250);

// ── 화면 방향 ─────────────────────────
// 안드로이드에 설치한 앱에서는 점수판을 가로로 고정합니다. 아이폰·일반 브라우저 탭은 지원하지 않아 그냥 넘어갑니다.
function setOrientation(board) {
  const o = screen.orientation;
  if (!o?.lock) return;
  if (board && st.display.lockLandscape) o.lock('landscape').catch(() => {});
  else try { o.unlock(); } catch { /* 지원 안 함 */ }
}

// ── 음성 ─────────────────────────────
function setVoice(patch) {
  st.voice = { ...st.voice, ...patch };
  speaker.configure(st.voice);
  db.setMeta('voice', st.voice).catch(() => toast('음성 설정을 저장하지 못했습니다.'));
}
// 휴대폰은 화면을 한 번 누른 뒤에야 소리를 낼 수 있어서, 첫 터치 때 소리 장치를 준비하고 자주 쓰는 파일을 미리 읽음
let unlocked = false;
document.addEventListener('pointerdown', () => {
  speaker.unlock();
  if (unlocked) return;
  unlocked = true;
  const keys = ['undo', 'next_inning', 'finishing', 'test', 'shot_20', 'shot_10', 'shot_over'];
  for (let n = 1; n <= 15; n++) keys.push(`run_${n}`);
  for (let n = 1; n <= 30; n++) keys.push(`left_${n}`);
  for (let k = 1; k <= 4; k++) keys.push(`turn_${k}`);
  speaker.preload(keys);
}, { capture: true });
if ('speechSynthesis' in window) {
  speechSynthesis.addEventListener?.('voiceschanged', () => { if (st.view === 'settings') render(); });
}

// ── 시작 ─────────────────────────────
async function init() {
  try {
    const [players, records, resets, current, practiceSetup, voice, display, shotPrefs, mascotPrefs, matchSetup] = await Promise.all([db.getAll('players'), db.getAll('records'), db.getAll('resets'), db.getMeta('current'), db.getMeta('practiceSetup'), db.getMeta('voice'), db.getMeta('display'), db.getMeta('shotPrefs'), db.getMeta('mascot'), db.getMeta('matchSetup')]);
    Object.assign(st, { players, records, resets, current });
    st.voice = { ...DEFAULT_VOICE, ...(voice ?? {}) };
    st.display = { ...st.display, ...(display ?? {}) };
    applyTheme();
    st.shotPrefs = { ...st.shotPrefs, ...(shotPrefs ?? {}) };
    st.mascot = { ...st.mascot, ...(mascotPrefs ?? {}) };
    speaker.configure(st.voice);
    if (practiceSetup) {
      const alive = players.some((p) => p.id === practiceSetup.playerId && !p.hidden);
      st.practiceSetup = { ...practiceSetup, playerId: alive ? practiceSetup.playerId : null };
    }
    if (matchSetup?.slots?.length) {
      // 지난 경기 설정 불러오기. 숨기거나 지운 선수는 빈칸으로
      const alive = (id) => players.some((p) => p.id === id && !p.hidden);
      st.setup = { ...freshSetup(), ...matchSetup, slots: matchSetup.slots.map((s) => (alive(s.playerId) ? { ...emptySlot(), playerId: s.playerId, target: s.target } : emptySlot())) };
    }
  } catch {
    app.innerHTML = '<div class="empty">이 브라우저에서는 기록을 저장할 수 없습니다. 사생활 보호(시크릿) 모드라면 일반 창으로 열어 주세요.</div>';
    return;
  }
  requestPersistence();
  st.view = 'home';
  history.replaceState({ view: 'home' }, '');
  render();
  import('./mascot.js')
    .then((m) => { mascot = m.createMascot(); mascot?.setPrefs(st.mascot); syncMascot(); })
    .catch(() => { /* 캐릭터 없이 동작 */ });
}
init();

// 오프라인 저장(서비스 워커) 등록. 이 PC 미리보기(localhost)에서는 파일을 고칠 때 헷갈리지 않게 끔(?sw=1이면 켬).
const devHost = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('sw=1');
if ('serviceWorker' in navigator && !devHost) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
