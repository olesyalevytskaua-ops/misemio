/* ==========================================================================
   Misemio — screenshots kept with a recipe
   Stored on the device in IndexedDB, shrunk first. One entry per saved recipe: key → [Blob].
   ========================================================================== */
(function () {
  let opening;
  const open = () => opening || (opening = new Promise((ok, no) => {
    const q = indexedDB.open('misemio', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('shots');
    q.onsuccess = () => ok(q.result);
    q.onerror = () => { opening = null; no(q.error); };
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((ok, no) => { const t = db.transaction('shots', mode); const q = fn(t.objectStore('shots')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
  };
  /* Readable at full width on a phone, a few hundred KB each */
  const shrink = async (file) => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const k = Math.min(1, 1200 / img.naturalWidth, 3600 / img.naturalHeight);
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.8));
    } finally { URL.revokeObjectURL(url); }
  };
  const toDataUrl = (blob) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
  const fromDataUrl = (s) => {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(s); if (!m) throw new Error('image');
    return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: 'image/' + m[1] });
  };
  window.MM_SHOTS = {
    shrink, toDataUrl, fromDataUrl,
    get: (key) => run('readonly', (s) => s.get(key)).then((x) => x || []),
    put: (key, blobs) => run('readwrite', (s) => (blobs.length ? s.put(blobs, key) : s.delete(key))),
    prune: async (keep) => { const keys = await run('readonly', (s) => s.getAllKeys()); await run('readwrite', (s) => { keys.filter((k) => !keep.has(k)).forEach((k) => s.delete(k)); }); }
  };
})();
