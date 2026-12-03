/* BMCA-MDA Explorer: every lookup runs in the browser over the model's precomputed 2,262 × 216 score matrix. */
(() => {
  'use strict';
  const BASE = '/bmca-mda/explore/';
  const SD_URL = 'https://cdn.jsdelivr.net/npm/smiles-drawer@2.1.7/dist/smiles-drawer.min.js';
  const SD_SRI = 'sha384-7qaH3wakC2tfDmCIw89VkGQ+G9iEvHeVV+GFGveOo/NLBcwW3TtGNHrL7HLDCbCm';

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

  let M = null;          // meta.json
  let S = null;          // Uint16Array, row-major [metabolite][disease], score * 65535
  let known = null;      // Set of i * nD + j
  let mode = 'm';        // 'm' = metabolite → diseases, 'd' = disease → metabolites
  let current = null;    // selected index
  let lastRows = [];
  let mIndex = [], dIndex = [];
  let active = -1;

  const q = $('q'), sugg = $('sugg'), status = $('status');
  const fShow = $('f-show'), fCat = $('f-cat'), fN = $('f-n');

  /* ---------- loading ---------- */
  async function load() {
    try {
      const [meta, buf] = await Promise.all([
        fetch(BASE + 'meta.json').then((r) => { if (!r.ok) throw new Error('meta ' + r.status); return r.json(); }),
        fetch(BASE + 'scores.u16.gz').then(async (r) => {
          if (!r.ok) throw new Error('scores ' + r.status);
          const raw = await r.arrayBuffer();
          const b = new Uint8Array(raw);
          if (b[0] === 0x1f && b[1] === 0x8b) {               // still gzipped: unpack it here
            const ds = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')));
            return ds.arrayBuffer();
          }
          return raw;                                            // a proxy already unpacked it
        }),
      ]);
      M = meta;
      S = new Uint16Array(buf);
      if (S.length !== M.nM * M.nD) throw new Error('unexpected size ' + S.length);
      known = new Set(M.known);
      mIndex = M.m.map((r, i) => ({ i, n: norm(r[0]), h: r[1].toLowerCase() }));
      dIndex = M.d.map((r, j) => ({ i: j, n: norm(r[0]) }));
      M.cats.forEach((c, k) => fCat.append(new Option(c, k)));
      q.disabled = false;
      setMode(mode, true);
      status.textContent = '';
      status.hidden = true;
      renderTops();
      fromURL();
    } catch (e) {
      status.textContent = 'Sorry, the predictions could not be loaded. Please refresh the page. (' + e.message + ')';
      status.classList.add('err');
    }
  }

  const score = (i, j) => S[i * M.nD + j] / 65535;
  const isKnown = (i, j) => known.has(i * M.nD + j);

  /* ---------- search box ---------- */
  function matches(text) {
    const t = norm(text);
    if (!t) return [];
    const list = mode === 'm' ? mIndex : dIndex;
    const out = [];
    const hm = mode === 'm' && /^(hmdb)?0*\d{1,7}$/i.test(text.trim()) ? text.trim().replace(/^hmdb/i, '').replace(/^0+/, '') : null;
    for (const r of list) {
      let rank = -1;
      if (hm && r.h && r.h.replace(/^hmdb0*/, '') === hm) rank = 0;
      else if (r.n === t) rank = 1;
      else if (r.n.startsWith(t)) rank = 2;
      else if (r.n.includes(t)) rank = 3;
      if (rank >= 0) out.push([rank, r.n.length, r.i]);
    }
    out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return out.slice(0, 8).map((x) => x[2]);
  }

  function showSugg() {
    const ids = matches(q.value);
    sugg.replaceChildren();
    active = -1;
    if (!q.value.trim()) { closeSugg(); return; }
    if (!ids.length) {
      const li = el('li', 'none', mode === 'm'
        ? 'Not in our dataset. The model covers 2,262 metabolites; try another name or an HMDB ID.'
        : 'Not one of the 216 diseases in our dataset. Try another name.');
      li.setAttribute('aria-disabled', 'true');
      sugg.append(li);
    }
    ids.forEach((i, k) => {
      const li = el('li');
      li.id = 'opt-' + k;
      li.setAttribute('role', 'option');
      li.dataset.i = i;
      li.append(el('span', 'o-name', mode === 'm' ? M.m[i][0] : M.d[i][0]));
      li.append(el('span', 'o-sub', mode === 'm' ? M.m[i][1] : M.cats[M.d[i][1]]));
      li.addEventListener('mousedown', (ev) => { ev.preventDefault(); choose(i); });
      sugg.append(li);
    });
    sugg.hidden = false;
    q.setAttribute('aria-expanded', 'true');
  }
  function closeSugg() { sugg.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); }
  function move(d) {
    const opts = [...sugg.querySelectorAll('[role=option]')];
    if (!opts.length) return;
    active = (active + d + opts.length) % opts.length;
    opts.forEach((o, k) => o.setAttribute('aria-selected', k === active ? 'true' : 'false'));
    q.setAttribute('aria-activedescendant', opts[active].id);
    opts[active].scrollIntoView({ block: 'nearest' });
  }

  q.addEventListener('input', showSugg);
  q.addEventListener('focus', () => { if (q.value.trim()) showSugg(); });
  q.addEventListener('blur', () => setTimeout(closeSugg, 120));
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (sugg.hidden) showSugg(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Escape') closeSugg();
    else if (e.key === 'Enter') {
      e.preventDefault();
      const opts = [...sugg.querySelectorAll('[role=option]')];
      const pick = opts[active >= 0 ? active : 0];
      if (pick) choose(+pick.dataset.i);
    }
  });

  /* ---------- modes and filters ---------- */
  function setMode(m, quiet) {
    mode = m;
    document.querySelectorAll('.modes [role=tab]').forEach((t) => t.setAttribute('aria-selected', t.dataset.mode === m ? 'true' : 'false'));
    $('panel').setAttribute('aria-labelledby', m === 'm' ? 'tab-m' : 'tab-d');
    $('q-label').textContent = m === 'm' ? 'Search for a metabolite' : 'Search for a disease';
    q.placeholder = m === 'm' ? 'Type a metabolite name or HMDB ID, e.g. glucose' : 'Type a disease, e.g. Alzheimer';
    $('f-cat-wrap').hidden = m !== 'm';
    if (!quiet) { q.value = ''; current = null; $('result').hidden = true; closeSugg(); q.focus(); writeURL(); }
  }
  document.querySelectorAll('.modes [role=tab]').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));
  [fShow, fCat, fN].forEach((s) => s.addEventListener('change', () => { if (current != null) render(); writeURL(); }));

  document.querySelectorAll('#try button').forEach((b) => b.addEventListener('click', () => {
    if (!M) return;
    if (b.dataset.m) { const i = M.m.findIndex((r) => r[0] === b.dataset.m); if (i >= 0) { setMode('m', true); choose(i); } }
    else { const j = M.d.findIndex((r) => r[0] === b.dataset.d); if (j >= 0) { setMode('d', true); choose(j); } }
  }));

  /* ---------- results ---------- */
  function choose(i) {
    current = i;
    q.value = mode === 'm' ? M.m[i][0] : M.d[i][0];
    closeSugg();
    render();
    writeURL();
    $('result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
  }

  function render() {
    const n = +fN.value, show = fShow.value, cat = +fCat.value;
    const rows = [];
    if (mode === 'm') {
      for (let j = 0; j < M.nD; j++) {
        const k = isKnown(current, j);
        if ((show === 'new' && k) || (show === 'known' && !k)) continue;
        if (cat >= 0 && M.d[j][1] !== cat) continue;
        rows.push({ j, i: current, s: score(current, j), k });
      }
    } else {
      for (let i = 0; i < M.nM; i++) {
        const k = isKnown(i, current);
        if ((show === 'new' && k) || (show === 'known' && !k)) continue;
        rows.push({ i, j: current, s: score(i, current), k });
      }
    }
    rows.sort((a, b) => b.s - a.s);
    lastRows = rows.slice(0, n);

    const nKnown = mode === 'm'
      ? M.d.reduce((c, _, j) => c + (isKnown(current, j) ? 1 : 0), 0)
      : M.m.reduce((c, _, i) => c + (isKnown(i, current) ? 1 : 0), 0);

    $('pick-kind').textContent = mode === 'm' ? 'metabolite' : 'disease';
    $('pick-name').textContent = mode === 'm' ? M.m[current][0] : M.d[current][0];
    const meta = $('pick-meta');
    meta.replaceChildren();
    if (mode === 'm') {
      const a = el('a', null, M.m[current][1]);
      a.href = 'https://hmdb.ca/metabolites/' + encodeURIComponent(M.m[current][1]);
      a.target = '_blank'; a.rel = 'noopener';
      meta.append(a, document.createTextNode(' · ' + nKnown + ' known disease link' + (nKnown === 1 ? '' : 's')));
    } else {
      meta.append(document.createTextNode(M.cats[M.d[current][1]] + ' · ' + nKnown + ' known metabolite link' + (nKnown === 1 ? '' : 's')));
    }

    const ol = $('ranks');
    ol.replaceChildren();
    if (!lastRows.length) ol.append(el('li', 'empty', 'Nothing matches these filters. Try "show: all" or another category.'));
    lastRows.forEach((r, k) => {
      const li = el('li');
      li.append(el('span', 'rk', String(k + 1)));
      const body = el('div', 'r-body');
      const top = el('div', 'r-top');
      if (mode === 'm') {
        top.append(el('b', null, M.d[r.j][0]));
        body.append(top, el('span', 'r-sub', M.cats[M.d[r.j][1]]));
      } else {
        const b = el('button', 'r-link', M.m[r.i][0]);
        b.type = 'button';
        b.title = 'Show diseases for this metabolite';
        b.addEventListener('click', () => { setMode('m', true); choose(r.i); });
        top.append(b);
        body.append(top, el('span', 'r-sub', M.m[r.i][1]));
      }
      top.append(el('span', 'tag ' + (r.k ? 'known' : 'new'), r.k ? 'known' : 'new'));
      const bar = el('div', 'bar');
      const fill = el('span');
      fill.style.width = (r.s * 100).toFixed(1) + '%';
      bar.append(fill);
      li.append(body, bar, el('span', 'sc', r.s.toFixed(3)));
      ol.append(li);
    });

    $('result').hidden = false;
    $('try').hidden = true;
    drawMol();
  }

  /* ---------- structure drawing (loaded only when needed) ---------- */
  let sdPromise = null;
  function loadSD() {
    if (window.SmilesDrawer) return Promise.resolve();
    if (!sdPromise) sdPromise = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = SD_URL; s.integrity = SD_SRI; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = fail;
      document.head.append(s);
    });
    return sdPromise;
  }
  function drawMol() {
    const fig = $('mol');
    const smi = mode === 'm' ? M.m[current][2] : '';
    if (!smi) { fig.hidden = true; return; }
    const want = current;
    loadSD().then(() => {
      if (mode !== 'm' || current !== want) return;
      const svg = $('mol-svg');
      svg.replaceChildren();
      const d = new window.SmilesDrawer.SvgDrawer({ width: 240, height: 190, bondThickness: 1.1, fontSizeLarge: 7, fontSizeSmall: 5, padding: 12 });
      window.SmilesDrawer.parse(smi, (tree) => {
        try { d.draw(tree, svg, 'light'); svg.setAttribute('aria-label', 'Chemical structure of ' + M.m[want][0]); fig.hidden = false; }
        catch (e) { fig.hidden = true; }
      }, () => { fig.hidden = true; });
    }).catch(() => { fig.hidden = true; });
  }

  /* ---------- top new predictions ---------- */
  function renderTops() {
    const best = [];
    for (let i = 0; i < M.nM; i++) {
      for (let j = 0; j < M.nD; j++) {
        if (isKnown(i, j)) continue;
        const v = S[i * M.nD + j];
        if (best.length < 12 || v > best[best.length - 1][0]) {
          best.push([v, i, j]);
          best.sort((a, b) => b[0] - a[0]);
          if (best.length > 12) best.pop();
        }
      }
    }
    const ol = $('tops');
    ol.replaceChildren();
    best.forEach(([v, i, j], k) => {
      const li = el('li', 'reveal-off');
      li.style.setProperty('--r', ((k % 3) - 1) * 0.8 + 'deg');
      const b = el('button');
      b.type = 'button';
      b.append(el('span', 't-m', M.m[i][0]), el('span', 't-arrow', '→'), el('span', 't-d', M.d[j][0]), el('span', 't-s', (v / 65535).toFixed(3)));
      b.addEventListener('click', () => { setMode('m', true); choose(i); window.scrollTo({ top: $('main').offsetTop, behavior: 'smooth' }); });
      li.append(b);
      ol.append(li);
    });
  }

  /* ---------- CSV and links ---------- */
  const csvCell = (s) => /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  $('btn-csv').addEventListener('click', () => {
    const head = ['rank', 'metabolite', 'hmdb_id', 'disease', 'category', 'score', 'status'];
    const lines = [head.join(',')].concat(lastRows.map((r, k) => [
      k + 1, M.m[r.i][0], M.m[r.i][1], M.d[r.j][0], M.cats[M.d[r.j][1]], r.s.toFixed(4), r.k ? 'known' : 'new',
    ].map((x) => csvCell(String(x))).join(',')));
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
    const a = el('a');
    const nm = (mode === 'm' ? M.m[current][0] : M.d[current][0]).replace(/[^\w.-]+/g, '_').slice(0, 60);
    a.href = URL.createObjectURL(blob);
    a.download = 'bmca-mda_' + nm + '.csv';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('btn-link').addEventListener('click', async () => {
    const b = $('btn-link');
    try { await navigator.clipboard.writeText(location.href); b.lastChild.textContent = 'Copied!'; }
    catch (e) { b.lastChild.textContent = 'Copy failed'; }
    setTimeout(() => { b.lastChild.textContent = 'Copy link'; }, 1800);
  });

  function writeURL() {
    const p = new URLSearchParams();
    // names are unique; HMDB IDs are not (e.g. D-Glucose and Beta-D-Glucose share one)
    if (current != null) p.set(mode, mode === 'm' ? M.m[current][0] : M.d[current][0]);
    if (fShow.value !== 'all') p.set('show', fShow.value);
    if (mode === 'm' && +fCat.value >= 0) p.set('cat', fCat.value);
    if (fN.value !== '10') p.set('n', fN.value);
    const s = p.toString();
    history.replaceState(null, '', s ? '?' + s : location.pathname);
  }
  function fromURL() {
    const p = new URLSearchParams(location.search);
    if (['all', 'new', 'known'].includes(p.get('show'))) fShow.value = p.get('show');
    if (['10', '20', '50'].includes(p.get('n'))) fN.value = p.get('n');
    const c = +p.get('cat');
    if (p.has('cat') && c >= 0 && c < M.cats.length) fCat.value = String(c);
    if (p.has('m')) {
      const want = p.get('m').toLowerCase();
      let i = M.m.findIndex((r) => r[0].toLowerCase() === want);
      if (i < 0) i = M.m.findIndex((r) => r[1].toLowerCase() === want);
      if (i >= 0) { setMode('m', true); choose(i); }
    } else if (p.has('d')) {
      const j = M.d.findIndex((r) => r[0].toLowerCase() === p.get('d').toLowerCase());
      if (j >= 0) { setMode('d', true); choose(j); }
    }
  }

  load();
})();
