// 소리 내기: SunHi 음성 파일(audio/*.mp3)을 재생하고, 선수 이름이 든 문장만 휴대폰 음성으로 읽습니다.
// 새 안내가 오면 하던 안내는 끊습니다(빠르게 연속 득점할 때 지금 숫자만 들리도록).
import { DEFAULT_VOICE } from '../voice.js';

let settings = { ...DEFAULT_VOICE };
let ctx = null;
let gain = null;
let current = null; // 재생 중인 소리
let token = 0; // 안내 차례 번호(새 안내가 오면 이전 안내를 멈추는 데 씀)
const buffers = new Map();

export function configure(v) {
  settings = { ...DEFAULT_VOICE, ...v };
  if (gain) gain.gain.value = settings.volume;
}

/** 휴대폰 브라우저는 사용자가 화면을 누른 뒤에만 소리를 낼 수 있어서, 첫 터치 때 준비합니다. */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    gain = ctx.createGain();
    gain.gain.value = settings.volume;
    // 음량을 1보다 키워도 소리가 깨지지 않게 압축기를 거침
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -6;
    comp.ratio.value = 12;
    gain.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function load(key) {
  if (!buffers.has(key)) {
    const p = fetch(`audio/${key}.mp3`)
      .then((r) => {
        if (!r.ok) throw new Error(key);
        return r.arrayBuffer();
      })
      .then((b) => ctx.decodeAudioData(b))
      .catch((err) => {
        buffers.delete(key);
        throw err;
      });
    buffers.set(key, p);
  }
  return buffers.get(key);
}

/** 자주 쓰는 파일을 미리 읽어 두기(첫 안내가 늦지 않게) */
export function preload(keys) {
  if (!ctx) return;
  for (const k of keys) load(k).catch(() => {});
}

export function stop() {
  token += 1;
  try { current?.stop(); } catch { /* 이미 끝남 */ }
  current = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/** 안내 목록을 차례로 말합니다. [{file}] 또는 [{tts, fallback}] */
export function speak(items) {
  if (!items?.length) return;
  stop();
  unlock();
  const my = token;
  (async () => {
    for (const it of items) {
      if (my !== token) return;
      if (it.tts && (await sayTts(it.tts, my))) continue;
      await playFile(it.file ?? it.fallback, my);
    }
  })();
}

async function playFile(key, my) {
  if (!ctx) return;
  let buf;
  try {
    buf = await load(key);
  } catch {
    return; // 파일이 없으면 조용히 넘어감
  }
  if (my !== token) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(gain);
  current = src;
  await new Promise((res) => {
    src.onended = res;
    src.start();
  });
}

// ── 휴대폰 음성(선수 이름) ─────────────
export function koreanVoices() {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis
    .getVoices()
    .filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ko'))
    .sort((a, b) => Number(b.localService) - Number(a.localService));
}

function pickVoice() {
  const list = koreanVoices();
  if (settings.ttsVoice) {
    const chosen = list.find((v) => v.name === settings.ttsVoice);
    if (chosen) return chosen;
  }
  // 기기 안에서 읽는 음성 우선(이름을 인터넷으로 보내지 않음), 여성 음성 이름 우선
  const female = /female|여성|여자|sunhi|heami|yuna|sora|jimin|seoyeon/i;
  return list.find((v) => v.localService && female.test(v.name)) ?? list.find((v) => v.localService) ?? null;
}

/** 휴대폰 음성으로 읽기. 성공하면 true, 음성이 없거나 실패하면 false(→ 파일로 대신) */
function sayTts(text, my) {
  if (!('speechSynthesis' in window)) return Promise.resolve(false);
  const voice = pickVoice();
  if (!voice) return Promise.resolve(false);
  return new Promise((res) => {
    let started = false;
    let done = false;
    let timer2 = null;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(timer2);
      res(ok);
    };
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR';
    u.voice = voice;
    u.volume = Math.min(1, settings.volume);
    u.onstart = () => { started = true; };
    u.onend = () => finish(true);
    u.onerror = () => finish(my !== token); // 새 안내로 끊긴 것은 실패가 아님
    // 일부 휴대폰은 끝났다는 신호를 안 주므로 시간 제한
    // 2.5초 안에 읽기 시작을 못 하면 실패로 보고 파일로 대신, 시작했으면 최대 8초 더 기다림
    const timer = setTimeout(() => {
      if (!started) {
        finish(false);
        speechSynthesis.cancel(); // 늦게 시작해서 파일 안내와 겹치지 않게
      }
      else timer2 = setTimeout(() => finish(true), 8000);
    }, 2500);
    speechSynthesis.speak(u);
  });
}

if ('speechSynthesis' in window) speechSynthesis.getVoices(); // 음성 목록 미리 불러오기
