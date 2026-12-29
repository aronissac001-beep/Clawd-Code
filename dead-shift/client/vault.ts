// One solo shift, put away on this device so that closing the page does not end it. Where the browser keeps
// nothing (a private window, some embedded pages) this quietly does nothing.
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('deadshift', 1); r.onupgradeneeded = () => r.result.createObjectStore('shift'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const db = await open(); try { return await new Promise<T>((ok, no) => { const t = db.transaction('shift', mode), r = f(t.objectStore('shift')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } };
const through = (b: Blob, s: GenericTransformStream) => new Response(b.stream().pipeThrough(s as ReadableWritablePair)).blob();

export async function store(text: string): Promise<boolean> { try { const b = await through(new Blob([text]), new CompressionStream('gzip')); await run('readwrite', (s) => s.put(b, 'last')); return true; } catch { return false; } }
export async function fetchLast(): Promise<string | null> { try { const b = await run<Blob | undefined>('readonly', (s) => s.get('last')); return b ? await (await through(b, new DecompressionStream('gzip'))).text() : null; } catch { return null; } }
export async function forget() { try { await run('readwrite', (s) => s.delete('last')); } catch { /* there was nothing to forget */ } }
