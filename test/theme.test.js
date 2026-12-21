import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, DEFAULT_THEME, normalizeTheme, themeVars, themeBg, luminance, samePreset } from '../src/theme.js';

test('화면 색: 기본은 다크 + 코랄, 이상한 값은 기본으로', () => {
  assert.deepEqual(normalizeTheme(null), DEFAULT_THEME);
  assert.deepEqual(normalizeTheme({ mode: 'neon', colors: ['red', '#fff', 1] }), DEFAULT_THEME);
  assert.equal(normalizeTheme({ mode: 'light' }).mode, 'light');
  // 예전 시안 값 호환: theme 'light'는 라이트+코랄, 'blue'는 라이트+당구대 블루
  assert.deepEqual(normalizeTheme({ theme: 'light' }), { mode: 'light', colors: PRESETS[0].slice(1) });
  assert.deepEqual(normalizeTheme({ theme: 'blue' }), { mode: 'light', colors: PRESETS[1].slice(1) });
});

test('화면 색: 색 3가지가 그라데이션(1→2→3)으로, 색 2는 강조, 색 3은 빛', () => {
  const v = themeVars({ mode: 'dark', colors: ['#111111', '#2f7cf6', '#333333'] });
  assert.equal(v['--grad'], 'linear-gradient(135deg, #111111, #2f7cf6 55%, #333333)');
  assert.equal(v['--accent'], '#2f7cf6');
  assert.equal(v['--acc-rgb'], '47 124 246');
  assert.equal(v['--glow-rgb'], '51 51 51');
});

test('화면 색: 밝은 강조색이면 그 위 글자는 검정, 라이트 바탕이면 강조 글자를 진하게', () => {
  assert.equal(themeVars({ colors: ['#ffffaa', '#ffff99', '#ffee88'] })['--on-accent'], '#1d2026');
  assert.equal(themeVars({ colors: PRESETS[0].slice(1) })['--on-accent'], '#ffffff');
  const dark = themeVars({ mode: 'dark', colors: PRESETS[4].slice(1) })['--accent-text'];
  const light = themeVars({ mode: 'light', colors: PRESETS[4].slice(1) })['--accent-text'];
  assert.ok(luminance(light) < luminance(dark));
  assert.equal(themeBg({ mode: 'light' }), '#e7eaf0');
  assert.equal(themeBg({}), '#202227');
});

test('화면 색: 미리 만든 색 알아보기(대소문자 무시)', () => {
  assert.ok(samePreset(PRESETS[1].slice(1).map((c) => c.toUpperCase()), PRESETS[1]));
  assert.ok(!samePreset(PRESETS[0].slice(1), PRESETS[1]));
});
