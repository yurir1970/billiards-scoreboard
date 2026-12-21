// 오프라인 저장 목록(sw.js의 SHELL)에 적은 파일이 모두 실제로 있는지 확인합니다.
// 없는 파일이 하나라도 있으면 휴대폰에서 오프라인 저장 전체가 실패하기 때문입니다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sw = readFileSync(join(root, 'sw.js'), 'utf8');

test('오프라인 저장 목록의 파일이 모두 있음', () => {
  const list = sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  assert.ok(list.includes('src/app/mascot.js') && list.includes('vendor/three.module.min.js'), '캐릭터 파일이 목록에 있어야 함');
  for (const f of list) {
    if (f === './') continue;
    assert.ok(existsSync(join(root, f)), `${f} 파일이 없습니다`);
  }
});

test('앱 코드가 불러오는 파일이 모두 오프라인 목록에 있음', () => {
  const main = readFileSync(join(root, 'src/app/main.js'), 'utf8');
  for (const m of main.matchAll(/(?:from |import\()'\.\/([\w.]+)'/g)) {
    assert.ok(sw.includes(`'src/app/${m[1]}'`), `src/app/${m[1]}이 SHELL에 없습니다`);
  }
});

test('새 버전 설치 때 브라우저에 남은 예전 파일을 쓰지 않음(서버에서 새로 받음)', () => {
  assert.match(sw, /cache: 'reload'/);
  assert.match(sw, /cache\.addAll\(SHELL\.map\(fresh\)\)/);
  assert.doesNotMatch(sw, /cache\.addAll\(SHELL\)/);
});
