// 휴대폰 브라우저 안의 저장소(IndexedDB). 기록은 이 기기 안에만 남고 어디로도 보내지 않습니다.
const DB_NAME = 'my-billiards-scoreboard';
const DB_VERSION = 1;
const STORES = ['players', 'records', 'resets', 'meta'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'meta' ? 'key' : 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const result = fn(t.objectStore(store));
        t.oncomplete = () => resolve(result?.result ?? result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const db = {
  getAll: (store) => tx(store, 'readonly', (s) => s.getAll()),
  put: (store, value) => tx(store, 'readwrite', (s) => s.put(value)),
  remove: (store, key) => tx(store, 'readwrite', (s) => s.delete(key)),
  getMeta: async (key) => (await tx('meta', 'readonly', (s) => s.get(key)))?.value ?? null,
  setMeta: (key, value) => tx('meta', 'readwrite', (s) => s.put({ key, value })),
  removeMeta: (key) => tx('meta', 'readwrite', (s) => s.delete(key)),
  /** 백업 복원: 선수·기록·초기화 이력을 통째로 바꿉니다. */
  async replaceAll({ players, records, resets }) {
    const conn = await open();
    await new Promise((resolve, reject) => {
      const t = conn.transaction(['players', 'records', 'resets'], 'readwrite');
      for (const [name, list] of [['players', players], ['records', records], ['resets', resets]]) {
        const s = t.objectStore(name);
        s.clear();
        for (const v of list) s.put(v);
      }
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
  },
};

/** 브라우저에 "이 사이트 데이터를 지우지 말아 달라"고 요청 (지원하는 경우만) */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* 지원하지 않으면 넘어감 */ }
}
