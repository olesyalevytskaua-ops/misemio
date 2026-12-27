/* ==========================================================================
   Misemio — app screens
   RULE: screens compose MM.* components only. No colours, no new classes.
   Inline style is allowed only for layout with spacing tokens (var(--s-*)).
   ========================================================================== */
(function () {
  const M = window.MM;
  const D = window.MM_DATA;
  const $app = document.getElementById('app');
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Any day'];

  /* ---- persistence (one viewer's conveniences only) ------------------------ */
  const store = {
    get(k, d) { try { const v = localStorage.getItem('misemio.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('misemio.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };

  const S = {
    recipes: store.get('recipes', JSON.parse(JSON.stringify(D.recipes))),
    collections: store.get('collections', JSON.parse(JSON.stringify(D.collections))),
    menus: store.get('menus', [
      { id: 'week', name: 'This week', people: 2, items: [{ rid: 'lemon-pasta', day: 'Mon' }, { rid: 'bean-stew', day: 'Wed' }, { rid: 'miso-aubergine', day: 'Thu' }, { rid: 'honey-figs', day: 'Sat' }] },
      { id: 'sunday', name: 'Sunday lunch', people: 6, items: [{ rid: 'tarte-fine', day: 'Sun' }, { rid: 'olive-focaccia', day: 'Sun' }, { rid: 'saffron-pudding', day: 'Sun' }] }
    ]),
    activeMenu: store.get('activeMenu', 'week'),
    grocery: store.get('grocery', {}),
    theme: store.get('theme', 'light'),
    pick: 0, q: '', sort: 'added', filters: {}, sheet: null, servings: {}, step: 0, timers: {},
    groceryView: 'aisle', toast: null, undo: null, draft: store.get('draft', null), addDay: 'Any day', addMenu: null,
    ticks: {}, from: '#library', shots: [], shotUrls: {}, scan: null, email: '', formError: ''
  };
  const save = () => {
    const ok = ['recipes', 'collections', 'menus', 'activeMenu', 'grocery', 'theme'].map((k) => store.set(k, S[k])).every(Boolean);
    if (!ok) setTimeout(() => { toast('This device could not save the change. Make a backup in Me.', null); paintToast(); });
    return ok;
  };
  const saveDraft = () => store.set('draft', S.draft);
  const R = (id) => S.recipes.find((r) => r.id === id);
  const tone = (r) => r.tone || 1;
  const thumb = (r, size = 60) => M.photo({ letter: r.name, tone: tone(r), w: size, h: size, alt: r.name });

  /* ---- helpers -------------------------------------------------------------- */
  /* Amounts: shown exactly as written at the original size, rounded to what a kitchen can measure when scaled. */
  const FRACTIONS = [[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾']];
  const METRIC = ['g', 'ml', 'kg', 'l', 'г', 'мл', 'кг', 'л'];
  const trimNum = (v, d = 2) => String(+v.toFixed(d));
  const fmtAmt = (v, unit, exact) => {
    if (!v) return '';
    if (METRIC.includes(unit)) {
      if (exact || /^(kg|l|кг|л)$/.test(unit)) return trimNum(v);
      return trimNum(v >= 100 ? Math.round(v / 5) * 5 : v >= 10 ? Math.round(v) : Math.max(0.5, Math.round(v * 2) / 2));
    }
    let whole = Math.floor(v + 1e-6), rest = v - whole;
    if (exact) {
      const hit = FRACTIONS.find(([f]) => Math.abs(f - rest) < 0.01);
      return hit ? (whole || '') + hit[1] : trimNum(v);
    }
    const near = [[0, ''], ...FRACTIONS, [1, '']].reduce((a, b) => (Math.abs(b[0] - rest) < Math.abs(a[0] - rest) ? b : a));
    if (near[0] === 1) whole += 1;
    return (whole || '') + near[1] || '¼';
  };
  const qty = (a, unit, f) => { const n = fmtAmt(unit === 'pinch' ? a : a * f, unit, f === 1); return n ? `${n}${unit ? ' ' + unit : ''}` : ''; };
  /* "150 g oats" → ['oats', 150, 'g'], so portions and the grocery list can count it. Anything unclear stays as written. */
  const UNITS = { g: 'g', gram: 'g', grams: 'g', gr: 'g', kg: 'kg', ml: 'ml', l: 'l', litre: 'l', litres: 'l', tbsp: 'tbsp', tsp: 'tsp', cup: 'cup', cups: 'cup', oz: 'oz', lb: 'lb', pinch: 'pinch',
    'г': 'г', 'гр': 'г', 'кг': 'кг', 'мл': 'мл', 'л': 'л', 'ст.л.': 'ст.л.', 'ст.л': 'ст.л.', 'ст. л.': 'ст.л.', 'ч.л.': 'ч.л.', 'ч.л': 'ч.л.', 'ч. л.': 'ч.л.' };
  const parseIngredient = (line) => {
    const text = line.trim();
    const m = text.match(/^(?:(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)|(\d+(?:[.,]\d+)?)?\s*([¼⅓½⅔¾])|(\d+(?:[.,]\d+)?))(?=[\s\p{L}])\s*(.+)$/u);
    if (!m || /^(?:-|–|—|to\s+\d)/.test(m[7])) return [text, 0, ''];
    const num = (x) => (x ? Number(x.replace(',', '.')) : 0);
    const amt = num(m[1]) + (m[2] ? num(m[2]) / num(m[3]) : m[5] ? num(m[4]) + FRACTIONS.find((f) => f[1] === m[5])[0] : num(m[6]));
    if (!Number.isFinite(amt) || amt <= 0) return [text, 0, ''];
    const key = Object.keys(UNITS).sort((a, b) => b.length - a.length).find((u) => m[7].toLowerCase().startsWith(u + ' ') || m[7].toLowerCase().startsWith(u + '. '));
    const name = key ? m[7].slice(key.length).replace(/^\.?\s+/, '') : m[7];
    return name ? [name, amt, key ? UNITS[key] : ''] : [text, 0, ''];
  };
  const ingredientLine = ([name, a, u]) => [qty(a, u, 1), name].filter(Boolean).join(' ');
  const hasAmounts = (r) => r.ingredients.some((x) => x[1]);
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const webUrl = (v) => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u : null; } catch (e) { return null; } };
  const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
  const fmtTime = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`);
  const facts = (r) => [r.time ? fmtTime(r.time) : '', r.kcal ? `${r.kcal} kcal` : ''].filter(Boolean);
  const metaOf = (r) => { const f = [hasAmounts(r) ? plural(r.servings, 'portion') : '', ...facts(r)].filter(Boolean); return f.length ? f : [origin(r)]; };
  /* Saved with only a link or a screenshot: nothing to cook from yet, and that is fine. */
  const isSaved = (r) => !r.ingredients.length && !r.steps.length;
  const origin = (r) => (!isSaved(r) ? 'Manually added' : r.shots ? 'Photo saved' : webUrl(r.url) ? 'Link saved' : 'Saved for later');
  const recipeSummary = (r) => facts(r).join(' · ') || origin(r);

  /* ---- Today's picks: explained, not random (reason line) ------------------ */
  const picks = () => {
    const now = Date.now();
    const inMenu = new Set(S.menus.flatMap((m) => m.items.map((i) => i.rid)));
    return S.recipes.map((r) => {
      const days = Math.round((now - new Date(r.added).getTime()) / 864e5);
      let reason = 'From your library', score = 1;
      if (inMenu.has(r.id)) { reason = 'Planned in your menu'; score = 5; }
      else if (days <= 4) { reason = 'Saved this week · not tried yet'; score = 4; }
      else if (r.fav) { reason = 'A favourite'; score = 3; }
      else if (r.time && r.time <= 30) { reason = 'Quick · under 30 min'; score = 2; }
      return { r, reason, score };
    }).sort((a, b) => b.score - a.score);
  };

  /* ================================ SCREENS ================================= */
  const screens = {};

  screens.library = () => {
    const P = picks();
    const n = P.length;
    if (!n) return { tab: 'library', html: `
      ${M.topbar({ left: M.monogram({ href: '#library' }) })}
      <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-10)">
        ${M.label(greeting())}
        ${M.display('Your first recipe')}
        ${M.serif('Start with one you already cook. The rest will follow.')}
        ${M.button('Add a recipe', { size: 'l', href: '#import', trailing: 'arrow', block: true })}
      </div>` };
    const i = ((S.pick % n) + n) % n;
    const cur = P[i], prev = P[(i - 1 + n) % n], next = P[(i + 1) % n];
    const recent = [...S.recipes].sort((a, b) => b.added.localeCompare(a.added)).slice(0, 3);
    return { tab: 'library', fit: true, html: `
      ${M.topbar({ left: M.monogram({ href: '#library' }), right: `<div class="mm-row">${M.label(greeting(), { large: true, tag: 'span' })}${M.iconButton('search', 'Search recipes', { href: '#search' })}</div>` })}
      <section class="mm-pad" aria-label="Recently saved">
        <div class="mm-row" style="margin-top:var(--s-3);padding:var(--s-2) 0;border-top:var(--border) solid var(--line);border-bottom:var(--border) solid var(--line)">
          ${M.label('Recently saved', { tag: 'span' })}
          <div class="mm-row" style="gap:var(--s-2)">${recent.map((r, k) => `<a href="#recipe-${M.esc(r.id)}" aria-label="${M.esc(r.name)}${k === 0 ? ', new' : ''}" style="position:relative;display:block;text-decoration:none">${thumb(r, 44)}${k === 0 ? '<span class="mm-dot" style="position:absolute;top:-3px;right:-3px"></span>' : ''}</a>`).join('')}</div>
          <span class="mm-spacer"></span>
          ${M.button('View all', { variant: 'ghost', href: '#search' })}
        </div>
      </section>
      <div data-swipe class="mm-picks">
        <div>${M.rail({ idx: i, total: n, prevName: prev.r.name, nextName: next.r.name })}</div>
        <main class="mm-picks__main">
          ${M.label("What to cook today")}
          ${M.display(cur.r.name)}
          ${M.meta(metaOf(cur.r))}
          ${cur.r.blurb ? M.serif(cur.r.blurb, { clamp: true }) : ''}
          <div class="mm-picks__photo">
            ${M.photo({ letter: cur.r.name, tone: tone(cur.r), h: 220, fill: true, caption: cur.reason, captionRight: n > 1 ? 'Swipe ↑' : '', alt: cur.r.name })}
          </div>
          <div>
            ${M.button(cur.r.steps.length ? 'Start cooking' : 'Open recipe', { size: 'l', href: '#recipe-' + cur.r.id, trailing: 'arrow', block: true })}
          </div>
        </main>
      </div>` };
  };

  /* ---- Search, sort, filter ----------------------------------------------- */
  const SORTS = [['added', 'Newest first', 'Newest'], ['name', 'Name A–Z', 'A–Z'], ['time', 'Quickest', 'Quickest'], ['kcal', 'Fewest calories', 'Kcal'], ['protein', 'Most protein', 'Protein'], ['ingredients', 'Fewest ingredients', 'Ingredients']];
  const FILTERS = [['quick', 'Under 30 min', (r) => r.time && r.time <= 30], ['fav', 'Favourites', (r) => r.fav], ['light', 'Under 400 kcal', (r) => r.kcal && r.kcal < 400], ['protein', 'High protein', (r) => (r.nutrition?.protein || 0) >= 20], ['few', '5 ingredients or fewer', (r) => r.ingredients.length <= 5]];
  const searchResults = () => {
    const q = S.q.trim().toLowerCase();
    let rows = S.recipes.map((r) => {
      if (!q) return { r, hint: '' };
      if (r.name.toLowerCase().includes(q)) return { r, hint: 'Found in the name' };
      const ing = r.ingredients.find((x) => x[0].toLowerCase().includes(q));
      if (ing) return { r, hint: 'Ingredient: ' + ing[0] };
      if ((r.note || '').toLowerCase().includes(q)) return { r, hint: 'Your note: ' + r.note };
      return null;
    }).filter(Boolean);
    FILTERS.forEach(([k, , fn]) => { if (S.filters[k]) rows = rows.filter((x) => fn(x.r)); });
    const by = {
      added: (a, b) => b.r.added.localeCompare(a.r.added), name: (a, b) => a.r.name.localeCompare(b.r.name),
      time: (a, b) => (a.r.time || 1e9) - (b.r.time || 1e9),
      kcal: (a, b) => (a.r.kcal || 1e9) - (b.r.kcal || 1e9),
      protein: (a, b) => (b.r.nutrition?.protein || 0) - (a.r.nutrition?.protein || 0), ingredients: (a, b) => a.r.ingredients.length - b.r.ingredients.length
    };
    return rows.sort(by[S.sort]);
  };
  const resultsHtml = () => {
    const rows = searchResults();
    if (!rows.length) return M.empty({ title: 'Nothing here yet', body: 'Try fewer words, or clear a filter.', cta: Object.values(S.filters).some(Boolean) ? M.button('Clear filters', { variant: 'secondary', action: 'clear-filters' }) : '' });
    return `${M.label(rows.length + (rows.length === 1 ? ' recipe' : ' recipes'), { tag: 'p' })}
      ${M.list(rows.map(({ r, hint }) => M.listRow({ href: '#recipe-' + r.id, title: r.name, metaText: hint || [recipeSummary(r), r.nutrition?.protein ? `${r.nutrition.protein} g protein` : ''].filter(Boolean).join(' · '), media: thumb(r) })), { label: 'Results' })}`;
  };
  screens.search = () => {
    const nf = Object.values(S.filters).filter(Boolean).length;
    const sortLabel = SORTS.find((s) => s[0] === S.sort)[2];
    return { tab: 'library', html: `
      ${M.topbar({ left: M.iconButton('back', 'Back', { href: '#library' }) })}
      <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-4)">
        ${M.display('Search')}
        ${M.searchField(S.q)}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--s-2)">
          ${M.button('Sort · ' + sortLabel, { variant: 'secondary', action: 'open-sheet', data: 'sort', trailing: 'sort', block: true })}
          ${M.button('Filters' + (nf ? ' · ' + nf : ''), { variant: nf ? 'primary' : 'secondary', action: 'open-sheet', data: 'filter', trailing: 'filter', block: true })}
        </div>
        ${nf ? M.chips(FILTERS.filter(([k]) => S.filters[k]).map(([k, l]) => M.tag(l, { action: 'filter-off', data: k }))) : ''}
        <div id="results">${resultsHtml()}</div>
      </div>` };
  };

  /* ---- Recipe --------------------------------------------------------------- */
  const mainAction = (r) => (r.steps.length ? M.button('Start cooking', { size: 'l', href: '#cook-' + r.id, trailing: 'arrow', block: true })
    : webUrl(r.url) ? M.button('Open link', { size: 'l', href: r.url, trailing: 'link', block: true })
      : M.button('Add details', { size: 'l', href: '#edit-' + r.id, trailing: 'arrow', block: true }));
  const shotsHtml = (r) => {
    if (!r.shots) return '';
    const urls = S.shotUrls[r.shotKey];
    if (!urls) window.MM_SHOTS.get(r.shotKey).catch(() => []).then((blobs) => { S.shotUrls[r.shotKey] = blobs.map((b) => URL.createObjectURL(b)); if (currentId() === r.id && route().name === 'recipe') render(); });
    return M.section(r.shots === 1 ? 'Your photo' : 'Your photos') + (urls || []).map((src, i) => M.preview({ src, alt: `${r.name}, photo ${i + 1}`, full: true })).join('')
      + (urls && !urls.length ? '<p class="mm-body-s">This device no longer has the picture.</p>' : '');
  };
  screens.recipe = (id) => {
    const r = R(id); if (!r) return screens.notfound();
    const sv = S.servings[id] || r.servings; const f = sv / r.servings;
    const n = r.nutrition || {};
    return { tab: null, html: `
      ${M.topbar({ left: M.iconButton('back', 'Back', { href: S.from }), right: `<div class="mm-row" style="gap:0">${M.iconButton('edit', 'Edit recipe', { href: '#edit-' + r.id })}${M.iconButton('heart', r.fav ? 'Remove from favourites' : 'Add to favourites', { action: 'fav', data: r.id, pressed: r.fav })}</div>` })}
      ${r.shots ? '' : `<div style="margin-top:var(--s-3)">${M.photo({ letter: r.name, tone: tone(r), h: isSaved(r) ? 180 : 320, caption: 'No photo yet', alt: r.name })}</div>`}
      <article class="mm-pad mm-stack" style="gap:var(--s-3);padding-top:var(--s-6);padding-bottom:var(--s-14)">
        ${M.label(r.source)}
        ${M.display(r.name)}
        ${facts(r).length ? M.meta([r.time ? fmtTime(r.time) : '', r.kcal ? `${r.kcal} kcal per portion` : ''].filter(Boolean)) : ''}
        ${r.blurb ? M.serif(r.blurb) : ''}
        ${webUrl(r.url) && r.steps.length ? `<div>${M.button('Open the original', { variant: 'secondary', href: r.url, trailing: 'link' })}</div>` : ''}
        ${isSaved(r) ? `<p class="mm-body-s">Saved for later. Add a note, photos, ingredients or steps whenever you like.</p><div>${M.button('Add details', { variant: 'secondary', href: '#edit-' + r.id })}</div>` : ''}
        ${r.steps.length ? '' : shotsHtml(r)}
        ${r.ingredients.length ? M.section('Ingredients') : ''}
        ${!hasAmounts(r) ? '' : `<div class="mm-row" style="justify-content:space-between">${M.label('Cooking for')}${M.stepper(sv, sv === 1 ? 'portion' : 'portions', { action: 'servings', label: 'Portions' })}</div>`}
        <div>${r.ingredients.map((x, k) => M.check(x[0], { qty: qty(x[1], x[2], f), action: 'tick', data: `${id}:${k}`, checked: !!S.ticks[`${id}:${k}`] })).join('')}</div>
        ${r.steps.length ? M.section('Method') : ''}
        <ol class="mm-list mm-stack" style="gap:var(--s-4)">${r.steps.map((s, k) => `<li class="mm-row" style="align-items:flex-start;gap:var(--s-4)">${M.label(String(k + 1).padStart(2, '0'), { strong: true, tag: 'span' })}<p class="mm-body">${M.esc(s)}</p></li>`).join('')}</ol>
        ${r.steps.length ? shotsHtml(r) : ''}
        ${!r.kcal ? '' : `${M.section('Nutrition · per portion')}
        <dl style="margin:0">${[['Energy', r.kcal + ' kcal'], ['Protein', (n.protein ?? '–') + ' g'], ['Carbohydrate', (n.carbs ?? '–') + ' g'], ['  of which sugars', (n.sugars ?? '–') + ' g'], ['Fat', (n.fat ?? '–') + ' g'], ['Fibre', (n.fibre ?? '–') + ' g'], ['Salt', (n.salt ?? '–') + ' g']].map(([k, v]) => M.dataRow(k, v)).join('')}</dl>
        <p class="mm-body-s">Estimated from the ingredients. Adjust in the recipe if you know better.</p>`}
        ${r.note ? M.section('Your note') + M.serif(r.note) : ''}
      </article>
      ${M.actionbar(M.button('+ Menu', { variant: 'secondary', size: 'l', action: 'open-sheet', data: 'addmenu' }) + mainAction(r))}` };
  };

  /* ---- Step timers: any duration named in a step becomes a timer ------------- */
  const NUMW = {
    a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
    одна: 1, один: 1, одну: 1, дві: 2, два: 2, три: 3, чотири: 4, "п'ять": 5, шість: 6, сім: 7, вісім: 8, "дев'ять": 9, десять: 10, одинадцять: 11, дванадцять: 12, тринадцять: 13, чотирнадцять: 14, "п'ятнадцять": 15, шістнадцять: 16, сімнадцять: 17, вісімнадцять: 18, "дев'ятнадцять": 19, двадцять: 20, тридцять: 30, сорок: 40, "п'ятдесят": 50, шістдесят: 60, пів: 0.5,
    однієї: 1, двох: 2, трьох: 3, чотирьох: 4, "п'яти": 5, шести: 6, семи: 7, восьми: 8, "дев'яти": 9, десяти: 10, двадцяти: 20, тридцяти: 30
  };
  const TIME_NUMBER = '(?:\\d+(?:[.,]\\d+)?|' + Object.keys(NUMW).sort((a, b) => b.length - a.length).join('|') + ')';
  const TIME_UNIT = 'hours?|hrs?|h|minutes?|mins?|seconds?|secs?|годин(?:а|у|и)?|год|хвилин(?:а|у|и)?|хв|секунд(?:а|у|и)?|сек';
  const timesIn = (txt) => {
    const re = new RegExp('(?:^|[^\\p{L}\\p{N}])(' + TIME_NUMBER + ')\\s*(?:(?:–|—|-|to|до)\\s*(' + TIME_NUMBER + ')\\s*)?(' + TIME_UNIT + ')(?![\\p{L}\\p{N}])', 'giu');
    const out = []; let m;
    const input = (txt || '').normalize('NFC').replace(/[’ʼ‘]/g, "'");
    while ((m = re.exec(input)) && out.length < 2) {
      const value = (m[2] || m[1]).toLowerCase();
      const n = NUMW[value] ?? Number(value.replace(',', '.'));
      const unit = m[3][0].toLowerCase();
      const multiplier = unit === 'h' || unit === 'г' ? 3600 : unit === 'm' || unit === 'х' ? 60 : 1;
      const sec = Math.round(n * multiplier);
      if (Number.isSafeInteger(sec) && sec > 0 && !out.some((t) => t.sec === sec)) {
        out.push({ sec, label: multiplier === 3600 ? n + ' h' : multiplier === 60 ? n + ' min' : n + ' sec' });
      }
    }
    return out;
  };
  let timerAudio;
  const unlockTimerAudio = () => {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!timerAudio) timerAudio = new Audio();
      if (timerAudio.state === 'suspended') timerAudio.resume().catch(() => {});
    } catch (_) { /* The timer still finishes visibly without audio. */ }
  };
  const beepTimer = () => {
    if (timerAudio?.state !== 'running') return;
    const start = timerAudio.currentTime;
    [0, 0.24, 0.48].forEach((offset) => {
      const t = start + offset;
      const oscillator = timerAudio.createOscillator();
      const volume = timerAudio.createGain();
      oscillator.frequency.value = 740;
      volume.gain.setValueAtTime(0, t);
      volume.gain.linearRampToValueAtTime(0.18, t + 0.025);
      volume.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      oscillator.connect(volume);
      volume.connect(timerAudio.destination);
      oscillator.start(t);
      oscillator.stop(t + 0.19);
    });
  };
  let screenWakeLock, wakeLockPending = false;
  const needsScreenAwake = () => !document.hidden && Object.values(S.timers).some((t) => t.end);
  const syncTimerWakeLock = async () => {
    if (!needsScreenAwake()) {
      const lock = screenWakeLock;
      screenWakeLock = null;
      if (lock) { try { await lock.release(); } catch (_) { /* Already released. */ } }
      return;
    }
    if (screenWakeLock || wakeLockPending || !navigator.wakeLock?.request) return;
    wakeLockPending = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!needsScreenAwake()) { await lock.release(); return; }
      screenWakeLock = lock;
      lock.addEventListener('release', () => { if (screenWakeLock === lock) screenWakeLock = null; });
    } catch (_) { /* The countdown still works without the optional screen lock. */ }
    finally { wakeLockPending = false; }
  };
  document.addEventListener('visibilitychange', syncTimerWakeLock);
  const timerLeft = (t) => (t.end ? Math.max(0, Math.ceil((t.end - Date.now()) / 1000)) : t.left);
  const timerState = (t) => (!t ? 'idle' : t.done ? 'done' : t.end ? 'running' : t.left < t.total ? 'paused' : 'idle');
  const timerHtml = (key, sec, label) => { const t = S.timers[key]; return M.timer({ key, label, left: t ? timerLeft(t) : sec, state: timerState(t) }); };

  screens.cook = (id) => {
    const r = R(id); if (!r?.steps.length) return screens.notfound();
    const k = Math.min(S.step, r.steps.length - 1);
    const last = k === r.steps.length - 1;
    const here = timesIn(r.steps[k]).map((t) => timerHtml(`${id}:${k}:${t.sec}`, t.sec, t.label));
    const elsewhere = Object.entries(S.timers).filter(([key, t]) => key.startsWith(id + ':') && +key.split(':')[1] !== k && (t.end || t.done))
      .map(([key, t]) => timerHtml(key, t.total, `Step ${+key.split(':')[1] + 1} · ${t.label}`));
    const timers = [...here, ...elsewhere];
    return { tab: null, html: `
      ${M.topbar({ left: M.iconButton('close', 'Leave cook mode', { href: '#recipe-' + id }), title: M.label(`Step ${k + 1} of ${r.steps.length}`, { tag: 'span', strong: true }) })}
      <div class="mm-pad mm-stack" style="gap:var(--s-6);padding-top:var(--s-4)">
        ${M.progress(((k + 1) / r.steps.length) * 100, { label: 'Progress' })}
        ${M.label(r.name)}
        <div aria-live="polite">${M.display(r.steps[k], { tag: 'p' })}</div>
        ${timers.length ? `<div class="mm-timers">${timers.join('')}</div>` : ''}
      </div>
      ${M.actionbar(M.button('Back', { variant: 'secondary', size: 'l', action: 'step', data: '-1', disabled: k === 0 }) + M.button(last ? 'Done' : 'Next step', { size: 'l', action: last ? 'cook-done' : 'step', data: last ? id : '1', trailing: last ? 'check' : 'arrow', block: true }))}` };
  };

  /* ---- Collections (Option 2 · index, no photos; drag the number to reorder) */
  const inCol = (cid) => S.recipes.filter((r) => r.collections?.includes(cid));
  screens.collections = () => ({ tab: 'collections', html: `
    ${M.topbar({ left: M.monogram({ href: '#library' }) })}
    <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-4)">
      ${M.display('Collections')}
      ${M.chips([M.chip('All', { href: '#collection-all', count: S.recipes.length }), M.chip('Favourites', { href: '#collection-fav', count: S.recipes.filter((r) => r.fav).length }), M.chip('Unsorted', { href: '#collection-unsorted', count: S.recipes.filter((r) => !r.collections?.length).length })])}
      ${M.section('Hold a number and drag to reorder')}
      <ul class="mm-list" id="cols" aria-label="Collections">${S.collections.map((c, k) => {
        const n = inCol(c.id).length;
        return M.indexRow({ n: k + 1, title: c.name, count: n, countLabel: n === 1 ? 'recipe' : 'recipes', href: '#collection-' + c.id, drag: c.id });
      }).join('')}${M.indexRow({ title: 'New collection', add: true, action: 'open-sheet', data: 'newcol' })}</ul>
    </div>` });

  screens.collection = (cid) => {
    const c = cid === 'all' ? { name: 'All recipes' } : cid === 'fav' ? { name: 'Favourites' } : cid === 'unsorted' ? { name: 'Unsorted' } : S.collections.find((x) => x.id === cid);
    if (!c) return screens.notfound();
    const rs = cid === 'all' ? S.recipes : cid === 'fav' ? S.recipes.filter((r) => r.fav) : cid === 'unsorted' ? S.recipes.filter((r) => !r.collections?.length) : inCol(cid);
    return { tab: 'collections', html: `
      ${M.topbar({ left: M.iconButton('back', 'Back to collections', { href: '#collections' }), right: c.id ? M.iconButton('edit', 'Edit collection', { action: 'open-sheet', data: 'editcol' }) : '' })}
      <div class="mm-pad mm-stack" style="gap:var(--s-3);padding-top:var(--s-4)">
        ${M.label(plural(rs.length, 'recipe'))}
        ${M.display(c.name)}
        ${rs.length ? M.list(rs.map((r) => M.listRow({ href: '#recipe-' + r.id, title: r.name, metaText: recipeSummary(r), media: thumb(r) }))) : M.empty({ title: 'Empty for now', body: 'Recipes you file here will show up on this shelf.', cta: M.button('Add a recipe', { href: '#import' }) })}
      </div>` };
  };

  /* ---- Import --------------------------------------------------------------- */
  screens.import = () => ({ tab: 'import', html: `
    ${M.topbar({ left: M.monogram({ href: '#library' }) })}
    <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-4)">
      ${M.label('Import')}
      ${M.display('Add a recipe')}
      ${M.serif('From a link, a screenshot, or your own hands.')}
      ${M.section('Paste a link')}
      ${M.textField('', { id: 'link', placeholder: 'https://', label: 'Recipe link', icon: 'link', type: 'url' })}
      ${M.textField('', { id: 'link-name', placeholder: 'Name it, if you like', label: 'Recipe name, optional' })}
      ${S.formError ? `<p class="mm-body-s" role="alert">${M.esc(S.formError)}</p>` : ''}
      ${M.button('Save link', { size: 'l', action: 'save-link', trailing: 'check', block: true })}
      ${M.button('Add the recipe now', { variant: 'secondary', action: 'import-link', block: true })}
      <p class="mm-body-s">The link alone is enough. Ingredients and steps can wait.</p>
      ${M.section('Or')}
      ${M.list([
        `<li><label class="mm-listrow" style="cursor:pointer">${M.icon('image')}<span class="mm-listrow__body"><span class="mm-listrow__title">From a screenshot</span>${M.label('Keep it as it is, or let us read it', { tag: 'span' })}</span><input type="file" accept="image/*" multiple class="mm-sr" data-action="import-shot"><span class="mm-listrow__chev">${M.icon('chev', { size: 's' })}</span></label></li>`,
        M.listRow({ href: '#import-manual', title: 'Write it yourself', metaText: 'Start from a blank page', media: M.icon('text') })
      ])}
    </div>` });

  /* One form for a new recipe and for editing. The draft is kept on the device, so a phone call never loses it. */
  const lineFields = (values, kind, label, example) => `
    ${M.section(kind === 'ingredient' ? 'Ingredients' : 'Method')}
    <p class="mm-body-s">${kind === 'ingredient' ? 'Start with the amount and portions will scale. You can paste a whole list.' : 'One step per box. Name a time and cook mode adds a timer.'}</p>
    <div class="mm-stack" style="gap:var(--s-2)">
      ${values.map((value, i) => (kind === 'step' ? M.textArea : M.textField)(value, {
        id: `manual-${kind}-${i}`, label: `${label} ${i + 1}`,
        placeholder: i === 0 ? example : `${label} ${i + 1}`
      })).join('')}
      ${M.button('Add another ' + label.toLowerCase(), { variant: 'secondary', action: 'manual-add-row', data: kind, block: true })}
    </div>`;
  const scanStatus = () => {
    if (S.scan) return `<div class="mm-stack" style="gap:var(--s-2)">${M.label(S.scan.pct < 13 ? 'Getting ready' : 'Reading your photo')}${M.progress(S.scan.pct, { label: 'Reading' })}</div>`;
    return `<p class="mm-body-s">${M.esc(S.draft?.read || S.draft?.id ? 'Scan or paste to add ingredients and steps. Photos are read on this phone and never uploaded.' : 'Photos are read on this phone and never uploaded. Nothing here is required: save now and add the rest any time.')}</p>`;
  };
  const paintScan = () => { const el = document.getElementById('scan'); if (el) el.innerHTML = scanStatus(); };
  /* Adds what was found to what is already there; a name, time or portions typed by hand are never replaced. */
  const fillDraft = (d, text) => {
    const x = window.MM_SCAN.parse(text); const before = JSON.parse(JSON.stringify(d));
    if (!x.ingredients.length && !x.steps.length) { d.read = S.shots.length ? 'No recipe text found. The screenshot is kept, so you can save it as it is.' : 'No recipe found in that text.'; saveDraft(); return; }
    if (!d.name.trim()) d.name = x.name;
    if (!d.time && x.time) d.time = String(x.time);
    if (x.servings && d.servings === 2) d.servings = x.servings;
    const add = (now, more) => { const all = [...now.filter((s) => s.trim()), ...more]; return all.length ? all : ['']; };
    d.ingredientLines = add(d.ingredientLines, x.ingredients); d.stepLines = add(d.stepLines, x.steps); d.error = '';
    d.read = `Found ${plural(x.ingredients.length, 'ingredient')} and ${plural(x.steps.length, 'step')}. Check the amounts: fractions are easy to misread.`;
    saveDraft(); toast('Recipe filled in', () => { if (S.draft === d) { Object.assign(d, before); saveDraft(); } });
  };
  const setShots = (blobs) => { S.shots.forEach((x) => URL.revokeObjectURL(x.url)); S.shots = blobs.map((blob) => ({ blob, url: URL.createObjectURL(blob) })); };
  const keepDraftShots = () => window.MM_SHOTS.put('draft', S.shots.map((x) => x.blob)).catch(() => { /* still in memory */ });
  /* keep: add the pictures to the recipe as well as reading them */
  const addShots = async (files) => {
    const d = S.draft; const more = await Promise.all(files.map(window.MM_SHOTS.shrink));
    if (S.draft !== d) return false;
    setShots([...S.shots.map((x) => x.blob), ...more]); keepDraftShots(); render(); return true;
  };
  const stopScan = () => { S.scanRun = null; S.scan = null; };
  const scan = async (files, keep = true) => {
    const d = S.draft; if (!d || !files.length) return;
    const run = {}; S.scanRun = run; S.scan = { pct: 0 }; d.error = ''; render();
    try {
      if (keep && !(await addShots(files))) return;
      const text = await window.MM_SCAN.read(files, (pct) => { if (S.scanRun === run && S.draft === d) { S.scan = { pct }; paintScan(); } });
      if (S.scanRun !== run) return;
      if (S.draft === d) fillDraft(d, text);
    } catch (e) { d.read = navigator.onLine === false ? 'The first scan needs a connection. After that it works offline.' : 'That photo could not be read. Try a JPEG or PNG, or paste the text.'; }
    finally { if (S.scanRun === run) S.scan = null; }
    if (S.draft === d && /^(import-manual|edit)$/.test(route().name)) render();
  };
  const recipeForm = () => {
    const d = S.draft;
    return { tab: null, html: `
      ${M.topbar({ left: M.iconButton('back', 'Back', { href: d.id ? '#recipe-' + d.id : '#import' }), title: M.label(d.id ? 'Edit recipe' : 'New recipe', { tag: 'span', strong: true }) })}
      <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-4);padding-bottom:var(--s-14)">
        ${M.label(d.source)}
        ${M.display(d.id ? 'Make it yours' : 'Write a recipe')}
        <div class="mm-stack" style="gap:var(--s-3)">
          <div class="mm-pair">${M.fileButton('Scan', { action: 'scan', accept: 'image/*', multiple: true, icon: 'scan', disabled: !!S.scan })}${M.button('Paste text', { variant: 'secondary', action: 'paste-recipe', leading: 'paste', block: true, center: true })}</div>
          <div id="scan" aria-live="polite">${scanStatus()}</div></div>
        ${M.textField(d.name, { id: 'draft-name', placeholder: 'Recipe name', label: 'Recipe name' })}
        <div class="mm-row" style="justify-content:space-between">${M.label('Makes')}${M.stepper(d.servings, d.servings === 1 ? 'portion' : 'portions', { action: 'draft-servings', label: 'Portions' })}</div>
        ${M.textField(d.time, { id: 'draft-time', placeholder: 'Minutes, if you know', label: 'Cooking time in minutes', icon: 'timer', inputmode: 'numeric' })}
        ${M.section('Photos and screenshots')}
        ${S.shots.length ? `<div class="mm-thumbs">${S.shots.map((x, i) => M.thumb({ src: x.url, alt: `photo ${i + 1}`, action: 'shot-remove', data: String(i) })).join('')}</div>` : ''}
        ${M.fileButton(S.shots.length ? 'Add another photo' : 'Add a photo', { action: 'shots-add', accept: 'image/*', multiple: true, icon: 'image' })}
        ${S.shots.length && !S.scan && !d.ingredientLines.some((s) => s.trim()) ? `<div>${M.button('Read the text', { variant: 'ghost', action: 'scan-kept' })}</div>` : ''}
        ${M.section('Link')}
        ${M.textField(d.url, { id: 'draft-link', placeholder: 'https://', label: 'Link to the original', icon: 'link', type: 'url' })}
        ${lineFields(d.ingredientLines, 'ingredient', 'Ingredient', 'e.g. 150 g oats')}
        ${lineFields(d.stepLines, 'step', 'Step', 'e.g. Simmer for 5 minutes')}
        ${M.section('Your note')}
        ${M.textArea(d.note, { id: 'draft-note', placeholder: 'What to remember next time', label: 'Your note' })}
        ${M.section('File it in')}
        ${M.chips(S.collections.map((c) => M.chip(c.name, { pressed: d.cols.includes(c.id), action: 'draft-col', data: c.id })))}
        <p class="mm-body-s">Optional. Unfiled recipes wait in Unsorted.</p>
        ${d.id ? `<div>${M.button('Delete recipe', { variant: 'ghost', action: 'recipe-delete', data: d.id })}</div>` : ''}
      </div>
      ${M.actionbar(`<div class="mm-stack" style="flex:1;gap:var(--s-2)">${d.error ? `<p class="mm-body-s" role="alert">${M.esc(d.error)}</p>` : ''}${M.button(d.id ? 'Save changes' : 'Save to library', { size: 'l', action: 'draft-save', trailing: 'check', block: true })}</div>`)}` };
  };
  screens['import-manual'] = () => {
    if (!S.draft || S.draft.id) { S.draft = newDraft('From my kitchen'); setShots([]); }
    return recipeForm();
  };
  screens.edit = (id) => {
    const r = R(id); if (!r) return screens.notfound();
    if (S.draft?.id !== id) { stopScan(); setShots([]); S.draft = { ...newDraft(r.source), id, name: r.name, servings: r.servings || 2, time: r.time ? String(r.time) : '', note: r.note || '',
      ingredientLines: r.ingredients.length ? r.ingredients.map(ingredientLine) : ['', '', ''], stepLines: r.steps.length ? [...r.steps] : [''], url: r.url || '', cols: [...(r.collections || [])] };
      if (r.shots) { const d = S.draft; window.MM_SHOTS.get(r.shotKey).catch(() => []).then((b) => { if (S.draft === d) { setShots([...b, ...S.shots.map((x) => x.blob)]); render(); } }); } }
    return recipeForm();
  };

  /* ---- Menu ----------------------------------------------------------------- */
  const menu = () => S.menus.find((m) => m.id === S.activeMenu) || S.menus[0];
  screens.menu = () => {
    const m = menu();
    const rs = m.items.map((it, k) => ({ ...it, k, r: R(it.rid) })).filter((x) => x.r);
    const counted = rs.filter((x) => x.r.kcal);
    const kcal = counted.reduce((s, x) => s + x.r.kcal, 0);
    const days = DAYS.filter((d) => rs.some((x) => x.day === d));
    return { tab: 'menu', html: `
      ${M.topbar({ left: M.monogram({ href: '#library' }), right: `<div class="mm-row" style="gap:0">${M.iconButton('edit', 'Edit this menu', { action: 'open-sheet', data: 'editmenu' })}${M.iconButton('plus', 'New menu', { action: 'new-menu' })}</div>` })}
      <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-4)">
        ${M.chips(S.menus.map((x) => M.chip(x.name, { pressed: x.id === m.id, action: 'menu-pick', data: x.id, count: x.items.filter((it) => R(it.rid)).length })))}
        ${M.display(m.name)}
        <div class="mm-row" style="justify-content:space-between">${M.label('Cooking for')}${M.stepper(m.people, m.people === 1 ? 'person' : 'people', { action: 'people', label: 'People' })}</div>
        ${M.stats([[rs.length, 'Dishes'], [days.length, 'Days'], [counted.length ? Math.round(kcal / counted.length) : '–', 'Avg kcal']])}
        ${rs.length ? days.map((d) => M.section(d) + M.list(rs.filter((x) => x.day === d).map((x) =>
          M.listRow({ href: '#recipe-' + x.r.id, title: x.r.name, metaText: recipeSummary(x.r), media: thumb(x.r, 48), trailing: M.iconButton('trash', 'Remove ' + x.r.name + ' from menu', { action: 'menu-remove', data: String(x.k) }) })))).join('')
          : M.empty({ title: 'Nothing planned yet', body: 'Add recipes from any recipe page with “+ Menu”.', cta: M.button('Browse recipes', { variant: 'secondary', href: '#search' }) })}
        ${rs.length ? M.button('Make grocery list', { size: 'l', href: '#grocery', trailing: 'cart', block: true }) : ''}
      </div>` };
  };

  /* ---- Grocery -------------------------------------------------------------- */
  const aisleOf = (name) => { const n = name.toLowerCase(); const k = Object.keys(D.aisles).find((a) => n.includes(a)); return k ? D.aisles[k] : 'Other'; };
  const isPantry = (name) => D.pantry.some((p) => name.toLowerCase().includes(p));
  screens.grocery = () => {
    const m = menu();
    const items = {};
    m.items.forEach((it) => { const r = R(it.rid); if (!r) return; const f = m.people / r.servings;
      r.ingredients.forEach(([name, a, u]) => { const label = name.split(',')[0].trim(); const key = label.toLowerCase();
        const e = items[key] || (items[key] = { name: label, amounts: {}, exact: true, recipes: [], aisle: aisleOf(label), pantry: isPantry(label) });
        if (a) e.amounts[u] = (e.amounts[u] || 0) + a * f;
        if (f !== 1) e.exact = false; e.recipes.push(r.name); }); });
    const total = (x) => Object.entries(x.amounts).map(([u, a]) => `${fmtAmt(a, u, x.exact)}${u ? ' ' + u : ''}`).join(' + ');
    const all = Object.values(items);
    const buy = all.filter((x) => !x.pantry), pantry = all.filter((x) => x.pantry);
    const ck = S.grocery[m.id] || {};
    const done = buy.filter((x) => ck[x.name]).length;
    const row = (x) => M.check(x.name, { checked: !!ck[x.name], qty: total(x), action: 'grocery-check', data: x.name });
    let body;
    if (S.groceryView === 'aisle') {
      const groups = [...new Set(buy.map((x) => x.aisle))].sort();
      body = groups.map((g) => M.section(g) + buy.filter((x) => x.aisle === g).map(row).join('')).join('');
    } else {
      const names = [...new Set(buy.flatMap((x) => x.recipes))];
      body = names.map((n) => M.section(n) + buy.filter((x) => x.recipes.includes(n)).map(row).join('')).join('');
    }
    return { tab: 'menu', html: `
      ${M.topbar({ left: M.iconButton('back', 'Back to menu', { href: '#menu' }) })}
      <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-4)">
        ${M.label(`${m.name} · ${plural(m.people, 'person', 'people')}`)}
        ${M.display('Grocery list')}
        <div class="mm-stack" style="gap:var(--s-2)">${M.label(`${done} of ${buy.length} in the basket`, { strong: true })}${M.progress(buy.length ? (done / buy.length) * 100 : 0, { label: 'Shopping progress' })}</div>
        ${M.segmented([{ value: 'aisle', label: 'By aisle' }, { value: 'recipe', label: 'By recipe' }], S.groceryView, { action: 'grocery-view', label: 'Group by' })}
        <div>${body || M.empty({ title: 'Nothing to buy yet', body: 'Plan a dish or two and the list writes itself.', cta: M.button('Back to menu', { variant: 'secondary', href: '#menu' }) })}</div>
        ${pantry.length ? M.section('Probably in your pantry') + '<p class="mm-body-s">Tick only if you need to buy it.</p>' + pantry.map(row).join('') : ''}
      </div>` };
  };

  /* ---- Sign in (preview until the backend is connected; nothing is sent) ------ */
  const previewNote = '<p class="mm-body-s">Preview: accounts are not connected yet, so nothing you type here is sent.</p>';
  const formError = () => (S.formError ? `<p class="mm-body-s" role="alert">${M.esc(S.formError)}</p>` : '');
  const signinPage = (back, body) => ({ tab: null, html: `
    ${M.topbar({ left: M.iconButton('back', 'Back', { href: back }) })}
    <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-10)">${body}</div>` });
  screens.signin = () => signinPage('#me', `
    ${M.label('Your account')}
    ${M.display('Take your cookbook with you')}
    ${M.serif('Sign in to keep your recipes safe and open them on any device.')}
    <div class="mm-stack" style="gap:var(--s-3);padding-top:var(--s-4)">
      ${M.textField(S.email, { id: 'signin-email', placeholder: 'you@example.com', label: 'Email address', type: 'email', autocomplete: 'email' })}
      ${formError()}
      ${M.button('Email me a code', { size: 'l', action: 'signin-send', trailing: 'arrow', block: true })}
      ${M.button('Continue with Google', { variant: 'secondary', size: 'l', action: 'signin-google', block: true })}
    </div>
    <p class="mm-body-s">No password to remember. Recipes already on this device come with you.</p>
    <div>${M.button('Not invited yet?', { variant: 'ghost', href: '#signin-invite' })}</div>
    ${previewNote}`);
  screens['signin-code'] = () => signinPage('#signin', `
    ${M.label('One more step')}
    ${M.display('Check your email')}
    ${M.serif(`Enter the six digits we sent to ${S.email || 'your email'}.`)}
    <div class="mm-stack" style="gap:var(--s-3);padding-top:var(--s-4)">
      ${M.textField('', { id: 'signin-code', placeholder: '000000', label: 'Six digit code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6 })}
      ${formError()}
      ${M.button('Sign in', { size: 'l', action: 'signin-verify', trailing: 'check', block: true })}
    </div>
    <div>${M.button('Use another email', { variant: 'ghost', href: '#signin' })}</div>
    ${previewNote}`);
  screens['signin-invite'] = () => signinPage('#signin', `
    ${M.label('By invitation')}
    ${M.display('A small table, for now')}
    ${M.serif('Accounts are open to a few invited cooks while Misemio is young.')}
    <p class="mm-body">You can use everything without an account. Your recipes stay on this device, and they will move with you once you are invited.</p>
    ${M.button('Keep cooking', { size: 'l', href: '#library', trailing: 'arrow', block: true })}`);

  /* ---- Me ------------------------------------------------------------------- */
  screens.me = () => ({ tab: 'me', html: `
    ${M.topbar({ left: M.monogram({ href: '#library' }) })}
    <div class="mm-pad mm-stack" style="gap:var(--s-4);padding-top:var(--s-4)">
      ${M.label('Misemio · my own cookbook')}
      ${M.display('Your kitchen')}
      ${M.stats([[S.recipes.length, 'Recipes'], [S.collections.length, 'Shelves'], [S.menus.length, 'Menus']])}
      ${M.section('Preferences')}
      <label class="mm-listrow mm-listrow--plain" for="dark"><span class="mm-listrow__body"><span class="mm-body">Dark kitchen</span>${M.label('Deep sage, for evenings', { tag: 'span' })}</span>${M.toggle('dark', S.theme === 'dark', { action: 'theme' })}</label>
      ${M.section('Account')}
      ${M.list([M.listRow({ href: '#signin', title: 'Sign in', metaText: 'By invitation · preview', media: M.icon('me') })])}
      ${M.section('Your recipes are yours')}
      <p class="mm-body-s">Everything stays on this device. Keep a backup file somewhere safe, or use it to move to another phone.</p>
      ${M.button('Save a backup file', { variant: 'secondary', action: 'export', block: true })}
      ${M.fileButton('Restore from a backup', { action: 'restore', accept: '.json,application/json' })}
      ${M.section('Sample recipes')}
      ${sampleCount() ? M.button('Remove sample recipes', { variant: 'ghost', action: 'samples-remove' }) : ''}
      ${sampleCount() < D.recipes.length ? M.button('Bring back sample recipes', { variant: 'ghost', action: 'samples-restore' }) : ''}
      ${M.section('For designers')}
      ${M.list([M.listRow({ href: 'ds/index.html', title: 'Design system', metaText: 'Tokens, components and rules · v' + M.VERSION, media: M.icon('collections') })])}
      ${M.button('Replay welcome screen', { variant: 'ghost', action: 'splash-show' })}
    </div>` });

  screens.notfound = () => ({ tab: null, html: `${M.topbar({ left: M.iconButton('back', 'Back', { href: '#library' }) })}<div class="mm-pad">${M.empty({ title: 'This page wandered off', cta: M.button('Back to library', { href: '#library' }) })}</div>` });

  /* ================================ SHEETS ================================== */
  const sheets = {
    sort: () => M.sheet({ title: 'Sort by', body: `<div role="menu">${SORTS.map(([k, l]) => M.option(l, S.sort === k, { action: 'sort', data: k })).join('')}</div>` }),
    filter: () => {
      const n = (() => { const keep = S.q; return searchResults().length; })();
      return M.sheet({ title: 'Filters', body: `<div class="mm-stack" style="gap:var(--s-5);padding-top:var(--s-3)">${M.chips(FILTERS.map(([k, l]) => M.chip(l, { pressed: !!S.filters[k], action: 'filter', data: k })))}
        <div class="mm-row">${M.button('Clear', { variant: 'ghost', action: 'clear-filters' })}${M.button(`Show ${plural(n, 'recipe')}`, { action: 'close-sheet', block: true })}</div></div>` });
    },
    addmenu: () => {
      const id = currentId();
      return M.sheet({ title: 'Add to menu', body: `<div class="mm-stack" style="gap:var(--s-4);padding-top:var(--s-3)">
        <div role="menu">${S.menus.map((m) => M.option(`${m.name} · ${plural(m.people, 'person', 'people')}`, (S.addMenu || S.activeMenu) === m.id, { action: 'addmenu-pick', data: m.id })).join('')}</div>
        ${M.label('Which day')}${M.chips(DAYS.map((d) => M.chip(d, { pressed: S.addDay === d, action: 'addmenu-day', data: d })))}
        ${M.button('Add to menu', { size: 'l', action: 'addmenu-go', data: id, block: true })}</div>` });
    },
    editcol: () => { const c = S.collections.find((x) => x.id === currentId()); if (!c) return '';
      return M.sheet({ title: 'Edit collection', body: `<div class="mm-stack" style="gap:var(--s-4);padding-top:var(--s-3)">${M.textField(c.name, { id: 'editcol-name', placeholder: 'Collection name', label: 'Collection name' })}${M.button('Save', { size: 'l', action: 'editcol-go', data: c.id, block: true })}${M.button('Delete collection', { variant: 'ghost', action: 'col-delete', data: c.id })}<p class="mm-body-s">Its recipes stay in your library.</p></div>` }); },
    editmenu: () => { const m = menu();
      return M.sheet({ title: 'Edit menu', body: `<div class="mm-stack" style="gap:var(--s-4);padding-top:var(--s-3)">${M.textField(m.name, { id: 'editmenu-name', placeholder: 'Menu name', label: 'Menu name' })}${M.button('Save', { size: 'l', action: 'editmenu-go', block: true })}${S.menus.length > 1 ? M.button('Delete menu', { variant: 'ghost', action: 'menu-delete' }) : ''}</div>` }); },
    newcol: () => M.sheet({ title: 'New collection', body: `<div class="mm-stack" style="gap:var(--s-4);padding-top:var(--s-3)">${M.textField('', { id: 'col-name', placeholder: 'e.g. Feeding friends', label: 'Collection name' })}${M.button('Create', { size: 'l', action: 'newcol-go', block: true })}</div>` })
  };

  /* ================================ RENDER ================================== */
  const route = () => {
    const h = (location.hash || '#library').slice(1);
    if (h === 'ds') { location.href = 'ds/index.html'; return { name: 'library' }; }
    const m = h.match(/^(recipe|cook|collection|edit)-(.+)$/);
    if (m) return { name: m[1], arg: m[2] };
    return { name: screens[h] ? h : 'notfound' };
  };
  const currentId = () => route().arg;

  /* ---- Motion: every action redraws the screen, so only what is really new may move.
     Looks live in components.css (Motion); here we only say what came, what left and from which side. */
  const DEPTH = { search: 1, collection: 1, grocery: 1, 'import-manual': 1, signin: 1, 'signin-code': 2, 'signin-invite': 2, recipe: 2, cook: 3, edit: 3 };
  const drawn = { route: null, sheet: null, pick: 0, step: 0, toast: null, fav: null };
  const leave = (nodes) => nodes.filter(Boolean).forEach((el) => {
    el.classList.remove('is-entering'); el.classList.add('is-leaving'); el.inert = true;
    [el, ...el.querySelectorAll('[id]')].forEach((x) => x.removeAttribute('id'));
    document.body.append(el);
    const off = () => el.remove(); el.addEventListener('animationend', (e) => { if (e.target === el) off(); }); setTimeout(off, 600);
  });
  const enter = (els, x, y) => els.forEach((el, i) => { el.classList.add('mm-enter'); el.style.setProperty('--i', Math.min(i, 7)); el.style.setProperty('--dx', x); el.style.setProperty('--dy', y); });
  const beforeDraw = () => { if (drawn.sheet && !S.sheet) leave([...document.querySelectorAll('#app > .mm-scrim, #app > .mm-sheet')]); };
  const afterDraw = (rt) => {
    const key = `${rt.name}-${rt.arg || ''}`, screen = $app.firstElementChild, all = (q) => [...screen.querySelectorAll(q)];
    if (key !== drawn.route) {
      const by = (DEPTH[rt.name] || 0) - drawn.depth;
      const parts = [...screen.children].filter((el) => !el.matches('.mm-topbar, .mm-actionbar')).flatMap((el) => (el.matches('.mm-stack') ? [...el.children] : [el]));
      if (drawn.route) enter(parts, by > 0 ? 'var(--s-6)' : by < 0 ? 'calc(var(--s-6) * -1)' : '0px', by ? '0px' : 'var(--s-4)');
    } else if (rt.name === 'library' && S.pick !== drawn.pick) enter(all('.mm-picks__main > :not(:last-child)'), '0px', S.pick > drawn.pick ? 'var(--s-6)' : 'calc(var(--s-6) * -1)');
    else if (rt.name === 'cook' && S.step !== drawn.step) enter(all('[aria-live], .mm-timers'), S.step > drawn.step ? 'var(--s-8)' : 'calc(var(--s-8) * -1)', '0px');
    if (S.sheet && S.sheet !== drawn.sheet) document.querySelectorAll('#app > .mm-scrim, #app > .mm-sheet').forEach((el) => el.classList.add('is-entering'));
    if (S.toast && S.toastKey !== drawn.toast) document.querySelector('#app > .mm-toast')?.classList.add('is-entering');
    if (drawn.fav) { all('[data-action=fav][aria-pressed=true] svg').forEach((el) => el.classList.add('mm-popped')); drawn.fav = null; }
    Object.assign(drawn, { route: key, depth: DEPTH[rt.name] || 0, sheet: S.sheet, pick: S.pick, step: S.step, toast: S.toast ? S.toastKey : null });
  };
  /* Bars and the rail travel from where they were instead of jumping */
  const TRAVEL = [['.mm-progress > span', 'width'], ['.mm-rail__seg', 'top']];
  const travelFrom = () => TRAVEL.map(([q, p]) => document.querySelector('#app ' + q)?.style[p]);
  const travel = (from) => TRAVEL.forEach(([q, p], i) => { const el = document.querySelector('#app ' + q), to = el?.style[p];
    if (!el || !from[i] || from[i] === to) return;
    el.style[p] = from[i]; el.getBoundingClientRect(); el.style[p] = to; });

  let toastTimer;
  const render = () => {
    document.documentElement.dataset.theme = S.theme;
    const rt = route();
    const out = screens[rt.name](rt.arg);
    const from = travelFrom(); beforeDraw();
    $app.innerHTML = `<div class="mm-screen${out.fit ? ' mm-screen--fit' : ''}">${out.html}</div>${out.tab ? M.tabbar(out.tab) : ''}${S.sheet && sheets[S.sheet] ? sheets[S.sheet]() : ''}${S.toast ? M.toast(S.toast, { undo: !!S.undo }) : ''}`;
    bindDrag();
    document.querySelectorAll('.mm-field textarea').forEach(grow);
    /* Swiping changes the pick only when the whole pick fits; on a very short screen the page scrolls instead. */
    const picksEl = document.querySelector('.mm-picks');
    if (picksEl) picksEl.classList.toggle('mm-picks--scroll', document.documentElement.scrollHeight > window.innerHeight + 2);
    const bar = document.querySelector('meta[name=theme-color]');
    if (bar) bar.content = getComputedStyle(document.body).backgroundColor;
    travel(from); afterDraw(rt);
  };
  const grow = (el) => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
  /* Toasts come and go on their own, so they never redraw the screen under someone who is typing. */
  const paintToast = () => {
    const old = document.querySelector('#app > .mm-toast');
    if (S.toast) { old?.remove(); $app.insertAdjacentHTML('beforeend', M.toast(S.toast, { undo: !!S.undo })); $app.lastElementChild.classList.add('is-entering'); drawn.toast = S.toastKey; }
    else { leave([old]); drawn.toast = null; }
  };
  const toast = (msg, undo) => {
    S.toast = msg; S.toastKey = (S.toastKey || 0) + 1; S.undo = undo || null; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { S.toast = null; S.undo = null; paintToast(); }, 5000);
  };
  const go = (h) => { if (location.hash === h) render(); else location.hash = h; };

  /* ================================ ACTIONS ================================= */
  const A = {
    rail: (d) => { S.pick += +d; },
    'open-sheet': (k) => { S.sheet = k; },
    'close-sheet': () => { S.sheet = null; },
    sort: (k) => { S.sort = k; S.sheet = null; },
    filter: (k) => { S.filters[k] = !S.filters[k]; },
    'filter-off': (k) => { S.filters[k] = false; },
    'clear-filters': () => { S.filters = {}; },
    fav: (id) => { const r = R(id); r.fav = !r.fav; drawn.fav = r.fav; save(); toast(r.fav ? 'Added to favourites' : 'Removed from favourites', () => { r.fav = !r.fav; save(); }); },
    servings: (d) => { const id = currentId(); const r = R(id); S.servings[id] = Math.max(1, Math.min(24, (S.servings[id] || r.servings) + +d)); },
    step: (d) => { S.step = Math.max(0, S.step + +d); },
    timer: (key) => {
      const sec = +key.split(':')[2]; const t = S.timers[key] || (S.timers[key] = { total: sec, left: sec, end: null, done: false, label: timesIn(R(key.split(':')[0]).steps[+key.split(':')[1]]).find((x) => x.sec === sec)?.label || M.clock(sec) });
      if (t.done) { t.done = false; t.left = t.total; }
      if (t.end) { t.left = timerLeft(t); t.end = null; } else { unlockTimerAudio(); t.end = Date.now() + t.left * 1000; }
      syncTimerWakeLock();
    },
    'timer-reset': (key) => { delete S.timers[key]; syncTimerWakeLock(); },
    'cook-done': (id) => { S.step = 0; Object.keys(S.ticks).filter((k) => k.startsWith(id + ':')).forEach((k) => delete S.ticks[k]); toast('Nicely done. Enjoy it.', null); go('#recipe-' + id); },
    'menu-pick': (id) => { S.activeMenu = id; save(); },
    'new-menu': () => { const id = 'm' + Date.now(); S.menus.push({ id, name: 'New menu', people: 2, items: [] }); S.activeMenu = id; S.sheet = 'editmenu'; save(); },
    people: (d) => { const m = menu(); m.people = Math.max(1, Math.min(24, m.people + +d)); save(); },
    'editmenu-go': () => { const v = field('editmenu-name'); if (!v) return; menu().name = v; S.sheet = null; save(); },
    'menu-delete': () => { const m = menu(); const i = S.menus.indexOf(m); S.menus.splice(i, 1); S.activeMenu = S.menus[0].id; S.sheet = null; save();
      toast(`Deleted ${m.name}`, () => { S.menus.splice(i, 0, m); S.activeMenu = m.id; save(); }); },
    'editcol-go': (id) => { const v = field('editcol-name'); if (!v) return; S.collections.find((c) => c.id === id).name = v; S.sheet = null; save(); },
    'col-delete': (id) => { const i = S.collections.findIndex((c) => c.id === id); const [c] = S.collections.splice(i, 1); S.sheet = null; save();
      const had = S.recipes.filter((r) => r.collections?.includes(id)); had.forEach((r) => { r.collections = r.collections.filter((x) => x !== id); }); save();
      toast(`Deleted ${c.name}`, () => { S.collections.splice(i, 0, c); had.forEach((r) => r.collections.push(id)); save(); }); go('#collections'); },
    'recipe-delete': (id) => { const i = S.recipes.findIndex((r) => r.id === id); const [r] = S.recipes.splice(i, 1); S.draft = null; saveDraft(); save(); S.from = '#library';
      toast(`Deleted ${r.name}`, () => { S.recipes.splice(i, 0, r); save(); }); go('#library'); },
    tick: (key) => { S.ticks[key] = !S.ticks[key]; },
    'signin-send': () => { const v = field('signin-email'); S.email = v; if (!/^\S+@\S+\.\S+$/.test(v)) { S.formError = 'Enter an email address, like you@example.com.'; focusField('signin-email'); return; } go('#signin-code'); },
    'signin-verify': () => { if (!/^\d{6}$/.test(field('signin-code'))) { S.formError = 'The code has six digits.'; focusField('signin-code'); return; } S.email = ''; toast('That is the whole flow. Accounts open soon.', null); go('#me'); },
    'signin-google': () => { toast('Google sign-in is not connected yet.', null); },
    'menu-remove': (k) => { const m = menu(); const [it] = m.items.splice(+k, 1); save(); toast(`Removed ${R(it.rid)?.name}`, () => { m.items.splice(+k, 0, it); save(); }); },
    'addmenu-pick': (id) => { S.addMenu = id; },
    'addmenu-day': (d) => { S.addDay = d; },
    'addmenu-go': (rid) => { const m = S.menus.find((x) => x.id === (S.addMenu || S.activeMenu)); m.items.push({ rid, day: S.addDay }); save(); S.sheet = null;
      toast(`Added to ${m.name} · ${S.addDay}`, () => { m.items.pop(); save(); }); },
    'grocery-view': (v) => { S.groceryView = v; },
    'grocery-check': (name) => { const m = menu(); const c = S.grocery[m.id] || (S.grocery[m.id] = {}); c[name] = !c[name]; save(); },
    'newcol-go': () => { const v = (document.getElementById('col-name')?.value || '').trim(); if (!v) return; const c = { id: 'c' + Date.now(), name: v }; S.collections.push(c); S.sheet = null; save();
      toast(`Created “${v}”`, () => { S.collections = S.collections.filter((x) => x !== c); save(); }); },
    'save-link': () => { const u = linkIn(field('link')); if (!u) { S.formError = 'Paste a link first.'; focusField('link'); return; }
      const host = u.hostname.replace(/^www\./, '');
      const r = blankRecipe({ name: field('link-name') || `Recipe from ${host}`, source: 'From ' + host, url: u.href });
      keepRecipe(r, 'Link saved'); },
    'scan-kept': () => { scan(S.shots.map((x) => x.blob), false); },
    'shot-remove': (i) => { const old = S.shots.map((x) => x.blob); setShots(old.filter((_, k) => k !== +i)); keepDraftShots(); const d = S.draft;
      toast('Photo removed', () => { if (S.draft === d) { setShots(old); keepDraftShots(); } }); },
    'import-link': () => { const u = linkIn(field('link')); const name = field('link-name'); if (!u) { S.formError = 'Paste a link first.'; focusField('link'); return; }
      startDraft('From ' + u.hostname.replace(/^www\./, ''), u.href); S.draft.name = name; saveDraft(); },
    'manual-add-row': (kind) => {
      const rows = kind === 'ingredient' ? S.draft.ingredientLines : S.draft.stepLines;
      focusField(`manual-${kind}-${rows.push('') - 1}`); saveDraft();
    },
    'paste-recipe': async () => {
      let text = ''; try { text = await navigator.clipboard.readText(); } catch (e) { /* the browser said no */ }
      if (text.trim()) fillDraft(S.draft, text); else { S.draft.read = 'Copy the recipe text first, then tap Paste text and allow it.'; saveDraft(); }
    },
    'draft-servings': (d) => { S.draft.servings = Math.max(1, Math.min(24, S.draft.servings + +d)); saveDraft(); },
    'draft-col': (id) => { const c = S.draft.cols; const i = c.indexOf(id); i >= 0 ? c.splice(i, 1) : c.push(id); saveDraft(); },
    'draft-save': async () => {
      const d = S.draft; if (!d) return;
      const clean = (rows) => rows.map((s) => s.trim()).filter(Boolean);
      const name = d.name.trim(), lines = clean(d.ingredientLines), steps = clean(d.stepLines);
      const fail = (msg, id) => { S.toast = null; d.error = msg; focusField(id); };
      /* Any one thing is enough: a link, a screenshot, or just a name. */
      if (!name && !d.url && !S.shots.length && !lines.length && !steps.length) return fail('Add any one thing first: a name, a photo or a link.', 'draft-name');
      const link = d.url.trim() ? linkIn(d.url.trim()) : null;
      if (d.url.trim() && !link) return fail('That link does not look right. Fix it or clear it.', 'draft-link');
      const url = link ? link.href : ''; const host = link?.hostname.replace(/^www\./, '');
      const title = name || (host ? `Recipe from ${host}` : S.shots.length ? 'Recipe from a screenshot' : 'Untitled recipe');
      const old = d.id ? R(d.id) : null;
      const base = old || blankRecipe({ name: title, source: d.source, url }); const id = base.id;
      const blobs = S.shots.map((x) => x.blob); let shotKey = '';
      if (blobs.length) {
        shotKey = id + ':' + Date.now().toString(36);
        try { await window.MM_SHOTS.put(shotKey, blobs); } catch (e) { d.error = 'This device could not keep the screenshot. Your entries are still here.'; return; }
      }
      const r = { ...base, url, shots: blobs.length, shotKey, name: title, servings: d.servings, time: parseInt(d.time, 10) || null, ingredients: lines.map(parseIngredient), steps, note: d.note.trim(), collections: d.cols };
      const before = S.recipes;
      const recipes = old ? before.map((x) => (x.id === id ? r : x)) : [r, ...before];
      if (!store.set('recipes', recipes)) { d.error = 'This device could not save your recipe. Your entries are still here.'; return; }
      S.recipes = recipes; S.draft = null; stopScan(); setShots([]); keepDraftShots(); saveDraft(); delete S.servings[id];
      toast(old ? 'Changes saved' : 'Saved to your library', () => { S.recipes = before; save(); if (!old) go('#library'); }); go('#recipe-' + id); },
    theme: () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; save(); },
    export: async () => {
      const shots = {};
      for (const r of S.recipes.filter((x) => x.shots)) { try { shots[r.shotKey] = await Promise.all((await window.MM_SHOTS.get(r.shotKey)).map(window.MM_SHOTS.toDataUrl)); } catch (e) { /* the recipe itself still goes in */ } }
      const text = JSON.stringify({ app: 'misemio', version: 2, recipes: S.recipes, collections: S.collections, menus: S.menus, shots }, null, 2);
      const file = new File([text], `misemio-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Backup file saved', null);
    },
    'samples-remove': () => { const before = S.recipes; const own = new Set(D.recipes.map((r) => r.id)); S.recipes = before.filter((r) => !own.has(r.id)); S.pick = 0; save();
      toast('Sample recipes removed', () => { S.recipes = before; save(); }); },
    'samples-restore': () => { const before = S.recipes; S.recipes = [...before, ...JSON.parse(JSON.stringify(D.recipes)).filter((r) => !R(r.id))]; save();
      toast('Sample recipes are back', () => { S.recipes = before; save(); }); },
    undo: () => { const u = S.undo; S.toast = null; S.undo = null; clearTimeout(toastTimer); if (u) u(); }
  };
  const field = (id) => (document.getElementById(id)?.value || '').trim();
  const focusField = (id) => requestAnimationFrame(() => document.getElementById(id)?.focus());
  const newDraft = (source, url = '') => ({ id: null, source, url, name: '', servings: 2, time: '', note: '', ingredientLines: ['', '', ''], stepLines: [''], cols: [], error: '', read: '' });
  const startDraft = (source, url) => { S.draft = newDraft(source, url); stopScan(); setShots([]); keepDraftShots(); saveDraft(); go('#import-manual'); };
  /* Links often arrive with words around them ("Look at this: https://…") or without https:// */
  const linkIn = (v) => { const m = v.match(/https?:\/\/\S+/i); return webUrl(m ? m[0] : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) ? 'https://' + v : ''); };
  const blankRecipe = ({ name, source, url }) => ({ id: (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'recipe') + '-' + Date.now().toString(36),
    name, source, url, manual: true, tone: 1 + (S.recipes.length % 4), servings: 2, time: null, kcal: null, added: new Date().toISOString().slice(0, 10), fav: false, blurb: '', nutrition: {},
    ingredients: [], steps: [], note: '', collections: [], shots: 0, shotKey: '' });
  const keepRecipe = (r, message) => { const before = S.recipes; const recipes = [r, ...before];
    if (!store.set('recipes', recipes)) { S.formError = 'This device could not save that.'; return; }
    S.recipes = recipes; toast(message, () => { S.recipes = before; save(); go('#library'); }); go('#recipe-' + r.id); };
  const sampleCount = () => D.recipes.filter((r) => R(r.id)).length;
  const restore = async (file) => {
    try {
      const x = JSON.parse(await file.text());
      const okRecipe = (r) => r && typeof r.id === 'string' && typeof r.name === 'string' && Array.isArray(r.ingredients) && r.ingredients.every((i) => Array.isArray(i) && typeof i[0] === 'string') && Array.isArray(r.steps) && r.steps.every((s) => typeof s === 'string');
      const okNamed = (c) => c && typeof c.id === 'string' && typeof c.name === 'string';
      if (!Array.isArray(x.recipes) || !x.recipes.every(okRecipe) || !(x.collections || []).every(okNamed) || !(x.menus || []).every((m) => okNamed(m) && Array.isArray(m.items))) throw new Error('shape');
      for (const [key, list] of Object.entries(x.shots || {})) if (Array.isArray(list) && list.length) { await window.MM_SHOTS.put(key, list.map(window.MM_SHOTS.fromDataUrl)); delete S.shotUrls[key]; }
      const snap = { recipes: S.recipes, collections: S.collections, menus: S.menus, activeMenu: S.activeMenu };
      /* Add to what is here; the backup wins where both have the same item. */
      const merge = (now, then) => [...then, ...now.filter((a) => !then.some((b) => b.id === a.id))];
      S.recipes = merge(S.recipes, x.recipes.map((r) => ({ ...r, servings: +r.servings || 2, time: +r.time || null, kcal: +r.kcal || null, added: String(r.added || ''), source: String(r.source || 'From a backup') })));
      S.collections = merge(S.collections, x.collections || []);
      S.menus = merge(S.menus, (x.menus || []).map((m) => ({ ...m, people: +m.people || 2 })));
      save(); toast(`Restored ${plural(x.recipes.length, 'recipe')}`, () => { Object.assign(S, snap); save(); });
    } catch (e) { toast('That file is not a Misemio backup.', null); }
    render();
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.matches('input')) return;
    const fn = A[el.dataset.action]; if (!fn) return;
    e.preventDefault();
    Promise.resolve(fn(el.dataset.arg)).then(render);
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.action === 'import-shot' && el.files?.[0]) { const files = [...el.files]; startDraft('From a screenshot'); scan(files); return; }
    if (el.dataset.action === 'shots-add' && el.files?.length) { addShots([...el.files]).catch(() => { toast('That photo could not be opened. Try a JPEG or PNG.', null); render(); }); return; }
    if (el.dataset.action === 'scan' && el.files?.length) { scan([...el.files]); return; }
    if (el.dataset.action === 'restore' && el.files?.[0]) { restore(el.files[0]); return; }
    if (el.matches('input[type=checkbox][data-action]')) { A[el.dataset.action]?.(el.dataset.arg); render(); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'q') { S.q = e.target.value; const box = document.getElementById('results'); if (box) box.innerHTML = resultsHtml(); }
    if (e.target.matches('.mm-field textarea')) grow(e.target);
    if (!S.draft) return;
    if (S.draft.error) { S.draft.error = ''; document.querySelector('.mm-actionbar [role=alert]')?.remove(); }
    const own = { 'draft-name': 'name', 'draft-time': 'time', 'draft-note': 'note', 'draft-link': 'url' }[e.target.id];
    if (own) { S.draft[own] = e.target.value; saveDraft(); }
    const line = e.target.id?.match(/^manual-(ingredient|step)-(\d+)$/);
    if (line) { (line[1] === 'ingredient' ? S.draft.ingredientLines : S.draft.stepLines)[+line[2]] = e.target.value; saveDraft(); }
  });
  /* Pasting a whole list fills one box per line */
  document.addEventListener('paste', (e) => {
    const line = e.target.id?.match(/^manual-(ingredient|step)-(\d+)$/); if (!line || !S.draft) return;
    const rows = (e.clipboardData?.getData('text') || '').split(/\r?\n/).map((s) => s.replace(line[1] === 'step' ? /^\s*(?:[-•*▢☐]\s*|\d+[.)]\s+)/ : /^\s*[-•*▢☐]\s*/, '').trim()).filter(Boolean);
    if (rows.length < 2) return;
    e.preventDefault();
    const all = line[1] === 'ingredient' ? S.draft.ingredientLines : S.draft.stepLines; const at = +line[2];
    all.splice(at, all[at]?.trim() ? 0 : 1, ...rows);
    for (let i = all.length - 1; i >= at + rows.length; i--) if (!all[i].trim()) all.splice(i, 1);
    saveDraft(); render(); focusField(`manual-${line[1]}-${at + rows.length - 1}`);
  });
  const ENTER = { link: 'save-link', 'link-name': 'save-link', 'col-name': 'newcol-go', 'editcol-name': 'editcol-go', 'editmenu-name': 'editmenu-go', 'signin-email': 'signin-send', 'signin-code': 'signin-verify' };
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (ENTER[e.target.id]) { e.preventDefault(); A[ENTER[e.target.id]](currentId()); render(); }
    else if (e.target.id === 'q') e.target.blur();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.sheet) { S.sheet = null; render(); }
    const h = e.target.closest?.('[data-drag]');
    if (h && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveCol(h.dataset.drag, e.key === 'ArrowUp' ? -1 : 1); render(); document.querySelector(`[data-drag="${h.dataset.drag}"]`)?.focus(); }
  });

  /* ---- Today's pick: scroll, swipe or arrow keys move to the next pick ---- */
  let sy = null;
  document.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-swipe]')) sy = e.clientY; });
  document.addEventListener('pointerup', (e) => { if (sy === null) return; const d = e.clientY - sy; sy = null;
    if (d < -40) { S.pick += 1; render(); } else if (d > 40) { S.pick -= 1; render(); } });
  // Wheel / trackpad: one pick per gesture (momentum is swallowed while locked)
  let wheelAcc = 0, wheelLock = false;
  document.addEventListener('wheel', (e) => {
    if (!e.target.closest('[data-swipe]')) return;
    e.preventDefault();
    if (wheelLock) { wheelAcc = 0; return; }
    wheelAcc += e.deltaY;
    if (Math.abs(wheelAcc) > 40) { S.pick += wheelAcc > 0 ? 1 : -1; wheelAcc = 0; wheelLock = true; setTimeout(() => { wheelLock = false; }, 650); render(); }
  }, { passive: false });
  document.addEventListener('keydown', (e) => {
    if (route().name !== 'library' || document.querySelector('.mm-splash') || e.target.closest?.('input, textarea, [role=button], button, a')) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); S.pick += 1; render(); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); S.pick -= 1; render(); }
  });

  /* ---- timer tick: update digits in place; on finish, toast + re-render ------- */
  setInterval(() => {
    let finished = null;
    Object.entries(S.timers).forEach(([key, t]) => {
      if (!t.end) return;
      const left = timerLeft(t);
      const el = document.querySelector(`[data-timer="${key}"]`); if (el) el.textContent = M.clock(left);
      if (left <= 0) { t.end = null; t.left = 0; t.done = true; finished = t; }
    });
    if (finished) { syncTimerWakeLock(); beepTimer(); navigator.vibrate?.([200, 100, 200]); toast(`Timer done · ${finished.label}`, null); if (route().name === 'cook') render(); else paintToast(); }
  }, 250);

  /* ---- drag to reorder collections ---------------------------------------- */
  const moveCol = (id, d) => { const i = S.collections.findIndex((c) => c.id === id); const j = i + d; if (j < 0 || j >= S.collections.length) return;
    const [c] = S.collections.splice(i, 1); S.collections.splice(j, 0, c); save(); };
  function bindDrag() {
    const ul = document.getElementById('cols'); if (!ul) return;
    ul.querySelectorAll('[data-drag]').forEach((h) => h.addEventListener('pointerdown', (e) => {
      e.preventDefault(); const li = h.closest('li'); const id = h.dataset.drag; const rowH = li.offsetHeight; const y0 = e.clientY; let moved = 0;
      li.style.transition = 'none'; li.style.position = 'relative'; li.style.zIndex = '2'; li.style.background = 'var(--surface)';
      const onMove = (ev) => { li.style.transform = `translateY(${ev.clientY - y0}px)`; moved = Math.round((ev.clientY - y0) / rowH); };
      const onUp = () => { document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerup', onUp);
        if (moved) { const i = S.collections.findIndex((c) => c.id === id); const [c] = S.collections.splice(i, 1);
          S.collections.splice(Math.max(0, Math.min(S.collections.length, i + moved)), 0, c); save(); }
        render(); };
      document.addEventListener('pointermove', onMove); document.addEventListener('pointerup', onUp);
    }));
  }

  window.addEventListener('hashchange', (e) => { S.sheet = null; S.formError = '';
    const was = new URL(e.oldURL).hash || '#library';
    if (route().name === 'recipe' && !/^#(recipe|cook|edit|import)/.test(was)) S.from = was;
    if (S.draft) S.draft.error = '';
    if (S.draft?.id && route().name !== 'edit') { S.draft = null; setShots([]); saveDraft(); } if (!location.hash.startsWith('#cook')) S.step = 0; render(); window.scrollTo(0, 0); });
  render();

  /* ---- Splash: once per browser session, outside #app so re-renders don't restart it */
  function showSplash() {
    if (document.querySelector('.mm-splash')) return;
    document.body.insertAdjacentHTML('beforeend', M.splash());
    document.documentElement.style.overflow = 'hidden';
    /* Focus the dialog, not its button: a programmatic focus on the button draws a ring on touch screens.
       Keyboard users reach the button with one Tab, where the ring shows as it should. */
    document.querySelector('.mm-splash')?.focus({ preventScroll: true });
  }
  function closeSplash() {
    const el = document.querySelector('.mm-splash:not(.mm-splash--inline)'); if (!el || el.classList.contains('is-leaving')) return;
    try { sessionStorage.setItem('misemio.splash', '1'); } catch (e) { /* private mode: show again next time */ }
    el.classList.add('is-leaving');
    const done = () => { el.remove(); document.documentElement.style.overflow = ''; const app = document.getElementById('app'); app.setAttribute('tabindex', '-1'); app.focus({ preventScroll: true }); };
    el.addEventListener('animationend', (e) => { if (e.target === el) done(); });
    setTimeout(() => { if (el.isConnected) done(); }, 600);
  }
  A['splash-close'] = closeSplash;
  A['splash-show'] = showSplash;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.querySelector('.mm-splash')) closeSplash(); });
  let seen = false; try { seen = sessionStorage.getItem('misemio.splash') === '1'; } catch (e) { /* ignore */ }
  if (!seen) showSplash();

  /* ---- Screenshots: bring back the draft's, drop those no recipe uses any more */
  (async () => {
    try {
      if (S.draft && !S.draft.id) { const d = S.draft; const b = await window.MM_SHOTS.get('draft'); if (b.length && S.draft === d && !S.shots.length) { setShots(b); if (route().name === 'import-manual') render(); } }
      await window.MM_SHOTS.prune(new Set(['draft', ...S.recipes.map((r) => r.shotKey).filter(Boolean)]));
    } catch (e) { /* no IndexedDB (private mode): recipes still work */ }
  })();

  /* ---- Installable and usable without a connection (sw.js) */
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* the app works without it */ });
})();
