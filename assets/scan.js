/* ==========================================================================
   Misemio — reading recipes from photos and pasted text
   Everything happens on the device: Tesseract runs in the browser, nothing is uploaded.
   MM_SCAN.read(files, onProgress) → text      MM_SCAN.parse(text) → { name, servings, time, ingredients, steps }
   ========================================================================== */
(function () {
  const DIR = new URL('vendor/tesseract/', document.baseURI).href;

  /* ---- text recognition ----------------------------------------------------- */
  let library;
  const loadLibrary = () => library || (library = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = DIR + 'tesseract.min.js'; s.onload = ok; s.onerror = () => { library = null; s.remove(); no(new Error('load')); };
    document.head.append(s);
  }));
  /* Big photos are scaled down, small screenshots up, and dark-mode screenshots inverted: all three read better. */
  const prepare = async (file) => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const long = Math.max(img.naturalWidth, img.naturalHeight);
      const k = Math.min(2600 / long, img.naturalWidth < 1000 ? 2 : 1);
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height);
      const px = x.getImageData(0, 0, c.width, c.height); const d = px.data; let sum = 0;
      for (let i = 0; i < d.length; i += 4) { const g = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; d[i] = d[i + 1] = d[i + 2] = g; sum += g; }
      if (sum / (d.length / 4) < 110) for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = 255 - d[i]; }
      x.putImageData(px, 0, 0);
      return c;
    } finally { URL.revokeObjectURL(url); }
  };
  const recognise = async (lang, pages, step) => {
    let page = 0;
    const worker = await window.Tesseract.createWorker(lang, 1, { workerPath: DIR + 'worker.min.js', corePath: DIR + 'tesseract-core-simd-lstm.wasm.js', langPath: DIR.replace(/\/$/, ''), workerBlobURL: false,
      logger: (m) => { if (m.status === 'recognizing text') step((page + m.progress) / pages.length); } });
    try {
      const out = [];
      for (; page < pages.length; page++) out.push((await worker.recognize(pages[page])).data);
      return { text: out.map((o) => o.text).join('\n\n'), confidence: out.reduce((s, o) => s + o.confidence, 0) / out.length };
    } finally { await worker.terminate(); }
  };
  const read = async (files, onProgress = () => {}) => {
    onProgress(5);
    await loadLibrary();
    const pages = []; for (const f of files) pages.push(await prepare(f));
    onProgress(12);
    const first = await recognise('eng', pages, (p) => onProgress(12 + p * 78));
    if (first.confidence >= 65) return first.text;
    /* English did not make sense of it: try Ukrainian and keep whichever reads better. */
    const second = await recognise('ukr', pages, (p) => onProgress(50 + p * 45)).catch(() => null);
    return second && second.confidence > first.confidence ? second.text : first.text;
  };

  /* ---- text → recipe -------------------------------------------------------- */
  const INGREDIENTS = /^(?:the )?(?:ingredients?|you.?ll need|you will need|what you need|shopping list|інгредієнти|складники|потрібно)(?![\p{L}])/iu;
  const METHOD = /^(?:the )?(?:method|instructions?|directions?|steps|preparation|how to(?: make(?: it)?)?|let.s make it|приготування|спосіб приготування|як приготувати|рецепт приготування)(?![\p{L}])/iu;
  const STOP = /^(?:nutrition(?:al)?(?: info\w*| facts)?|storage|did you make|you may also|related recipes|comments?|view (?:all|\d)|харчова цінність)(?![\p{L}])/iu;
  const NOISE = /^(?:\d{1,2}:\d{2}(?:\s.*)?|(?:.*\s)?follow(?:ing)?|reply|like[sd]?(?: by.*)?|share|save|send|more|\.\.\.\s*more|translate|see translation|sponsored|original audio|print|pin|jump to recipe|advertisement|ad|[\d.,]+[km]?\s*(?:likes?|comments?|views?)|\d+\s*(?:d|h|w|m)(?:\s+ago)?|[^\p{L}\p{N}]*)$/iu;
  const BULLET = /^\s*(?:[-–—•·*▢☐□◦●○■▪✓✔»>©®°]+|[oO¢]\s(?=[\d½¼¾⅓⅔]))\s*/u;
  const NUMBERED = /^\s*(?:step\s*|крок\s*)?(\d{1,2})\s*(?:[.):]\s*|(?=[A-ZА-ЯІЇЄҐ]))(?=\D|$)/iu;
  const AMOUNT = /^(?:\d+(?:[.,/]\d+)?|[½¼¾⅓⅔]|a (?:pinch|handful|few|little|splash|knob)|one|two|three|щіпка|дрібка)(?![\d:])/iu;
  const words = (s) => (s.match(/[\p{L}]{2,}/gu) || []).length;
  const minutes = (s) => { const h = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h(?:ours?|rs?)?|год\p{L}*)(?![\p{L}])/iu), m = s.match(/(\d+)\s*(?:m(?:in(?:ute)?s?)?|хв\p{L}*)(?![\p{L}])/iu);
    return Math.round((h ? +h[1].replace(',', '.') * 60 : 0) + (m ? +m[1] : 0)); };
  const sentenceCase = (s) => (s.length > 3 && s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s);

  const parse = (raw) => {
    const out = { name: '', servings: 0, time: 0, ingredients: [], steps: [] };
    const lines = String(raw || '').normalize('NFC').replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ')
      .replace(/(\d)\s*[⁄∕]\s*(\d)/g, '$1/$2').replace(/^(\s*)З(?=\s*(?:ст|ч)\.|\s+(?:г|кг|мл|л)(?!\p{L}))/gmu, '$13').replace(/#[\p{L}\p{N}_]+/gu, '').split('\n').map((s) => s.trim());
    let mode = 'top', gap = false, prep = 0, total = 0, numbered = false;
    const headed = lines.some((l) => INGREDIENTS.test(l.replace(BULLET, '')) && words(l) <= 6);
    const addStep = (s, fresh) => { if (fresh || !out.steps.length) out.steps.push(s); else out.steps[out.steps.length - 1] += ' ' + s; };

    for (const line of lines) {
      if (NOISE.test(line)) { if (!line) gap = true; continue; }
      const bullet = BULLET.test(line); const text = line.replace(BULLET, '').trim(); if (!text) continue;
      const short = words(text) <= 6;

      const time = text.match(/^(?:(total|ready in|prep\p{L}*|cook\p{L}*|bak\p{L}*|time|час|загальний час)[^\d]{0,24})(\d.*)$/iu);
      if (time && mode !== 'method' && minutes(time[2]) && words(text) <= 8) { const m = minutes(time[2]); if (/^(total|ready|time|час|заг)/i.test(time[1])) total = m; else prep += m; }
      const serves = text.match(/(?:serves|servings?|makes|yields?|portions?|порці\p{L}*)\D{0,8}(\d{1,2})(?!\d)/iu) || text.match(/(?:^|\D)(\d{1,2})\s*(?:servings?|portions?|people|порці\p{L}*)/iu);
      if (serves && mode !== 'method' && words(text) <= 8) { out.servings = Math.max(1, Math.min(24, +serves[1])); if (!INGREDIENTS.test(text)) continue; }
      if (time && mode !== 'method' && words(text) <= 8) continue;

      if (short && INGREDIENTS.test(text)) { mode = 'ingredients'; gap = false; const rest = text.split(/[:：]/)[1]?.trim(); if (rest && AMOUNT.test(rest)) out.ingredients.push(rest); continue; }
      if (short && METHOD.test(text)) { mode = 'method'; gap = false; continue; }
      if (short && STOP.test(text)) { mode = 'stop'; continue; }
      if (mode === 'stop') continue;

      const num = text.match(NUMBERED);
      const amount = AMOUNT.test(text) && !(num && /[.):]/.test(num[0]));
      if (mode === 'top') {
        if (!headed && ((amount && words(text) <= 9) || (bullet && words(text) <= 6))) mode = 'loose';
        else if (!headed && num && words(text) >= 3) mode = 'method';
        else { if (!out.name && /\p{L}{3}/u.test(text) && text.length <= 70 && words(text) <= 10 && !/[@]|https?:|www\./.test(text) && !/^[\p{Ll}\d._]+$/u.test(text)) out.name = sentenceCase(text.replace(/[\s:.,|]+$/, '')); gap = false; continue; }
      }
      if (mode === 'loose') {
        if (num && !amount ? words(text) >= 3 : !amount && !bullet && words(text) >= 6) mode = 'method';
        else mode = 'loose';
      }
      if (mode === 'method') {
        const body = num ? text.replace(NUMBERED, '').trim() : text;
        if (num) numbered = true;
        if (!body) { out.steps.push(''); continue; }
        const last = out.steps[out.steps.length - 1];
        addStep(body, num || bullet || (!numbered && last !== '' && (gap || /[.!?]$/.test(last || ''))));
      } else {
        if (/[:：]$/.test(text) && !amount) { gap = false; continue; } /* "For the glaze:" */
        const wraps = out.ingredients.length && !bullet && !amount && !gap && /^[\p{Ll}(]/u.test(text);
        if (wraps) out.ingredients[out.ingredients.length - 1] += ' ' + text; else out.ingredients.push(text);
      }
      gap = false;
    }
    out.steps = out.steps.map((s) => s.replace(/-\s(?=\p{Ll})/gu, (m, at, all) => (/\p{L}/u.test(all[at - 1] || '') ? '' : m)).trim()).filter((s) => words(s) >= 2);
    if (out.steps.length === 1 && out.steps[0].length > 180) out.steps = out.steps[0].split(/(?<=[.!?])\s+(?=[\p{Lu}])/u);
    out.ingredients = out.ingredients.map((s) => s.replace(/[.,;]$/, '')).filter((s) => /\p{L}{2}/u.test(s));
    out.time = total || prep;
    return out;
  };

  window.MM_SCAN = { read, parse };
})();
