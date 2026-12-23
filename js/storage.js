// Lagrer hele verdenen i nettleserens IndexedDB. Feil gir bare «ingen lagring», aldri krasj.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('blaafjell', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('spill');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function run(mode, fn) {
  try {
    const db = await open();
    return await new Promise((ok, no) => {
      const tx = db.transaction('spill', mode), q = fn(tx.objectStore('spill'));
      tx.oncomplete = () => { db.close(); ok(q.result ?? true); }; tx.onerror = tx.onabort = () => no(tx.error);
    });
  } catch (e) { console.warn('Lagring er ikke tilgjengelig:', e); return null; }
}
export const saveGame = data => run('readwrite', s => s.put(data, 'plass1'));
export const loadGame = async () => { const d = await run('readonly', s => s.get('plass1')); return d?.version === 2 ? d : null; };
export const clearGame = () => run('readwrite', s => s.delete('plass1'));
