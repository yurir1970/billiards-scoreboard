// 승리 불꽃놀이: 화면 전체 캔버스 하나에 폭죽을 쏘아 올림(약 7초, 화면을 누르면 바로 끝).
// 끝나면 캔버스를 지워 부담이 남지 않습니다. 움직임 줄이기 설정이면 짧게(약 2초).
let fwStop = null;
export function fireworks({ duration = 6200 } = {}) {
  fwStop?.();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) duration = 1800;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const cv = document.createElement('canvas'); cv.className = 'fw-canvas';
  const dim = document.createElement('div'); dim.className = 'fw-dim';
  document.body.append(dim, cv);
  requestAnimationFrame(() => dim.classList.add('on'));
  const ctx = cv.getContext('2d');
  let W, H;
  const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener('resize', size);

  const PAL = [
    ['#ff7a4d', '#ffb08a'], ['#ffd166', '#fff1c1'], ['#ffffff', '#ffe9dc'], ['#ff5277', '#ffb3c4'],
    ['#7cd8ff', '#d6f3ff'], ['#9dff8a', '#e2ffd9'], ['#c79bff', '#eadcff'],
  ];
  const rockets = [], sparks = [];
  const t0 = performance.now();
  let nextLaunch = 0, finale = false, raf, ended = false;
  const scale = Math.min(W, H) / 400; // 화면 크기에 맞춘 폭발 크기

  function launch(x = W * (0.15 + Math.random() * 0.7)) {
    const ty = H * (0.12 + Math.random() * 0.33);
    const vy = -Math.sqrt(2 * 900 * (H - ty)); // 정점에서 터지게
    rockets.push({ x, y: H + 4, vx: (Math.random() - 0.5) * 60, vy, pal: PAL[(Math.random() * PAL.length) | 0], kind: Math.random() });
  }
  function burst(r) {
    const [c1, c2] = r.pal;
    const k = r.kind;
    const count = k < 0.25 ? 70 : k < 0.55 ? 95 : 120;
    const speed = (150 + Math.random() * 90) * Math.max(0.75, scale);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.08;
      // 0~.25 고리, .25~.55 국화(속 채움), 나머지 버들(길게 처짐+반짝)
      const sp = k < 0.25 ? speed : speed * (0.35 + Math.random() * 0.65);
      sparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: k >= 0.55 ? 2.2 + Math.random() * 0.8 : 1.3 + Math.random() * 0.6,
        c: Math.random() < 0.7 ? c1 : c2, glitter: k >= 0.55 || Math.random() < 0.15, drag: k >= 0.55 ? 1.9 : 1.3, w: 2.2 });
    }
    // 가운데 하얀 섬광
    sparks.push({ x: r.x, y: r.y, flash: true, life: 0, max: 0.25, r: 60 * scale });
  }

  let last = t0;
  function tick(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    const el = now - t0;
    // 발사: 점점 잦아지다 끝 무렵 한꺼번에(피날레)
    if (el < duration - 1400 && el >= nextLaunch) {
      const many = el < 1200 ? 1 : 1 + (Math.random() < 0.5);
      for (let i = 0; i < many; i++) launch();
      nextLaunch = el + (el < 1500 ? 420 : 300) + Math.random() * 260;
    }
    if (!finale && el >= duration - 1500) { finale = true; for (let i = 0; i < 6; i++) setTimeout(() => !ended && launch(W * (0.1 + i * 0.16)), i * 90); }

    // 잔상: 이전 그림을 조금씩 지움(배경은 투명 유지)
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      const ox = r.x, oy = r.y;
      r.vy += 900 * dt; r.x += r.vx * dt; r.y += r.vy * dt;
      ctx.strokeStyle = r.pal[1]; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(r.x, r.y); ctx.stroke();
      if (Math.random() < 0.6) sparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: (Math.random() - 0.5) * 40, vy: 40 + Math.random() * 40, life: 0, max: 0.4, c: '#ffcf9a', w: 1.4, drag: 2 });
      if (r.vy >= -20) { burst(r); rockets.splice(i, 1); }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life += dt;
      const k = p.life / p.max;
      if (k >= 1) { sparks.splice(i, 1); continue; }
      if (p.flash) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(255,255,255,${0.85 * (1 - k)})`); g.addColorStop(1, 'rgba(255,200,150,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
        continue;
      }
      p.px = p.x; p.py = p.y;
      p.vx -= p.vx * p.drag * dt; p.vy -= p.vy * p.drag * dt; p.vy += 140 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      let a = 1 - k * k;
      if (p.glitter && k > 0.45) a *= Math.random() < 0.5 ? 1 : 0.15; // 끝 무렵 반짝반짝
      ctx.globalAlpha = a; ctx.strokeStyle = p.c; ctx.lineWidth = p.w * (1 - k * 0.5);
      ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (el < duration || rockets.length || sparks.length) raf = requestAnimationFrame(tick);
    else stop();
  }
  raf = requestAnimationFrame(tick);
  function stop() {
    if (ended) return; ended = true;
    cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('pointerdown', stop, true);
    dim.classList.remove('on');
    cv.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400 }).onfinish = () => { cv.remove(); dim.remove(); };
    fwStop = null;
  }
  addEventListener('pointerdown', stop, true); // 화면을 누르면 바로 끝
  fwStop = stop;
}
