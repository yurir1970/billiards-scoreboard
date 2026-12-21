// 화면 색: 바탕(다크·라이트) + 강조색 3가지(그라데이션). 화면과 무관한 순수 함수라 테스트할 수 있습니다.
// 강조색은 '콘텐츠 스튜디오'처럼 색 1·2·3을 골라 이어지는 그라데이션으로 씁니다(2026-12-21).
//   색 1 → 색 2 → 색 3 순서로 버튼·배지·다이얼에 그라데이션, 색 2는 글자·테두리 강조, 색 3은 빛(그림자)

export const MODES = [['dark', '다크'], ['light', '라이트']];

/** 미리 만든 강조색 [이름, 색1, 색2, 색3]. 첫 번째가 기본(지금까지 쓰던 코랄) */
export const PRESETS = [
  ['코랄', '#ff9a68', '#ff7a4d', '#ff5233'],
  ['당구대 블루', '#5bb0ff', '#2f7cf6', '#1f5fe0'],
  ['그린', '#6ee7b7', '#22b07d', '#0f8a63'],
  ['퍼플', '#c4a1ff', '#8b5cf6', '#6a3ee0'],
  ['골드', '#ffd36e', '#f5a524', '#e07b00'],
  ['핑크', '#ff9ec4', '#f2559a', '#d92f78'],
];
export const DEFAULT_THEME = { mode: 'dark', colors: PRESETS[0].slice(1) };

const HEX = /^#[0-9a-f]{6}$/i;

/** 저장된 값이 이상해도(예전 버전·잘못된 색) 쓸 수 있는 값으로 고침. 예전 'blue' 시안은 라이트 + 당구대 블루 */
export function normalizeTheme(t) {
  const out = { mode: DEFAULT_THEME.mode, colors: [...DEFAULT_THEME.colors] };
  if (!t || typeof t !== 'object') return out;
  if (t.theme === 'blue') return { mode: 'light', colors: PRESETS[1].slice(1) };
  const mode = t.mode ?? t.theme;
  if (MODES.some(([k]) => k === mode)) out.mode = mode;
  if (Array.isArray(t.colors) && t.colors.length === 3 && t.colors.every((c) => HEX.test(c))) out.colors = t.colors.map((c) => c.toLowerCase());
  return out;
}

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** 밝기 0~1 (사람 눈 기준 가중치) */
export function luminance(hex) {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** 두 색을 섞음(t=0이면 a, 1이면 b) */
export function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/** 같은 프리셋인지 */
export const samePreset = (colors, p) => p.slice(1).every((c, i) => c.toLowerCase() === colors[i]?.toLowerCase());

/**
 * styles.css의 색 변수에 넣을 값. html 요소의 style에 그대로 넣습니다.
 * 바탕색·그림자는 data-theme(dark/light)으로 styles.css가 바꾸고, 여기서는 강조색만 만듭니다.
 */
export function themeVars(theme) {
  const { mode, colors: [c1, c2, c3] } = normalizeTheme(theme);
  const light = mode === 'light';
  // 그라데이션 위 글자: 가운데 색이 아주 밝으면(골드 등) 검은 글자
  const onAccent = luminance(c2) > 0.72 ? '#1d2026' : '#ffffff';
  // 바탕 위 강조 글자: 다크에서는 조금 밝게, 라이트에서는 조금 진하게 해서 읽히게
  const accentText = light ? mix(c2, '#000000', luminance(c2) > 0.6 ? 0.35 : 0.12) : mix(c2, '#ffffff', 0.15);
  const [ar, ag, ab] = rgb(c2), [gr, gg, gb] = rgb(c3);
  return {
    '--o1': c1,
    '--o2': c3,
    '--grad': `linear-gradient(135deg, ${c1}, ${c2} 55%, ${c3})`,
    '--accent': c2,
    '--accent-text': accentText,
    '--accent-soft': `rgba(${ar}, ${ag}, ${ab}, ${light ? 0.16 : 0.14})`,
    '--acc-rgb': `${ar} ${ag} ${ab}`,
    '--glow-rgb': `${gr} ${gg} ${gb}`,
    '--glow': `0 8px ${light ? 20 : 22}px rgba(${gr}, ${gg}, ${gb}, ${light ? 0.28 : 0.35})`,
    '--on-accent': onAccent,
  };
}

/** 휴대폰 위쪽 상태 표시줄 색(manifest theme-color) */
export const themeBg = (theme) => (normalizeTheme(theme).mode === 'light' ? '#e7eaf0' : '#202227');
