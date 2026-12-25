'use strict';
/* 싹다새겨 기기 저장소(IndexedDB). 책, 생각 카드, 실천 기록은 모두 이 폰 안에만 둔다.
   books: { id, isbn, title, author, publisher, cover, status: 'reading'|'done'|'want', page, pages, startedAt, doneAt, oneLine, createdAt }
   cards: { id, text, form: 'free'|'three', lines, source: { type: 'none'|'book'|'person'|'event', bookId, quote, page, who },
            createdAt, updatedAt, adds: [{ at, text }], r7, r30, deep: [다시 꺼내 더 깊이 새긴 때], todo: { text, status, at } }
   meta:  { k, v } 작은 설정값 */
export const DB = (() => {
  const NAME = 'saegyeo', VER = 1;
  let ready;
  function open() {
    return ready ||= new Promise((ok, fail) => {
      const req = indexedDB.open(NAME, VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('books')) {
          const s = db.createObjectStore('books', { keyPath: 'id' });
          s.createIndex('status', 'status');
          s.createIndex('isbn', 'isbn');
        }
        if (!db.objectStoreNames.contains('cards')) {
          const s = db.createObjectStore('cards', { keyPath: 'id' });
          s.createIndex('bookId', 'source.bookId');
          s.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
  }
  const wrap = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
  async function tx(store, mode, fn) {
    const t = (await open()).transaction(store, mode);
    const out = await fn(t.objectStore(store));
    if (mode === 'readwrite') await new Promise((ok, fail) => { t.oncomplete = ok; t.onerror = t.onabort = () => fail(t.error); });
    return out;
  }
  return {
    all: (s) => tx(s, 'readonly', (o) => wrap(o.getAll())),
    get: (s, id) => tx(s, 'readonly', (o) => wrap(o.get(id))),
    count: (s) => tx(s, 'readonly', (o) => wrap(o.count())),
    put: (s, v) => tx(s, 'readwrite', (o) => wrap(o.put(v))),
    putAll: (s, list) => tx(s, 'readwrite', (o) => { list.forEach((v) => o.put(v)); }),
    del: (s, id) => tx(s, 'readwrite', (o) => wrap(o.delete(id))),
    id: () => crypto.randomUUID(),
    // 브라우저가 저장 공간이 모자랄 때 기록을 지우지 않도록 영구 저장을 요청한다
    async persist() {
      try { return (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false; } catch { return false; }
    },
  };
})();
