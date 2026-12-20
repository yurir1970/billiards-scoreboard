// 캐릭터 '큐볼이': 흰 공(수구)을 닮은 3D 캐릭터. 화면 위 투명한 캔버스에 그립니다.
// - 홈: 제목 옆에 서 있다가 3~5초마다 대기 동작 5가지(손 흔들기·꾸벅 인사·깡충 점프·두리번·큐 치는 시늉)를 무작위로.
//        버튼을 누르면 그 버튼까지 걸어가 손으로 눌러 준 뒤 실행(설정에서 끌 수 있음).
// - 점수판: 지금 차례 선수 칸 위에 서 있다가 차례가 바뀌면 옆 칸으로 깡충. 득점·−1·되돌리기·시간 안내에 맞춰 동작.
// 3D 그리기는 three.js(vendor/, MIT 라이선스)를 씁니다. 그릴 수 없는 기기에서는 조용히 꺼집니다.
import * as THREE from '../../vendor/three.module.min.js';

const HEIGHT = 1.82; // 발바닥~안테나 끝(3D 단위)
const IDLE = ['wave', 'bow', 'jump', 'look', 'cue'];

const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
const bell = (p) => Math.sin(Math.PI * Math.min(1, Math.max(0, p)));
const env = (p, a, b) => (p < a ? ease(p / a) : p > b ? ease((1 - p) / (1 - b)) : 1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createMascot() {
  // ── 3D 장면 ──
  const canvas = document.createElement('canvas');
  canvas.className = 'mascot-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    return null; // 3D를 못 그리는 기기
  }
  document.body.appendChild(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 8000);
  camera.position.set(0, 0, 4000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7082, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(-0.7, 1.1, 1.5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffa77f, 1.1); rim.position.set(1.3, 0.5, -0.6); scene.add(rim);

  // 짙은 남색 테두리: 표면을 바깥으로 조금 부풀린 뒷면을 그림
  const outlineMat = new THREE.ShaderMaterial({
    uniforms: { px: { value: 2.6 }, color: { value: new THREE.Color(0x1c2442) } },
    vertexShader: 'uniform float px; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); mv.xyz += n * px; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }',
    side: THREE.BackSide,
  });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xff7a4d, roughness: 0.45 });
  const blackGloss = new THREE.MeshStandardMaterial({ color: 0x0d0f14, roughness: 0.18 });
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const blush = new THREE.MeshBasicMaterial({ color: 0xffa58a, transparent: true, opacity: 0.75 });
  const wood = new THREE.MeshStandardMaterial({ color: 0xc98d52, roughness: 0.5 });
  const red = new THREE.MeshStandardMaterial({ color: 0xe8483a, roughness: 0.3 });
  const part = (parent, geo, mat, outline = true) => {
    const m = new THREE.Mesh(geo, mat);
    parent.add(m);
    if (outline) m.add(new THREE.Mesh(geo, outlineMat));
    return m;
  };

  const R = (() => {
    const root = new THREE.Group();
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    shadow.position.z = -3; root.add(shadow);
    const tilt = new THREE.Group(); tilt.rotation.x = 0.16; root.add(tilt);
    const yaw = new THREE.Group(); tilt.add(yaw);
    const hop = new THREE.Group(); yaw.add(hop);
    const body = new THREE.Group(); body.position.y = 0.3; hop.add(body);
    // 몸통: 아래가 넓고 위가 둥근 물방울 모양
    const prof = [[0.001, 0], [0.3, 0.02], [0.48, 0.08], [0.58, 0.18], [0.64, 0.32], [0.66, 0.48], [0.64, 0.66], [0.58, 0.84], [0.48, 1.0], [0.34, 1.12], [0.18, 1.2], [0.001, 1.24]];
    const pts = new THREE.SplineCurve(prof.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(44);
    part(body, new THREE.LatheGeometry(pts, 56), white).scale.z = 0.9;
    // 안테나: 오렌지 공
    const ant = new THREE.Group(); ant.position.set(0.04, 1.2, 0); body.add(ant);
    part(ant, new THREE.CylinderGeometry(0.035, 0.05, 0.2, 12), white).position.y = 0.09;
    part(ant, new THREE.SphereGeometry(0.11, 24, 18), orange).position.y = 0.24;
    // 눈·볼터치
    const eyes = new THREE.Group(); eyes.position.set(0, 0.72, 0); body.add(eyes);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), blackGloss);
      e.scale.set(0.072, 0.115, 0.05); e.position.set(0.2 * s, 0, 0.52); e.rotation.y = 0.35 * s; eyes.add(e);
      const h = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), shine);
      h.scale.set(0.022, 0.03, 0.01); h.position.set(0.2 * s - 0.022, 0.045, 0.575); eyes.add(h);
      const c = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), blush);
      c.scale.set(0.085, 0.045, 0.02); c.position.set(0.36 * s, 0.58, 0.49); c.rotation.y = 0.55 * s; body.add(c);
    }
    const arms = [];
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(0.55 * s, 0.6, 0.06); body.add(piv);
      part(piv, new THREE.CapsuleGeometry(0.11, 0.16, 6, 14), white).position.y = -0.17;
      part(piv, new THREE.SphereGeometry(0.15, 22, 16), white).position.y = -0.34;
      arms.push(piv);
    }
    const legs = [];
    for (const s of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(0.24 * s, 0.3, 0.02); hop.add(piv);
      part(piv, new THREE.CapsuleGeometry(0.12, 0.08, 6, 12), white).position.y = -0.1;
      const f = part(piv, new THREE.SphereGeometry(0.15, 20, 14), white); f.scale.set(1, 0.72, 1.3); f.position.set(0, -0.2, 0.05);
      legs.push(piv);
    }
    // 소품: 큐와 빨간 공
    const cue = new THREE.Group(); hop.add(cue);
    const stick = new THREE.Group(); cue.add(stick);
    part(stick, new THREE.CylinderGeometry(0.022, 0.045, 1.7, 14), wood).position.y = -0.85;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 12), shine); tip.position.y = 0.02; stick.add(tip);
    const tball = part(hop, new THREE.SphereGeometry(0.12, 22, 16), red);
    scene.add(root);
    return { root, shadow, yaw, hop, body, ant, eyes, armA: arms[0], armB: arms[1], legA: legs[0], legB: legs[1], cue, stick, tball };
  })();

  // ── 말풍선·효과 ──
  const bubble = document.createElement('div');
  bubble.className = 'mascot-bubble';
  bubble.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bubble);
  let bubbleTimer;

  // ── 상태 ──
  const C = {
    x: -999, y: -999, S: 50, yawT: 0, move: null, act: null, lastIdle: '', nextIdle: Infinity, nextBlink: 1.5, blinkT: -1,
    prefs: { on: true, talk: true, walk: true }, mode: 'hidden', stage: null, board: null, busy: null, sleeping: false, lastInput: 0,
  };
  let W = 0, H = 0, now = 0;

  function setSize(px) { C.S = px / HEIGHT; R.root.scale.setScalar(C.S); outlineMat.uniforms.px.value = clamp(px / 55, 1.4, 3); }
  const place = (x, y) => { C.x = x; C.y = y; };
  const face = (v) => { C.yawT = v; };
  function say(text, ms = 1300) {
    if (!C.prefs.talk || !C.prefs.on || C.mode === 'hidden') return;
    bubble.textContent = text; bubble.classList.add('on');
    clearTimeout(bubbleTimer); if (ms !== Infinity) bubbleTimer = setTimeout(() => bubble.classList.remove('on'), ms);
  }
  function hush() { clearTimeout(bubbleTimer); bubble.classList.remove('on'); }
  function floater(text) {
    const el = document.createElement('div'); el.className = 'mascot-floater'; el.textContent = text;
    el.style.left = C.x + 'px'; el.style.top = (C.y - HEIGHT * C.S * 0.6) + 'px'; document.body.appendChild(el);
    el.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-140%) scale(1.1)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,-260%) scale(1)', opacity: 0 }], { duration: 900, easing: 'ease-out' }).onfinish = () => el.remove();
  }
  function confetti() {
    const cols = ['#ff7a4d', '#ff9a68', '#ffffff', '#ffd166', '#ff5233'];
    for (let i = 0; i < 46; i++) {
      const el = document.createElement('div'); el.className = 'mascot-confetti';
      el.style.background = cols[i % cols.length]; el.style.left = C.x + 'px'; el.style.top = (C.y - C.S) + 'px';
      document.body.appendChild(el);
      const ang = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
      const dx = Math.cos(ang) * sp, dy = -Math.abs(Math.sin(ang)) * sp - 60;
      el.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.35 }, { transform: `translate(${dx * 1.4}px,${dy + 260}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }], { duration: 1400 + Math.random() * 600, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => el.remove();
    }
  }
  function squash(h) { if (h < 0.18) { const k = 1 - h / 0.18; R.body.scale.y *= 1 - 0.12 * k; R.body.scale.x *= 1 + 0.07 * k; R.body.scale.z *= 1 + 0.07 * k; } }

  // ── 동작: dur(초), say(말풍선), f(진행률 p, 경과 t, 옵션 o) ──
  const ACT = {
    wave: { dur: 2.2, say: '안녕하세요!', f(p, t) { face(0); const e = env(p, 0.15, 0.85); R.armB.rotation.z = 0.3 + e * (2.35 + 0.4 * Math.sin(t * 13)); R.armA.rotation.z = -0.3 - 0.15 * e; R.body.rotation.z = -0.08 * e; } },
    bow: { dur: 1.9, say: '반가워요', f(p) { face(0); const e = bell(p); R.body.rotation.x = 0.6 * e; R.armA.rotation.set(-0.6 * e, 0, -0.15); R.armB.rotation.set(-0.6 * e, 0, 0.15); if (e > 0.7) R.eyes.scale.y = 0.15; } },
    jump: { dur: 1.5, say: '신난다!', f(p) { face(0); const k = (p * 2) % 1, h = Math.sin(Math.PI * k); R.hop.position.y = 0.42 * h; const e = env(p, 0.1, 0.9); R.armA.rotation.z = -0.3 - 2.4 * e; R.armB.rotation.z = 0.3 + 2.4 * e; squash(h); } },
    look: { dur: 2.6, say: '어디 보자…', f(p) { const y = p < 0.3 ? -0.95 * ease(p / 0.3) : p < 0.7 ? -0.95 + 1.9 * ease((p - 0.3) / 0.4) : 0.95 * (1 - ease((p - 0.7) / 0.3)); face(y); R.body.rotation.z = 0.06 * Math.sin(p * Math.PI * 4); R.armA.rotation.z = -0.15; } },
    cue: { dur: 3.8, f(p, t, o) {
      face(1.05); R.cue.visible = true; R.tball.visible = true;
      const lean = env(p, 0.12, 0.85);
      R.body.rotation.x = 0.32 * lean;
      R.armA.rotation.set(-1.15 * lean, 0, -0.05); R.armB.rotation.set(-1.0 * lean, 0, 0.1);
      let s = 0;
      if (p < 0.55) s = 0.13 * Math.sin((p / 0.55) * Math.PI * 4);
      else if (p < 0.68) s = -0.26 * ease((p - 0.55) / 0.13);
      else if (p < 0.72) s = -0.26 + 0.52 * ((p - 0.68) / 0.04);
      else s = 0.26;
      R.cue.position.set(0.05, 0.6, 0.3); R.cue.rotation.set(Math.PI / 2 + 0.3, 0, 0); R.stick.position.y = s + 0.6;
      const roll = Math.max(0, p - 0.72);
      R.tball.position.set(0, 0.12, 1.25 + roll * 7); R.tball.rotation.x = roll * 40;
      if (p > 0.82) R.hop.position.y = 0.2 * bell((p - 0.82) / 0.18);
      if (p > 0.75 && !o.said) { o.said = true; say('나이스 샷!', 1200); }
    } },
    press: { dur: 0.95, f(p, t, o) {
      face(1.15 * o.dir);
      const front = o.dir > 0 ? R.armA : R.armB;
      const e = p < 0.35 ? ease(p / 0.35) : p < 0.6 ? 1 : ease((1 - p) / 0.4);
      front.rotation.x = -1.55 * e; front.rotation.z = 0;
      R.body.rotation.x = 0.12 * e;
      if (p > 0.4 && !o.hit) { o.hit = true; o.onHit?.(); }
      if (p > 0.7) R.hop.position.y = 0.12 * bell((p - 0.7) / 0.3);
    } },
    fist: { dur: 0.9, f(p) { face(0); const e = bell(p); R.armB.rotation.z = 0.3 + 2.1 * e; R.armB.rotation.x = -0.4 * e; R.hop.position.y = 0.14 * e; squash(e); } },
    spin: { dur: 1.2, f(p) { face(0); const h = bell(p); R.hop.position.y = 0.55 * h; R.hop.rotation.y = Math.PI * 2 * ease(p); R.armA.rotation.z = -0.3 - 2.3 * h; R.armB.rotation.z = 0.3 + 2.3 * h; squash(h); } },
    scratch: { dur: 1.6, say: '앗, 실수!', f(p, t) { face(0.25); const e = env(p, 0.2, 0.8); R.armB.rotation.z = 0.3 + 2.25 * e; R.armB.rotation.x = -0.55 * e + 0.18 * Math.sin(t * 20) * e; R.body.rotation.z = 0.15 * e; R.eyes.scale.y = 1 - 0.3 * e; } },
    rewind: { dur: 0.7, f(p) { R.hop.rotation.y = -Math.PI * 2 * ease(p); R.hop.position.y = 0.1 * bell(p); } },
    nervous: { dur: 2.4, say: '서둘러요!', f(p, t) { const e = env(p, 0.1, 0.9); face(0.45 * e); R.legB.rotation.x = -0.4 * Math.abs(Math.sin(t * 13)) * e; R.armA.rotation.set(-1.25 * e, 0, -0.3); R.body.rotation.z = 0.04 * Math.sin(t * 13) * e; R.eyes.position.x = 0.05 * e; } },
    surprise: { dur: 1.4, say: '시간 초과!', f(p) { face(0); const j = p < 0.4 ? bell(p / 0.4) : 0; R.hop.position.y = 0.35 * j; const e = env(p, 0.08, 0.8); R.armA.rotation.z = -0.3 - 1.9 * e; R.armB.rotation.z = 0.3 + 1.9 * e; R.eyes.scale.set(1 + 0.45 * e, 1 + 0.45 * e, 1); R.body.scale.y *= 1 + 0.07 * e; } },
    celebrate: { dur: 2.8, f(p, t, o) {
      if (!o.fx) { o.fx = true; confetti(); }
      face(0); const w = Math.sin(p * Math.PI * 6);
      R.hop.position.y = 0.22 * Math.abs(w); R.body.rotation.z = 0.18 * w;
      R.armA.rotation.z = -0.3 - 2.4 * Math.max(0, w); R.armB.rotation.z = 0.3 + 2.4 * Math.max(0, -w);
      if (p > 0.55 && p < 0.8) R.hop.rotation.y = Math.PI * 2 * ease((p - 0.55) / 0.25);
    } },
    sleep: { dur: Infinity, f(p, t) { face(0.15); R.eyes.scale.y = 0.08; R.body.rotation.x = 0.14; R.body.rotation.z = 0.05 * Math.sin(t * 1.2); R.body.scale.y *= 1 + 0.03 * Math.sin(t * 1.6); R.armA.rotation.z = -0.12; R.armB.rotation.z = 0.12; R.ant.rotation.z = 0.5; } },
    giggle: { dur: 1.3, say: '간지러워요!', f(p, t) { face(0); const e = env(p, 0.1, 0.8); R.body.rotation.z = 0.16 * Math.sin(t * 26) * e; R.eyes.scale.y = 1 - 0.75 * e; R.armA.rotation.z = -0.3 - 0.9 * e; R.armB.rotation.z = 0.3 + 0.9 * e; R.hop.position.y = 0.08 * Math.abs(Math.sin(t * 13)) * e; } },
    point: { dur: 1.3, f(p, t) { face(0); const e = env(p, 0.15, 0.8); R.armB.rotation.z = 0.3 + 2.3 * e + 0.25 * Math.sin(t * 12) * e; } },
  };
  // 승리는 main.js가 화면 전체 불꽃놀이를 띄우므로 색종이 없이 춤만
  ACT.win = { ...ACT.celebrate, dur: 3.2, f(p, t, o) { o.fx = true; ACT.celebrate.f(p, t, o); } };

  function play(name, opts = {}) {
    return new Promise((res) => {
      if (C.act) C.act.res();
      if (name !== 'sleep') C.sleeping = false;
      const def = ACT[name];
      C.act = { name, def, t0: now, o: { ...opts }, res };
      const text = opts.text ?? def.say;
      if (text && !opts.quiet) say(text, Math.min(1600, def.dur * 900));
    });
  }
  function stopAct() { if (C.act) { const r = C.act.res; C.act = null; r(); } }
  function moveTo(type, x, y) {
    return new Promise((res) => {
      const d = Math.hypot(x - C.x, y - C.y);
      if (d < 2) { place(x, y); return res(); }
      C.move = type === 'walk'
        ? { type, fx: C.x, fy: C.y, tx: x, ty: y, t0: now, dur: clamp(d / 560, 0.35, 1.3), res }
        : { type, fx: C.x, fy: C.y, tx: x, ty: y, t0: now, dur: clamp(0.45 + d / 1800, 0.5, 0.9), arc: Math.max(8, Math.min(C.S * 0.7 + d * 0.18, Math.min(C.y, y) - HEIGHT * C.S - 2)), res };
    });
  }
  function finishMove() { if (C.move) { const m = C.move; C.move = null; place(m.tx, m.ty); m.res(); } }
  const scheduleIdle = (d) => { C.nextIdle = now + (d ?? 3 + Math.random() * 2); };

  // ── 자리 계산 ──
  function homeSpot() {
    const r = C.stage?.isConnected ? C.stage.getBoundingClientRect() : null;
    if (!r) return null;
    return { x: r.left + r.width / 2, y: r.bottom - 4, px: clamp(r.height * 0.95, 60, 130) };
  }
  // 점수판: 지금 차례 선수 칸 위 모서리. 위 줄(배지·이닝·경기 시간·메뉴)과 겹치지 않는 자리를 고름.
  function boardSpot() {
    const b = C.board; if (!b) return null;
    const cards = b.app.querySelectorAll('.players .player');
    const el = cards[b.cur]; if (!el) return null;
    const r = el.getBoundingClientRect();
    const portrait = H > W;
    const px = C.S * HEIGHT;
    // 세로 2명 이하: 칸 왼쪽(테두리에서 24px)
    // 세로 3~4명: 이름 아래 빈칸(테두리에서 조금 띄움), 발은 기록 줄 바로 위
    if (portrait && b.n >= 3) {
      const g = gapRect(el);
      if (g) return { x: g.left + 14 + px * 0.4, y: g.bottom - 2 };
    }
    if (portrait) return b.n >= 3 ? { x: r.left + r.width * 0.46, y: r.bottom - 6 } : { x: r.left + px * 0.5 + 24, y: r.top + r.height * 0.62 };
    const half = px * 0.32 + 10;
    const inner2 = b.n === 2 && cards.length === 2;
    const cands = inner2
      ? [b.cur === 0 ? r.right - half : r.left + half]
      : [r.right - half, r.left + half, r.left + r.width / 2, r.left + r.width * 0.3, r.left + r.width * 0.7];
    const busy = [...b.app.querySelectorAll('.topbar > :not(.spacer)')].map((x) => x.getBoundingClientRect()).filter((q) => q.width > 0);
    const hits = (x) => busy.some((q) => x + px * 0.38 > q.left && x - px * 0.38 < q.right && r.top - px < q.bottom);
    const x = cands.find((c) => !hits(c));
    if (x !== undefined || inner2) return { x: x ?? cands[0], y: r.top + 3 }; // 2명은 늘 두 칸 안쪽 위 모서리
    // 칸이 좁아(가로 4명 등) 칸 위쪽이 모두 위 줄 글자와 겹치면: 칸 안 이름 줄 오른쪽 끝에 섬
    const h = el.querySelector('.player-head')?.getBoundingClientRect();
    return h ? { x: r.right - 12 - px * 0.4, y: h.bottom + 2 } : { x: cands[0], y: r.top + 3 };
  }
  // 세로 3~4명 칸의 '이름 아래 빈칸'(이름 줄 아래 ~ 기록 줄 위)
  function gapRect(el) {
    const h = el?.querySelector('.player-head')?.getBoundingClientRect();
    const s = el?.querySelector('.player-stats')?.getBoundingClientRect();
    if (!h || !s || s.top - h.bottom < 10) return null;
    return { left: h.left, right: s.right, top: h.bottom, bottom: s.top, height: s.top - h.bottom };
  }
  function boardPx() {
    const b = C.board; const first = b?.app.querySelector('.players .player');
    const room = first ? first.getBoundingClientRect().top - 4 : 60;
    if (H > W && b?.n >= 3) {
      const g = gapRect(first); // 빈칸 높이에 맞춰 캐릭터 크기를 자동으로 줄임
      return g ? clamp(g.height * 0.95, 26, 66) : clamp(first ? first.getBoundingClientRect().height * 0.5 : 50, 30, 70);
    }
    if (H > W) return clamp(W * 0.17, 54, 86);
    return clamp(Math.min(H * 0.14, room), 40, 84);
  }

  // ── 매 프레임 ──
  function resetPose() {
    R.armA.rotation.set(0, 0, -0.3); R.armB.rotation.set(0, 0, 0.3);
    R.legA.rotation.set(0, 0, 0); R.legB.rotation.set(0, 0, 0);
    R.body.rotation.set(0, 0, 0); R.body.scale.set(1, 1, 1);
    R.hop.position.set(0, 0, 0); R.hop.rotation.set(0, 0, 0);
    R.eyes.scale.set(1, 1, 1); R.eyes.position.set(0, 0.72, 0);
    R.cue.visible = false; R.tball.visible = false; R.ant.rotation.set(0, 0, 0.12);
  }
  function frame(dt) {
    // 자리 따라가기(화면이 다시 그려지거나 스크롤돼도 제자리에)
    if (!C.move && !C.busy) {
      const s = C.mode === 'home' ? homeSpot() : C.mode === 'board' ? boardSpot() : null;
      if (s) place(s.x, s.y);
    }
    resetPose();
    const br = Math.sin(now * 2.3);
    R.body.scale.y = 1 + 0.018 * br; R.body.scale.x = R.body.scale.z = 1 - 0.008 * br;
    if (C.move) {
      const m = C.move, p = Math.min(1, (now - m.t0) / m.dur);
      const dx = m.tx - m.fx;
      face(Math.abs(dx) > 8 ? (dx > 0 ? 1.15 : -1.15) : 0);
      if (m.type === 'walk') {
        place(m.fx + (m.tx - m.fx) * p, m.fy + (m.ty - m.fy) * p);
        const ph = (now - m.t0) * 15;
        R.legA.rotation.x = 0.75 * Math.sin(ph); R.legB.rotation.x = -0.75 * Math.sin(ph);
        R.armA.rotation.x = -0.6 * Math.sin(ph); R.armB.rotation.x = 0.6 * Math.sin(ph);
        R.hop.position.y = 0.07 * Math.abs(Math.sin(ph)); R.body.rotation.z = 0.05 * Math.sin(ph);
      } else {
        const k = ease(p);
        place(m.fx + (m.tx - m.fx) * k, m.fy + (m.ty - m.fy) * k);
        R.hop.position.y = (m.arc * bell(p)) / C.S;
        R.armA.rotation.z = -0.3 - 2.2 * bell(p); R.armB.rotation.z = 0.3 + 2.2 * bell(p);
        R.legA.rotation.x = 0.4 * bell(p); R.legB.rotation.x = -0.3 * bell(p);
      }
      if (p >= 1) { C.move = null; place(m.tx, m.ty); m.res(); }
    }
    if (C.act) {
      const a = C.act, lt = now - a.t0, p = Math.min(1, lt / a.def.dur);
      a.def.f(p, lt, a.o);
      if (p >= 1) { C.act = null; a.res(); }
    }
    if (now > C.nextBlink) { C.blinkT = now; C.nextBlink = now + 2.2 + Math.random() * 3; }
    if (now - C.blinkT < 0.13 && !C.sleeping) R.eyes.scale.y *= 0.12;
    const moving = C.move || (C.act && C.act.name !== 'sleep');
    R.ant.rotation.z += (moving ? 0.22 : 0.06) * Math.sin(now * (moving ? 11 : 2.5));
    R.yaw.rotation.y += (C.yawT - R.yaw.rotation.y) * Math.min(1, dt * 9);
    R.root.position.set(C.x - W / 2, H / 2 - C.y, 0);
    const lift = R.hop.position.y, sh = 1 - Math.min(0.5, lift * 0.6);
    R.shadow.scale.set(0.62 * sh, 0.12 * sh, 1);
    // 말풍선: 위에 자리가 없으면 옆에(2명 가로 화면은 바깥쪽으로)
    const topY = C.y - (HEIGHT + 0.08 + lift) * C.S;
    const side = topY < 40;
    const out2 = C.mode === 'board' && C.board?.n === 2 && W > H;
    const flip = side && (out2 ? C.x < W / 2 : C.x + 0.42 * HEIGHT * C.S + bubble.offsetWidth > W - 6);
    bubble.classList.toggle('side', side && !flip);
    bubble.classList.toggle('side-l', flip);
    const bw = bubble.offsetWidth / 2 + 6;
    bubble.style.left = (side ? C.x + (flip ? -1 : 1) * 0.42 * HEIGHT * C.S : clamp(C.x, bw, W - bw)) + 'px';
    bubble.style.top = (side ? C.y - (0.62 + lift) * C.S : topY) + 'px';
    if (C.sleeping) bubble.textContent = 'Z z z'.slice(0, 1 + (Math.floor(now * 2) % 5));
  }

  function resize() {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, false);
    Object.assign(camera, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2 });
    camera.updateProjectionMatrix();
    refreshSize();
  }
  function refreshSize() {
    if (C.mode === 'home') { const s = homeSpot(); if (s) setSize(s.px); }
    if (C.mode === 'board') setSize(boardPx());
  }
  addEventListener('resize', resize);
  resize();

  // 30프레임으로 그려 배터리를 아낌. 안 보일 때는 그리지 않음.
  let last = performance.now(), acc = 0, drawn = true;
  renderer.setAnimationLoop(() => {
    const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
    const visible = C.prefs.on && C.mode !== 'hidden';
    if (!visible) { if (drawn) { renderer.clear(); drawn = false; hush(); } return; }
    acc += dt; if (acc < 1 / 30) return;
    const step = acc; acc = 0; now += step;
    if (C.mode === 'home' && !C.busy && !C.move && !C.act && now > C.nextIdle) {
      const pool = IDLE.filter((n) => n !== C.lastIdle);
      const n = pool[Math.floor(Math.random() * pool.length)];
      C.lastIdle = n; C.nextIdle = Infinity; play(n).then(() => scheduleIdle());
    }
    if (C.mode === 'board' && !C.sleeping && !C.act && !C.move && performance.now() - C.lastInput > 60000) {
      C.sleeping = true; play('sleep'); say('Z', Infinity);
    }
    frame(step);
    renderer.render(scene, camera); drawn = true;
  });

  // 홈에서 캐릭터를 직접 누르면 반응
  addEventListener('pointerdown', (e) => {
    C.lastInput = performance.now();
    if (C.sleeping) { C.sleeping = false; hush(); play('surprise', { quiet: true }); }
    if (!C.prefs.on || C.mode !== 'home' || C.busy || e.target.closest?.('button, a, input, select, label')) return;
    const cy = C.y - HEIGHT * C.S * 0.45;
    if (Math.hypot(e.clientX - C.x, e.clientY - cy) < HEIGHT * C.S * 0.5) play('giggle');
  }, { capture: true });

  // ── 밖에서 쓰는 기능 ──
  return {
    setPrefs(p) { C.prefs = { ...C.prefs, ...p }; if (!C.prefs.on || !C.prefs.talk) hush(); },
    /** 화면이 다시 그려질 때마다 부름. view: 'home' | 'board' | 그 밖(숨김) */
    sync(view, info = {}) {
      const prev = C.mode;
      if (view === 'home' && info.stage) {
        canvas.classList.remove('front'); bubble.classList.remove('front');
        C.mode = 'home'; C.stage = info.stage; C.board = null;
        const s = homeSpot(); if (!s) return;
        setSize(s.px);
        if (prev !== 'home') { stopAct(); finishMove(); C.busy = null; place(s.x, s.y); face(0); hush(); scheduleIdle(1.5); }
        return;
      }
      if (view === 'board') {
        const before = C.board?.cur;
        C.mode = 'board'; C.board = { app: info.app, cur: info.cur, n: info.n }; C.stage = null;
        canvas.classList.toggle('front', Boolean(info.front)); bubble.classList.toggle('front', Boolean(info.front));
        C.busy = null; setSize(boardPx());
        const s = boardSpot(); if (!s) return;
        if (prev !== 'board') { stopAct(); finishMove(); hush(); C.lastInput = performance.now(); place(s.x, s.y - H * 0.5); moveTo('hop', s.x, s.y).then(() => info.name && play('point', { text: `${info.name} 차례!` })); }
        else if (before !== info.cur) { stopAct(); finishMove(); moveTo('hop', s.x, s.y).then(() => info.name && play('point', { text: `${info.name} 차례!` })); }
        return;
      }
      canvas.classList.remove('front'); bubble.classList.remove('front');
      if (prev !== 'hidden') { stopAct(); finishMove(); hush(); C.busy = null; }
      C.mode = 'hidden'; C.stage = null; C.board = null;
    },
    /** 홈 버튼: 캐릭터가 걸어가 눌러 준 뒤 run() 실행. 캐릭터를 안 쓰면 false(바로 실행하면 됨) */
    pressThen(btn, run) {
      if (!C.prefs.on || !C.prefs.walk || C.mode !== 'home' || C.busy) return false;
      const token = {}; C.busy = token; hush(); stopAct();
      const r = btn.getBoundingClientRect(), S = C.S;
      let dir = 1, x = r.left - 0.38 * S;
      if (x - 0.7 * S < 4) { dir = -1; x = r.right + 0.38 * S; }
      if (x + 0.7 * S > W - 4) { dir = 1; x = r.left + 0.7 * S; }
      const y = r.top + r.height / 2 + 0.88 * S;
      const alive = () => C.busy === token && C.mode === 'home' && btn.isConnected;
      moveTo('walk', x, y)
        .then(() => alive() && play('press', { dir, onHit: () => { btn.classList.add('mascot-pressed'); setTimeout(() => btn.classList.remove('mascot-pressed'), 260); } }))
        .then(() => {
          if (!alive()) return;
          C.busy = null;
          run();
          if (C.mode === 'home') { const s = homeSpot(); if (s) moveTo('walk', s.x, s.y).then(() => { face(0); scheduleIdle(2); }); }
        });
      return true;
    },
    /** 진행 중인 '걸어가 누르기'를 취소(다른 버튼을 또 누른 경우) */
    get busy() { return Boolean(C.busy); },
    cancel() { C.busy = null; finishMove(); stopAct(); },
    /** 점수판 동작: fist, spin, scratch, rewind, nervous, surprise, celebrate, win 등 */
    react(name, opts = {}) {
      if (C.mode !== 'board' || !C.prefs.on) return;
      C.lastInput = performance.now();
      if (opts.float) floater(opts.float);
      play(name, opts);
    },
  };
}
