/* library.js - the library: a bookcase of Tanakh, Talmud, Mishnah, Midrash, Halakhah, Chasidut, Musar and Kabbalah,
   each book from a known edition (Sefaria's export), with its licence shown in "about".
   The entrance is a hall of eight walls, a wall for each field with its rendered plate; one turns in it by dragging,
   and a wall opens into its bookcase. The wood, the leather and the plates are rendered pictures; the volumes, their
   names and everything behind them are drawn here.
   Where the text comes from: a pack the user downloaded (on Android the shell keeps it under lib-local/), otherwise
   the same files online (LIB_REMOTE). The file format is the pipeline's contract (library/pipeline):
     catalog.json  books[] {id, ord, he, shelf, group[], kind base|commentary, on, pack, version{title,license,source}}
     books/<id>/toc.json  {sections:[{k,label,path[],n}]}   books/<id>/<k>.json  {seg:[...]}
   A commentary's chunk k belongs to its base's chunk k; seg[i] holds the comments on the base's segment i. */
'use strict';
(function () {
  const N = window.SidurNative || null;
  const LOCAL = N && N.libPacks ? 'lib-local/' : null;
  const REMOTE = window.SIDUR_LIB_REMOTE || 'https://bukchair.github.io/sidur-library/';
  /* the books online are spread over a few sites by shelf (each site has a size limit); the index has its own */
  const HOST = { talmud: 'sidur-lib-talmud', halakhah: 'sidur-lib-halakhah', tanakh: 'sidur-lib-tanakh', mishnah: 'sidur-lib-more', midrash: 'sidur-lib-more', chasidut: 'sidur-lib-more', musar: 'sidur-lib-more', kabbalah: 'sidur-lib-more' };
  const remoteOf = path => { if (L.base !== REMOTE) return L.base + path; const m = path.match(/^books\/([^/]+)\//), b = m && L.by[m[1]];
    const site = b ? (L.cat.hosts || HOST)[b.shelf] : /^search\//.test(path) ? 'sidur-lib-search' : null; return site ? 'https://bukchair.github.io/' + site + '/' + path : REMOTE + path; };
  const L = { cat: null, by: {}, comm: {}, packs: [], installed: {}, toc: {}, chunk: new Map(), base: REMOTE };
  const short = s => String(s || '').replace(/^(משנה תורה, |שולחן ערוך, |תלמוד ירושלמי |משנה )/, '').replace(/^הלכות /, '');

  /* ---------------- getting the files: downloaded first, then online ---------------- */
  async function getJSON(path) {
    if (L.chunk.has(path)) return L.chunk.get(path);
    const p = (async () => {
      if (LOCAL) { try { const r = await fetch(LOCAL + path); if (r.ok) return await r.json(); } catch (e) { } }
      const r = await fetch(remoteOf(path)); if (!r.ok) throw new Error(r.status); return r.json();
    })();
    L.chunk.set(path, p); p.catch(() => L.chunk.delete(path));
    if (L.chunk.size > 400) L.chunk.delete(L.chunk.keys().next().value);
    return p;
  }
  const toc = id => L.toc[id] || (L.toc[id] = getJSON(`books/${id}/toc.json`).catch(e => { delete L.toc[id]; throw e; }));
  const chunk = (id, k) => getJSON(`books/${id}/${k}.json`);
  let ready = null;
  function load() {
    if (ready) return ready;
    ready = (async () => {
      /* a local test library (lib-data) wins in a browser; the app's own catalog otherwise */
      let cat = null;
      if (!LOCAL) { try { const r = await fetch('lib-data/catalog.json'); if (r.ok) { cat = await r.json(); L.base = 'lib-data/'; } } catch (e) { } }
      if (!cat) cat = await (await fetch('lib/catalog.json')).json();
      /* books the owner ruled out of the library (6.12.2026): Targum Neofiti, Shadal, Reggio, Cassuto, Rabbi Sacks. Their place in the
         list is kept, because the search index counts books by their place; nothing shows, reads or finds them */
      cat.books = cat.books.map(b => OUT_ID.test(b.id) || OUT_AUTHOR.includes(b.author) ? { id: b.id, he: '', title: '', shelf: '', group: [], kind: 'removed', version: {} } : b);
      L.cat = cat; L.packs = cat.packs || []; L.count = cat.books.filter(b => b.kind !== 'removed').length;
      for (const b of cat.books) { L.by[b.id] = b; if (b.kind === 'commentary' && b.on) (L.comm[b.on] = L.comm[b.on] || []).push(b); }
      refreshInstalled();
      return cat;
    })();
    ready.catch(() => { ready = null; });
    return ready;
  }
  function refreshInstalled() {
    try { L.installed = N && N.libPacks ? (JSON.parse(N.libPacks()).installed || {}) : {}; } catch (e) { L.installed = {}; }
  }
  /* the owner's rulings of 6.12.2026: academic and modern works are not part of this library */
  const OUT_ID = /^(targum_neofiti$|em_lamikra$|meavur_haaretz_on_joshua$|ish_leshivto_on_judges$|ish_kilvavo_on_samuel$|chibbah_yeteirah_on_torah$|david_zvi_hoffmann_on_|karati_bekhol_lev$|introductions_to_amoraic_literature$|introductions_to_tanaitic_literature$|ahevukha_ad_mavet$|yein_levanon_on_avot$|a_new_israeli_commentary_on_pirkei_avot$|sifrei_zuta_midrashah_shel_lod$|care_of_the_critically_ill$|hahalakhah_kochah_vetafkidah$|peninei_halakhah_|sefer_puah$|shaleach_teshalach$|tenai_benissuin_uveget$|torat_hahiggayon_bahalakhah$|bepardes_hachasidut_vehakabbalah$|the_wars_of_god$|jewish_legal_writings_by_women$|mishnat_eretz_yisrael_|ohr_layesharim_on_)/, OUT_AUTHOR = ['שד"ל', "יצחק שמואל רג'יו", 'משה דוד קאסוטו', 'יונתן זקס', 'הרב אברהם יצחק הכהן קוק'];
  const partsOf = p => (p && p.parts ? p.parts.map(f => f.replace(/\.zip$/, '')) : [p ? p.id : '']);
  const packIn = id => { const p = L.packs.find(x => x.id === id); return !!p && partsOf(p).every(x => L.installed[x]); };
  const have = b => !b.pack || packIn(b.pack) || !LOCAL;      /* in a browser everything reads online */

  /* ---------------- the sets on the shelves, from the catalog ---------------- */
  /* the eight walls, in the order one meets them turning left, and the sets that stand in each */
  const WALLS = [{ id: 'tanakh', name: 'תנ"ך', sets: ['tanakh', 'mefarshim', 'targum'] }, { id: 'talmud', name: 'תלמוד', sets: ['bavli', 'minor', 'yeru'] }, { id: 'mishnah', name: 'משנה', sets: ['mishna'] }, { id: 'midrash', name: 'מדרש', sets: ['midrash'] },
    { id: 'halakhah', name: 'הלכה', sets: ['shulchan', 'rambam', 'halacha'] }, { id: 'chasidut', name: 'חסידות', sets: ['chasidut'] }, { id: 'musar', name: 'מוסר', sets: ['musar'] }, { id: 'kabbalah', name: 'קבלה', sets: ['kabbalah'] }];
  /* what one keeps at hand, under the hall */
  const KEEP = [{ t: 'ממשיכים', k: 'lect' }, { t: 'לימוד היום', k: 'today' }, { t: 'מועדפים', k: 'fav' }, { t: 'אחרונים', k: 'recent' }, { t: 'סימניות', k: 'marks' }, { t: 'שמור בטלפון', k: 'save' }];
  let SETS = [];
  function buildSets() {
    /* a short introduction is not a volume of its own on the shelf (it is found by search and from its book) */
    const base = L.cat.books.filter(b => b.kind === 'base' && !/(^|, )הקדמה$/.test(b.he));
    const sort = a => a.slice().sort((x, y) => ((x.order ?? 1e9) - (y.order ?? 1e9)) || (x.ord - y.ord));
    const pick = f => sort(base.filter(f));
    const vols = list => list.map(b => ({ name: short(b.he), books: [b] }));
    const grouped = (list, key) => { const m = new Map(); for (const b of list) { const g = key(b); if (!m.has(g)) m.set(g, { name: g, books: [] }); m.get(g).books.push(b); } return [...m.values()]; };
    const tanakh = pick(b => b.shelf === 'tanakh' && !/תרגום|אונקלוס/.test(b.he));
    const bavli = pick(b => b.shelf === 'talmud' && b.group[0] === 'בבלי' && /^סדר /.test(b.group[1] || ''));
    const minor = pick(b => b.shelf === 'talmud' && b.group[0] === 'בבלי' && !/^סדר /.test(b.group[1] || ''));
    const sa = pick(b => b.shelf === 'halakhah' && /^(שולחן ערוך|טור)$/.test(b.group[0] || ''));
    const rambam = pick(b => b.shelf === 'halakhah' && b.group[0] === 'משנה תורה');
    const halacha = pick(b => b.shelf === 'halakhah' && !sa.includes(b) && !rambam.includes(b));
    /* the commentators of the Tanakh stand on a shelf of their own, one volume to a commentator, the great ones of the Torah first */
    const idx = new Map(L.cat.books.map((b, i) => [b.id, i])), at = b => idx.get(b.on) ?? 1e9, pri = v => { const i = PRI.findIndex(r => v.books.some(b => r.test(b.id))); return i < 0 ? 99 : i; };
    const isTarg = b => b.group.includes('תרגומים'), famVols = f => grouped(L.cat.books.filter(b => b.kind === 'commentary' && b.shelf === 'tanakh' && b.he && f(b)), fam);
    const shelfOf = vs => vs.map((v, i) => ({ name: v.name, books: v.books.sort((x, y) => at(x) - at(y)), i })).sort((x, y) => (pri(x) - pri(y)) || (x.i - y.i));
    const mef = shelfOf(famVols(b => !isTarg(b))), targ = shelfOf(famVols(isTarg)), tp = v => { const i = ['תרגום אונקלוס', 'תרגום יונתן', 'תרגום ירושלמי'].indexOf(v.name); return i < 0 ? 9 : i; };
    for (const v of targ) if (v.name === 'תרגום') v.name = short(v.books[0].he).replace(' על ', ' ');
    targ.sort((x, y) => tp(x) - tp(y));
    const chas = pick(b => b.shelf === 'chasidut'); const ba = chas.findIndex(b => b.he === 'בית אהרן'); if (ba > 0) chas.unshift(chas.splice(ba, 1)[0]);
    SETS = [
      { id: 'tanakh', name: 'תנ"ך', full: 'תנ"ך', sub: 'ניקוד וטעמים · מצודות ומפרשים', tex: 'navy', vols: vols(tanakh) },
      { id: 'mefarshim', name: 'מפרשים', full: 'מפרשי התנ"ך', sub: 'רש"י, אור החיים, רמב"ן, אבן עזרא ועוד', tex: 'burgundy', vols: mef },
      { id: 'targum', name: 'תרגומים', full: 'תרגומים', sub: 'אונקלוס, יונתן בן עוזיאל, ירושלמי ותרגומי הכתובים', tex: 'green', vols: targ },
      { id: 'chasidut', name: 'חסידות', full: 'ספרי חסידות', sub: 'בית אהרן בראש המדף', tex: 'black', vols: vols(chas) },
      { id: 'bavli', name: 'ש"ס בבלי', full: 'ש"ס בבלי', sub: 'עם רש"י ותוספות', tex: 'burgundy', vols: vols(bavli) },
      { id: 'minor', name: 'מסכתות קטנות', full: 'מסכתות קטנות וספרי עזר', sub: 'אבות דרבי נתן, סופרים, שמחות ועוד', tex: 'green', vols: vols(minor) },
      { id: 'yeru', name: 'ירושלמי', full: 'תלמוד ירושלמי', sub: 'עם פני משה', tex: 'green', vols: vols(pick(b => b.shelf === 'talmud' && b.group[0] === 'ירושלמי')) },
      { id: 'mishna', name: 'משנה', full: 'משנה', sub: 'עם ברטנורא', tex: 'brown', vols: vols(pick(b => b.shelf === 'mishnah')) },
      { id: 'midrash', name: 'מדרש', full: 'מדרש', sub: 'מדרש רבה, תנחומא ועוד', tex: 'brown', vols: vols(pick(b => b.shelf === 'midrash')) },
      { id: 'shulchan', name: 'שולחן ערוך', full: 'שולחן ערוך וטור', sub: 'עם משנה ברורה ונושאי הכלים', tex: 'black', vols: vols(sa) },
      { id: 'rambam', name: 'רמב"ם', full: 'משנה תורה לרמב"ם', sub: 'עם נושאי הכלים', tex: 'navy', vols: grouped(rambam, b => b.group[1] || 'משנה תורה') },
      { id: 'halacha', name: 'הלכה', full: 'ספרי הלכה', sub: 'פוסקים ושו"ת', tex: 'green', vols: vols(halacha) },
      { id: 'musar', name: 'מוסר', full: 'ספרי מוסר', sub: 'ראשונים ואחרונים', tex: 'plum', vols: vols(pick(b => b.shelf === 'musar')) },
      { id: 'kabbalah', name: 'קבלה', full: 'זוהר וקבלה', sub: 'זוהר, תיקונים ועוד', tex: 'brown', vols: vols(pick(b => b.shelf === 'kabbalah')) },
    ];
  }
  const bri = k => (0.93 + ((k * 37) % 5) * 0.025).toFixed(3);
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- the hall: a room of eight walls seen from its middle ---------------- */
  let cur = null, book = null, drawerOpen = null, area = null;
  const HINT = 'גוררים לצדדים כדי להסתובב';
  const H = { a: 0, zoom: 0, at: 0, P: 400, s: .6, tz: 300 };
  const setsOf = w => w.sets.map(id => SETS.find(s => s.id === id)).filter(s => s && s.vols.length);
  const volsOf = w => setsOf(w).reduce((n, s) => n + s.vols.length, 0);
  const num = n => n.toLocaleString('he');
  /* every book of a wall: the books on its shelves and the commentaries printed around them */
  const tally = w => { let base = 0, comm = 0; for (const b of L.cat.books) if (b.shelf === w.id) b.kind === 'commentary' ? comm++ : base++; return { base, comm, all: base + comm }; };
  const detail = t => t.comm ? `${num(t.base)} ספרים · ${num(t.comm)} מפרשים` : `${num(t.base)} ספרים`;
  const commOf = s => s.vols.reduce((n, v) => n + v.books.reduce((m, b) => m + (L.comm[b.id] || []).length, 0), 0);
  function drawHall() {
    const st = $('#lbStage'); st.querySelectorAll('.wall').forEach(x => x.remove());
    st.insertAdjacentHTML('beforeend', WALLS.map((w, i) => {
      const ss = setsOf(w), t = tally(w), tex = (ss[0] || {}).tex || 'brown';
      const deco = Array.from({ length: 13 }, (_, k) => `<i style="--b:${bri(k + i)};height:${68 + (k * 37 + i * 11) % 30}%"></i>`).join('');
      return `<div class="wall t-${tex}" style="transform:rotateY(${i * 45}deg) translateZ(-603px)"><h2>${w.name}</h2><div class="n">${t.all ? `<b>${num(t.all)} ספרים</b>${t.comm ? `<span>${detail(t)}</span>` : ''}` : 'בקרוב'}</div>`
        + `<div class="frame"><img src="img/lib-${w.id}.webp" alt="" draggable="false"></div><div class="wplq">${esc(ss.length > 1 ? ss.map(s => s.name).join(' · ') : (ss[0] || {}).sub || w.name)}</div><div class="deco">${deco}</div></div>`;
    }).join(''));
    $('#lbDots').innerHTML = WALLS.map(() => '<i></i>').join('');
    $('#lbChips').innerHTML = KEEP.map(d => `<button data-keep="${d.k}">${d.t}</button>`).join('');
  }
  /* the lens follows the screen: a phone sees one wall and the edges of its neighbours, a wide window sees more of the room */
  function sizeHall() {
    /* the wall in front is shown whole: as tall as the room allows, and on a phone no wider than five sixths of the screen, so the neighbours show.
       The lens is long on a wide window (one stands back and sees three walls and the corners of two more) and short on a phone */
    const bc = $('#lbCase'), w = bc.clientWidth, h = bc.clientHeight;
    H.s = Math.max(.3, Math.min(h / 1080, w * .84 / 500)); H.P = Math.max(240, Math.min(h * 1.2, w * 1.02)); H.tz = H.P + 603 - H.P / H.s;
    $('#lbHall').style.perspective = H.P + 'px';
  }
  function paint(anim, slow) {
    const st = $('#lbStage'); st.style.transition = anim && !reduce() ? `transform ${slow ? 1.3 : .55}s cubic-bezier(.2,.8,.2,1)` : 'none';
    st.style.transform = `translateZ(${H.tz + H.zoom}px) rotateY(${-H.a}deg)`;
    H.at = ((Math.round(H.a / 45) % 8) + 8) % 8; [...$('#lbDots').children].forEach((d, i) => d.classList.toggle('on', i === H.at));
    $('#lbGo').textContent = 'כניסה אל ' + WALLS[H.at].name; $('#lbGo').disabled = !volsOf(WALLS[H.at]);
  }
  const turn = d => { H.a = Math.round(H.a / 45) * 45 + d * 45; paint(true); };
  const head = (t, c) => { $('#lbT').textContent = t; $('#lbC').textContent = c || ''; };
  /* walking up to a wall: the room comes closer, and the wall opens into its bookcase */
  function enterArea() {
    const w = WALLS[H.at], ss = setsOf(w); if (!ss.length || area) return;
    H.a = Math.round(H.a / 45) * 45; H.zoom = 420; paint(true); store.set('libwall', H.at); area = w;
    $('#lbHero').src = `img/lib-${w.id}.webp`; $('#lbAT').textContent = w.name; { const t = tally(w); $('#lbAN').textContent = t.comm ? `${num(t.all)} ספרים: ${detail(t)}` : detail(t); }
    $('#lbRows').innerHTML = ss.map(s => `<div class="h3"><span>${esc(s.full)}</span><small>${esc(s.sub)}<br>${num(s.vols.length)} ${s.vols.some(v => v.books.length > 1) ? 'כרכים' : 'ספרים'}${commOf(s) && !/^(mefarshim|targum)$/.test(s.id) ? ' · ' + num(commOf(s)) + ' מפרשים' : ''}</small></div><div class="case t-${s.tex}"><div class="svrow" data-set="${SETS.indexOf(s)}">`
      + s.vols.map((v, k) => `<button class="bigsp${v.books.every(b => !have(b)) ? ' off' : ''}" data-vol="${k}" style="--i:${Math.min(k, 30)};--b:${bri(k)};--fs:${Math.min(23, Math.max(13, 96 / Math.max(3, v.name.length)))}px" aria-label="${esc(v.name)}"><span class="nm">${esc(v.name)}</span><span class="no">${CalCore.heNum(k + 1)}</span></button>`).join('')
      + '</div></div>').join('');
    head(w.name, 'ספרייה › ' + w.name); $('#lbArea').scrollTop = 0;
    setTimeout(() => { if (area === w) { $('#lbArea').classList.add('on'); $('#lbBar').classList.add('away'); } }, reduce() ? 0 : 280);
  }
  function leaveArea() { area = null; cur = null; $('#lbArea').classList.remove('on'); $('#lbBar').classList.remove('away'); H.zoom = 0; paint(true); head('ספרייה', HINT); }
  /* a volume comes out of the case and opens: its title page and its contents */
  async function openVol(v, fromEl, texName) {
    const bc = $('#lbCase'), W = bc.clientWidth, H = bc.clientHeight, b0 = bc.getBoundingClientRect(), a = fromEl.getBoundingClientRect();
    const from = { left: a.left - b0.left, top: a.top - b0.top, width: a.width, height: a.height }, to = { left: W * .06, top: H * .04, width: W * .88, height: H * .92 };
    const el = document.createElement('div'); el.className = 'vol t-' + (texName || 'brown');
    const b1 = v.books[0];
    el.innerHTML = `<div class="pg" id="lbPg"><div class="shaar"><div class="k">${esc(v.books.length > 1 ? v.name : b1.he)}</div><div class="d">${esc(cur ? cur.s.sub : '')}</div></div><div id="lbToc"><p class="lbwait">טוען את התוכן...</p></div></div><div class="cv"><div class="fr"><b>${esc(v.name)}</b><small>${esc(cur ? cur.s.full : '')}</small></div></div>`;
    Object.assign(el.style, { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px', height: to.height + 'px' });
    bc.appendChild(el); $('#lbDim').classList.add('on'); book = { el, from, v }; head(v.name, (cur ? cur.s.name + ' › ' : '') + v.name);
    if (!reduce()) el.animate([{ transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width},${from.height / to.height})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 650, easing: 'cubic-bezier(.3,.7,.2,1)' }).onfinish = () => setTimeout(() => el.classList.add('opened'), 120);
    else el.classList.add('opened');
    drawContents(v);
  }
  async function drawContents(v) {
    const box = $('#lbToc'); if (!box) return;
    if (v.books.length > 1) { box.innerHTML = '<div class="toc2">הספרים בכרך</div><ul class="lst2">' + v.books.map(b => `<li data-book="${b.id}"><span>${esc(short(b.he))}</span><small>${have(b) ? '›' : '⇣'}</small></li>`).join('') + '</ul>'; return; }
    const b = v.books[0];
    if (!have(b)) box.innerHTML = `<p class="lbnote">הספר הזה עוד לא הורד לטלפון. אפשר לקרוא אותו עכשיו באינטרנט, או להוריד את החבילה "${esc((L.packs.find(p => p.id === b.pack) || {}).he || '')}" בכפתור "שמור בטלפון" שבספרייה.</p>`;
    try {
      const t = await toc(b.id), secs = t.sections, grid = secs.length > 6 && secs.every(x => x.label.length <= 4 && !(x.path || []).length);
      const at = (store.get('libpos', {})[b.id] || {}).k;
      let html = '';
      if (grid) html = `<div class="toc2">${esc((b.heAddr || ['פרק'])[0])}</div><div class="grid2">${secs.map(x => `<button data-book="${b.id}" data-k="${x.k}"${x.k === at ? ' class="on"' : ''}>${esc(x.label)}</button>`).join('')}</div>`;
      else { let last = ''; html = '<ul class="lst2">' + secs.map(x => { const p = (x.path || []).join(' · '), hd = p && p !== last ? `<li class="lh">${esc(p)}</li>` : ''; last = p || last; return hd + `<li data-book="${b.id}" data-k="${x.k}"${x.k === at ? ' class="on"' : ''}><span>${esc(x.label)}</span><small>›</small></li>`; }).join('') + '</ul>'; }
      box.insertAdjacentHTML('beforeend', html);
      box.querySelector('.lbwait') && box.querySelector('.lbwait').remove();
    } catch (e) { box.innerHTML = '<p class="lbnote">אין חיבור לאינטרנט, והספר הזה לא שמור בטלפון.</p>'; }
  }
  function closeVol(instant) {
    if (!book) return; const { el, from } = book; book = null; $('#lbDim').classList.remove('on'); el.classList.remove('opened');
    const to = { left: parseFloat(el.style.left), top: parseFloat(el.style.top), width: parseFloat(el.style.width), height: parseFloat(el.style.height) };
    const done = () => { el.remove(); document.querySelectorAll('.bigsp.pull').forEach(x => x.classList.remove('pull')); };
    if (area) head(area.name, 'ספרייה › ' + area.name); else head('ספרייה', HINT);
    if (instant || reduce()) return done();
    setTimeout(() => el.animate([{ transform: 'none', transformOrigin: '0 0' }, { transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width},${from.height / to.height})`, transformOrigin: '0 0', opacity: .4 }], { duration: 520, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' }).onfinish = done, 650);
  }
  /* the drawers and the lectern: a tray of index cards comes up from below */
  function tray(title, rows, el) {
    $('#lbTray').innerHTML = `<h4>${esc(title)}<button id="lbTrayX">סגירה</button></h4>` + (rows.length ? '<ul>' + rows.map(r => `<li ${r.attr || ''}><span>${esc(r.a)}</span><small>${esc(r.b || '')}</small></li>`).join('') + '</ul>' : '<p class="lbnote">עדיין ריק.</p>');
    $('#lbDim').classList.add('on'); setTimeout(() => $('#lbTray').classList.add('on'), reduce() ? 0 : 140); head(title, 'ספרייה › ' + title);
    if (el) el.classList.add('pulled'); drawerOpen = el || true;
  }
  function closeTray() { $('#lbTray').classList.remove('on'); $('#lbDim').classList.remove('on'); if (drawerOpen && drawerOpen.classList) drawerOpen.classList.remove('pulled'); drawerOpen = null; head('ספרייה', HINT); }
  const placeName = (id, k, label) => { const b = L.by[id]; return b ? short(b.he) + (label ? ' ' + label : '') : id; };
  function openKeep(k, el) {
    const t = KEEP.find(d => d.k === k).t;
    if (k === 'save') return openSave();
    if (k === 'lect') return tray('ממשיכים מאיפה שעצרת', store.get('librecent', []).slice(0, 4).map(f => ({ a: placeName(f.id, f.k, f.label), b: ago(f.t), attr: `data-open="${f.id}" data-k="${f.k}"` })), el);
    if (k === 'fav') return tray(t, store.get('libfav', []).map(f => ({ a: placeName(f.id, f.k, f.label), b: f.at || '', attr: `data-open="${f.id}" data-k="${f.k}"` })), el);
    if (k === 'recent') return tray(t, store.get('librecent', []).map(f => ({ a: placeName(f.id, f.k, f.label), b: ago(f.t), attr: `data-open="${f.id}" data-k="${f.k}"` })), el);
    if (k === 'marks') return tray(t, store.get('libmarks', []).map(f => ({ a: placeName(f.id, f.k, f.label) + (f.snip ? ' · ' + f.snip : ''), b: f.note || 'סימניה', attr: `data-open="${f.id}" data-k="${f.k}" data-seg="${f.seg}"` })), el);
    if (k === 'today') return tray(t, today(), el);
  }
  function today() {
    const rows = [], info = typeof dayInfo === 'function' ? dayInfo(sync(NOW())) : null;
    if (info && info.daf) { const [mas, daf] = splitDaf(info.daf), b = L.cat.books.find(x => x.kind === 'base' && x.group[0] === 'בבלי' && /^סדר /.test(x.group[1] || '') && x.he === mas);
      rows.push({ a: 'דף יומי: ' + info.daf, b: 'בבלי', attr: b ? `data-open="${b.id}" data-label="${daf}."` : '' }); }
    rows.push({ a: 'חוק לישראל של היום', b: 'חוק לישראל', attr: 'data-go="#chok"' }, { a: 'שניים מקרא: פרשת השבוע', b: 'חומש', attr: 'data-go="#smv"' }, { a: 'תהילים של היום', b: 'תהילים', attr: 'data-go="menu:showTehilimTypeMenu"' });
    return rows;
  }
  const splitDaf = s => { const m = String(s).match(/^(.*\S)\s+(\S+)$/); return m ? [m[1], m[2]] : [s, '']; };
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'עכשיו' : m < 60 ? `לפני ${m} דקות` : m < 1440 ? `לפני ${Math.round(m / 60)} שעות` : `לפני ${Math.round(m / 1440)} ימים`; };

  /* ---------------- the reader ---------------- */
  const R = { id: null, k: 0, t: null, mode: store.get('libmode', 'daf'), open: {}, hl: null };
  async function openBook(id, k, opt) {
    opt = opt || {}; if (!wired) { wired = true; wire(); }   /* a book opened from the search, before the hall was ever entered */
    await load(); const b = L.by[id]; if (!b) return;
    const t = await toc(id).catch(() => null); if (!t) { alert0('אין חיבור לאינטרנט, והספר הזה לא שמור בטלפון.'); return; }
    if (opt.label) { const s = t.sections.find(x => x.label === opt.label); if (s) k = s.k; }
    if (k === undefined || k === null || !t.sections.some(x => x.k === k)) k = ((store.get('libpos', {})[id] || {}).k) ?? t.sections[0].k;
    Object.assign(R, { id, k, t, open: {}, hl: opt.hl || null, seg: opt.seg ?? null });
    const into = async () => { if (curView !== 'libread') nav('libread', { depth: depth() }); await drawReader(); };
    if (curView === 'library' && book && !reduce() && document.startViewTransition) { document.documentElement.dataset.turn = 'open'; const tr = document.startViewTransition(into); tr.finished.finally(() => { delete document.documentElement.dataset.turn; }); }
    else into();
  }
  const isTalmud = b => b.shelf === 'talmud' && b.group[0] === 'בבלי';
  const dh = s => { s = String(s).replace(/<[^>]+>/g, ''); const m = s.match(/^(.{2,90}?)\s+[–-]\s+/); return m ? `<b class="dh">${esc(m[1])}</b> ${esc(s.slice(m[0].length))}` : esc(s); };
  const flat = x => Array.isArray(x) ? x.flat(Infinity) : [x];
  const PRI = [/^rashi_on/, /^tosafot_on/, /^steinsaltz_on/, /^metzudat_david/, /^metzudat_zion/, /^bartenura/, /^penei_moshe/, /^mishnah_berurah/, /^biur_halacha/, /^onkelos/,
    /^or_hachaim_on/, /^ramban_on/, /^ibn_ezra_on/, /^sforno_on/, /^rashbam_on/, /^kli_yakar_on/, /^ba_al_haturim_on/, /^radak_on/, /^malbim_on/];
  const fam = c => short(c.he).replace(/ על .*$/, '');
  /* a commentary on the whole Torah is one book, listed under Bereshit: it belongs to all five books, and its chapter is found
     in its own contents by the book's name and the chapter's number. One arranged by parashot cannot be placed under a chapter
     (it is still found by the search) */
  const TORAH = { genesis: 'בראשית', exodus: 'שמות', leviticus: 'ויקרא', numbers: 'במדבר', deuteronomy: 'דברים' };
  const wide = c => c.on === 'genesis' && c.sections > 51;
  const commsOf = id => TORAH[id] ? (L.comm[id] || []).filter(c => !wide(c)).concat((L.comm.genesis || []).filter(wide)) : (L.comm[id] || []);
  async function kOf(c, label) {
    if (!TORAH[R.id] || !wide(c)) return R.k;
    const t = await toc(c.id), he = TORAH[R.id]; if (t.sections.some(x => (x.path || []).includes('נח'))) return null;
    const sec = t.sections.find(x => x.label === label && (x.path || []).length === 1 && (x.path[0] === he || x.path[0] === 'ספר ' + he));
    return sec ? sec.k : null;
  }
  /* which commentators the page shows: all of them listed, the shown ones marked */
  function pickHtml() {
    const all = R.all || []; if (all.length < 2) return '';
    return `<details class="lrpick"${R.pickOpen ? ' open' : ''}><summary>מפרשים: מוצגים ${R.shown.size} מתוך ${all.length}</summary><p>לחיצה על שם מוסיפה או מסירה אותו. הבחירה נשמרת גם לספרים אחרים.</p><div class="pk">`
      + all.map(c => `<button data-pick="${esc(fam(c))}" aria-pressed="${R.shown.has(c.id)}">${esc(fam(c))}</button>`).join('') + '</div></details>';
  }
  async function drawReader() {
    const b = L.by[R.id], sec = R.t.sections.find(x => x.k === R.k), i = R.t.sections.indexOf(sec);
    $('#lrT').textContent = short(b.he) + ' ' + sec.label; $('#lrC').textContent = (sec.path || []).join(' · ') || (b.group || []).join(' · ');
    $('#lrPrev').disabled = i <= 0; $('#lrNext').disabled = i >= R.t.sections.length - 1;
    const pos = store.get('libpos', {}); pos[R.id] = { k: R.k }; store.set('libpos', pos);
    const rec = store.get('librecent', []).filter(f => f.id !== R.id); rec.unshift({ id: R.id, k: R.k, label: sec.label, t: Date.now() }); store.set('librecent', rec.slice(0, 20));
    $('#lrStar').setAttribute('aria-pressed', String(store.get('libfav', []).some(f => f.id === R.id && f.k === R.k)));
    const talmud = isTalmud(b);
    $('#lrModes').classList.toggle('hide', !talmud);
    document.querySelectorAll('#lrModes [data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.mode === (talmud ? R.mode : 'read'))));
    $('#lrBody').innerHTML = '<p class="lbwait">טוען...</p>';
    let ch; try { ch = await chunk(R.id, R.k); } catch (e) { $('#lrBody').innerHTML = '<p class="lbnote">אין חיבור לאינטרנט, והספר הזה לא שמור בטלפון.</p>'; return; }
    /* the chief commentaries first. A page shows 24 of them unless the reader chose otherwise: a choice is kept by the
       commentator's name, so Or HaChaim chosen in Bereshit is there in Shemot too */
    const pri = c => { const i = PRI.findIndex(r => r.test(c.id)); return i < 0 ? (c.pack === b.pack ? 50 : 99) : i; };
    const all = commsOf(R.id).slice().sort((x, y) => pri(x) - pri(y)), pick = store.get('libcomm', {});
    R.all = all;
    const comms = all.filter((c, i) => { const p = pick[fam(c)]; return p === true || (p !== false && i < 24); }).slice(0, 40);
    R.shown = new Set(comms.map(c => c.id));
    const cdata = await Promise.all(comms.map(c => kOf(c, sec.label).then(k => k === null ? null : chunk(c.id, k)).then(x => x && ({ c, seg: x.seg })).catch(() => null)));
    R.comms = cdata.filter(Boolean);
    if (talmud && R.mode === 'daf') return drawDaf(ch);
    drawRead(ch);
  }
  function drawRead(ch) {
    /* a commentary is read under each segment when it is laid out by them (lists per segment, or one per segment); otherwise as a whole */
    const bySeg = x => x.c.align ? x.c.align === 'segment' : (x.seg.some(Array.isArray) || x.seg.length === ch.seg.length);
    const per = R.comms.filter(bySeg), whole = R.comms.filter(x => !bySeg(x));
    let html = ch.seg.map((t, i) => {
      const btns = per.map((x, j) => { const n = flat(x.seg[i] || []).filter(Boolean).length; return n ? `<button data-seg="${i}" data-c="${j}" aria-pressed="${R.open[i] === j}">${esc(short(x.c.he).replace(/ על .*$/, ''))}<small>${n}</small></button>` : ''; }).join('');
      const o = R.open[i], com = o !== undefined && per[o] ? `<div class="com"><span class="lb">${esc(per[o].c.he)}</span>${flat(per[o].seg[i]).map(dh).join('<br>')}</div>` : '';
      const txt = Array.isArray(t) ? t.join(' ') : t;
      return `<div class="seg${R.seg === i ? ' hit' : ''}" id="ls${i}"><div class="txt">${R.hl ? mark(txt, R.hl) : txt}</div>${btns ? `<div class="tools">${btns}<button class="mk" data-mark="${i}" aria-label="סימניה">☆</button></div>` : `<div class="tools"><button class="mk" data-mark="${i}" aria-label="סימניה">☆</button></div>`}${com}</div>`;
    }).join('');
    if (whole.length) html += whole.map((x, j) => `<details class="whole"><summary>${esc(x.c.he)} <small>${flat(x.seg).filter(Boolean).length}</small></summary>${flat(x.seg).filter(Boolean).map(dh).join('<br>')}</details>`).join('');
    $('#lrBody').innerHTML = pickHtml() + `<div class="lrtxt">${html}</div>` + srcLine();
    if (R.seg !== null && R.seg !== undefined) { const el = document.getElementById('ls' + R.seg); if (el) el.scrollIntoView({ block: 'center' }); R.seg = null; } else window.scrollTo(0, 0);
  }
  function srcLine() {
    const b = L.by[R.id], all = [b].concat((R.comms || []).map(x => x.c));
    const lic = l => /public domain|^pd$/i.test(l) ? 'נחלת הכלל' : /unknown/i.test(l) ? 'רישיון לא מצוין' : l;
    return '<details class="lrsrc"><summary>מקורות הטקסט</summary>' + all.map(x => `${esc(x.he)}: ${esc(x.version.title)} (${esc(lic(x.version.license))})`).join('<br>') + '<br>מתוך ספריא (Sefaria).</details>';
  }
  function drawDaf(ch) {
    const main = ch.seg.map(t => Array.isArray(t) ? t.join(' ') : t).join(' ');
    const by = re => R.comms.find(x => re.test(x.c.title || x.c.id));
    const ra = by(/^rashi/i), to = by(/^tosafot/i);
    const side = x => x ? flat(x.seg).filter(Boolean).map(dh).join(' ') : '';
    const sec = R.t.sections.find(x => x.k === R.k);
    dafZoom = 1; $('#lrBody').innerHTML = `<p class="lbhint"><span>צביטה או הקשה כפולה מגדילות את הדף.</span><button id="lrZoom">הגדלה</button></p><div class="dafwrap" id="lrDaf"><div class="sizer" id="lrSizer"><div class="stage" id="lrStage"><div class="dafhdr">${esc(L.by[R.id].he)} · ${esc(sec.label)}</div><div id="lrDafRoot"></div></div></div></div>` + srcLine();
    const run = () => {
      try {
        const r = dafRenderer('#lrDafRoot', { contentWidth: '560px', mainWidth: '46%', padding: { vertical: '8px', horizontal: '12px' }, fontFamily: { inner: 'RashiScript', outer: 'RashiScript', main: 'Frank' }, direction: 'rtl', fontSize: { main: '15px', side: '10.5px' }, lineHeight: { main: '19px', side: '14px' } });
        r.render(main, side(ra), side(to), /:$/.test(sec.label) ? 'b' : 'a', undefined, () => fitDaf());
      } catch (e) { $('#lrDafRoot').textContent = 'לא הצלחתי לסדר את הדף.'; }
      fitDaf(); dafGestures();
      [250, 800, 2000].forEach(t => setTimeout(() => { if (curView === 'libread' && $('#lrStage')) fitDaf(); }, t));   /* the renderer may still be settling */
    };
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(run);
  }
  let dafZoom = 1;   /* 1 = the whole page across the screen; up to 3.5 */
  /* the page is laid out at 580px and scaled to the screen; the frame takes the scaled height, so nothing is cut */
  /* the page is laid out once at 580px; on the screen it is scaled: fit to the width times the zoom. The frame takes the
     scaled size, so the page scrolls down with the screen and sideways inside the frame when zoomed in */
  let dafNat = 0;
  function fitDaf(focus) { const wrap = $('#lrDaf'), st = $('#lrStage'); if (!wrap || !st) return; const w = wrap.clientWidth; if (!w) return;
    const fit = w / 580, s = fit * dafZoom; st.style.width = '580px'; st.style.transform = `scale(${s})`;
    /* the three bodies of text are absolutely placed by the renderer: the page is as tall as the lowest of them */
    /* the page is as tall as its lowest line, wherever the renderer put it (measured on the screen, then unscaled) */
    const top = st.getBoundingClientRect().top; let low = 0;
    st.querySelectorAll('#lrDafRoot span, #lrDafRoot div, .dafhdr').forEach(e => { const r = e.getBoundingClientRect(); if (r.height && r.bottom > low) low = r.bottom; });
    const nat = Math.max(st.offsetHeight, (low - top) / s);
    dafNat = nat; $('#lrSizer').style.width = Math.ceil(580 * s) + 'px'; $('#lrSizer').style.height = Math.ceil(nat * s + 18) + 'px';
    $('#lrZoom').textContent = dafZoom > 1.05 ? 'הדף כולו' : 'הגדלה';
    if (focus) { wrap.scrollLeft = focus.x * s - focus.cx; window.scrollTo(0, focus.y * s + wrap.getBoundingClientRect().top + window.scrollY - focus.cy - (focus.top || 0)); }
  }
  /* pinch and double tap on the page; the point under the fingers stays in place */
  function dafGestures() {
    const wrap = $('#lrDaf'); if (!wrap || wrap._g) return; wrap._g = 1;
    let pinch = null, lastTap = 0;
    const at = (cx, cy) => { const r = wrap.getBoundingClientRect(), s = wrap.clientWidth / 580 * dafZoom; return { x: (cx - r.left + wrap.scrollLeft) / s, y: (cy - r.top) / s, cx: cx - r.left, cy: cy - r.top, top: r.top }; };
    wrap.addEventListener('touchstart', e => {
      if (e.touches.length === 2) { const [a, b] = e.touches; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: dafZoom, f: at((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2) }; e.preventDefault(); }
      else if (e.touches.length === 1) { const now = Date.now(), t = e.touches[0];
        if (now - lastTap < 300) { e.preventDefault(); const f = at(t.clientX, t.clientY); dafZoom = dafZoom > 1.05 ? 1 : 2.4; fitDaf(dafZoom > 1 ? f : null); lastTap = 0; } else lastTap = now; }
    }, { passive: false });
    wrap.addEventListener('touchmove', e => { if (!pinch || e.touches.length !== 2) return; e.preventDefault();
      const [a, b] = e.touches, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      dafZoom = Math.min(3.5, Math.max(1, pinch.z * d / pinch.d)); $('#lrStage').style.transform = `scale(${wrap.clientWidth / 580 * dafZoom})`; }, { passive: false });
    wrap.addEventListener('touchend', e => { if (pinch && e.touches.length < 2) { const f = pinch.f; pinch = null; fitDaf(dafZoom > 1.02 ? f : null); } });
  }
  const mark = (html, q) => { const re = libWordRe(q); return re ? html.replace(/>([^<]+)</g, (m, t) => '>' + t.replace(re, x => `<mark>${x}</mark>`) + '<').replace(/^([^<]+)/, t => t.replace(re, x => `<mark>${x}</mark>`)) : html; };
  function alert0(t) { $('#lrBody') && ($('#lrBody').innerHTML = `<p class="lbnote">${esc(t)}</p>`); }

  /* ---------------- search, in every word of every book ---------------- */
  const PRE = 'והבכלמש';
  const nrm = w => String(w).replace(/[֑-ׇ]/g, '').replace(/[^א-ת]/g, '').replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ');
  const key = w => { w = nrm(w); return w.length > 1 ? w[0] + w.slice(1).replace(/[וי]/g, '') : w; };
  function libWordRe(q) {   /* a word in pointed text, letters with any points between them */
    const ws = String(q).split(/\s+/).map(nrm).filter(w => w.length > 1); if (!ws.length) return null;
    const P = '[\\u0591-\\u05C7]*', fin = { 'כ': '[כך]', 'מ': '[מם]', 'נ': '[נן]', 'פ': '[פף]', 'צ': '[צץ]' };
    return new RegExp(ws.map(w => [...w].map(c => (fin[c] || c) + P).join('')).join('|'), 'g');
  }
  const meta = {};
  async function shardsOf(where) { if (!meta[where]) meta[where] = getJSON(where + 'meta.json').then(m => new Set((m.shards || []).map(s => typeof s === 'string' ? s : s.name))).catch(() => new Set()); return meta[where]; }
  const unpack = s => { const out = []; let v = 0; for (const p of String(s).split('.')) { if (!p) continue; v += parseInt(p, 36); out.push(v); } return out; };
  async function postings(k, where) {
    const names = await shardsOf(where); let name = null;
    for (let n = k.length; n >= 2 && !name; n--) if (names.has(k.slice(0, n))) name = k.slice(0, n);
    if (!name) return [];
    const sh = await getJSON(where + name + '.json').catch(() => ({})); return sh[k] ? unpack(sh[k]) : [];
  }
  /* sections holding every word of the query (by the index); the words are checked in the text when shown */
  async function search(q, limit) {
    await load(); const ks = [...new Set(String(q).split(/\s+/).map(key).filter(w => w.length > 1))]; if (!ks.length) return { hits: [], total: 0 };
    /* the index of every book online, and the indexes of the packs in the phone (which answer without a connection) */
    const where = ['search/'].concat(LOCAL ? Object.keys(L.installed).map(p => 'search/' + p + '/') : []);
    const mul = 20000, lists = await Promise.all(ks.map(async k => [...new Set((await Promise.all(where.map(w => postings(k, w).catch(() => [])))).flat())].sort((a, b) => a - b)));
    let set = lists[0] || []; for (const l of lists.slice(1)) { const s = new Set(l); set = set.filter(x => s.has(x)); }
    const hits = set.map(p => ({ b: L.cat.books[Math.floor(p / mul)], k: p % mul })).filter(h => h.b && h.b.kind !== 'removed');
    return { hits: hits.slice(0, limit || hits.length), total: hits.length };
  }
  async function snippet(h, q) {
    try { const ch = await chunk(h.b.id, h.k), re = libWordRe(q); const segs = ch.seg.map(s => flat(s).join(' ').replace(/<[^>]+>/g, ''));
      const i = segs.findIndex(s => re && re.test(s)); if (re) re.lastIndex = 0; if (i < 0) return null;
      const s = segs[i], m = re.exec(s), at = m ? m.index : 0, a = Math.max(0, at - 60), z = Math.min(s.length, at + 90);
      const t = await toc(h.b.id).catch(() => null), sec = t && t.sections.find(x => x.k === h.k);
      return { seg: i, label: sec ? sec.label : '', html: (a ? '... ' : '') + esc(s.slice(a, z)).replace(libWordRe(q), x => `<mark>${x}</mark>`) + (z < s.length ? ' ...' : '') };
    } catch (e) { return null; }
  }

  /* ---------------- downloads (the Android shell does the work; see MainActivity) ---------------- */
  const fmt = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' גיגה' : Math.max(1, Math.round(n / 1e6)) + ' מגה';
  function packState() { try { return N && N.libPacks ? JSON.parse(N.libPacks()) : { installed: {}, active: {}, free: 0 }; } catch (e) { return { installed: {}, active: {}, free: 0 }; } }
  const packUrl = part => (L.cat.packsBase || 'https://github.com/bukchair/sidur-library/releases/download/packs/') + part + '.zip';
  function getPack(p) { if (!N || !N.libGet) return; const parts = partsOf(p); parts.forEach((x, i) => N.libGet(x, packUrl(x), 'סידור: ' + p.he + (parts.length > 1 ? ' (' + (i + 1) + '/' + parts.length + ')' : ''), !!store.get('libWifi', true))); }
  async function openSave() {
    await load(); if (curView !== 'libsave') nav('libsave', { depth: depth() }); drawSave();
    clearInterval(openSave.t); openSave.t = setInterval(() => { if (curView !== 'libsave') return clearInterval(openSave.t); drawSave(); }, 1500);
  }
  function drawSave() {
    const st = packState(); L.installed = st.installed || {};
    const used = Object.values(L.installed).reduce((a, x) => a + (x.bytes || 0), 0);
    $('#lsTop').innerHTML = LOCAL ? `<div class="lsbar"><b>הספרייה בטלפון: ${fmt(used)}</b><span>${st.free ? 'פנוי בטלפון: ' + fmt(st.free) : ''}</span></div>`
      : '<p class="lbnote">כאן, בדפדפן, הספרים נקראים ישר מהאינטרנט. הורדה לשימוש בלי אינטרנט קיימת באפליקציה לאנדרואיד.</p>';
    $('#lsList').innerHTML = L.packs.map(p => {
      const parts = partsOf(p), inst = packIn(p.id), acts = parts.map(x => (st.active || {})[x]).filter(Boolean);
      const act = acts.length ? { status: acts.some(a => a.status === 'run') ? 'run' : acts[0].status, pct: Math.round(parts.reduce((a, x) => a + (L.installed[x] ? 100 : ((st.active || {})[x] || {}).pct || 0), 0) / parts.length) } : null;
      const state = inst ? '<span class="ok">שמור</span>' : act ? `<span class="dl">${act.status === 'wait' ? 'ממתין ל-Wi-Fi' : act.status === 'unpack' ? 'פורס...' : 'יורד ' + (act.pct | 0) + '%'}</span>` : '';
      const btn = !LOCAL ? '' : inst ? `<button data-del="${p.id}">מחיקה</button>` : act ? `<button data-cancel="${p.id}">ביטול</button>` : `<button class="main" data-get="${p.id}">הורדה</button>`;
      return `<li><div class="t"><b>${esc(p.he)}${p.base ? ' <em>בסיס</em>' : ''}</b><small>${esc(p.desc || '')} · ${fmt(p.zipBytes || p.bytes || 0)}</small>${act && act.pct ? `<i class="pr" style="--p:${act.pct | 0}%"></i>` : ''}</div>${state}${btn}</li>`;
    }).join('');
    $('#lsWifi').setAttribute('aria-checked', String(!!store.get('libWifi', true)));
  }

  /* ---------------- events ---------------- */
  function wire() {
    /* dragging turns the room; a short tap walks up to the wall in front, a tap at the side turns one wall */
    const hall = $('#lbHall'); let drag = null;
    hall.addEventListener('pointerdown', e => { if (area || book || drawerOpen) return; drag = { x: e.clientX, a: H.a, moved: 0, lx: e.clientX, v: 0 }; try { hall.setPointerCapture(e.pointerId); } catch (err) { } });
    hall.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; drag.moved = Math.max(drag.moved, Math.abs(dx)); drag.v = e.clientX - drag.lx; drag.lx = e.clientX; if (drag.moved > 6) { H.a = drag.a + dx * (45 / Math.max(150, 560 * H.s)); paint(false); } });
    hall.addEventListener('pointerup', e => { if (!drag) return; const d = drag; drag = null;
      if (d.moved <= 6) { const r = hall.getBoundingClientRect(), x = (e.clientX - r.left) / r.width; return x < .16 ? turn(1) : x > .84 ? turn(-1) : enterArea(); }
      const dx = e.clientX - d.x, from = Math.round(d.a / 45) * 45; let to = Math.round((H.a + d.v * .5) / 45) * 45;
      if (to === from && Math.abs(dx) > 36) to = from + Math.sign(dx) * 45;
      H.a = to; paint(true); });
    /* a mouse wheel or two fingers on a trackpad turn one wall at a time */
    let wheelAt = 0;
    hall.addEventListener('wheel', e => { if (area || book || drawerOpen) return; e.preventDefault(); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 8 || Date.now() - wheelAt < 420) return; wheelAt = Date.now(); turn(d > 0 ? 1 : -1); }, { passive: false });
    hall.addEventListener('pointercancel', () => { if (drag) { drag = null; H.a = Math.round(H.a / 45) * 45; paint(true); } });
    $('#lbNext').onclick = () => turn(1); $('#lbPrev').onclick = () => turn(-1); $('#lbGo').onclick = enterArea;
    $('#lbChips').onclick = e => { const b = e.target.closest('[data-keep]'); if (b && !drawerOpen) openKeep(b.dataset.keep, b); };
    document.addEventListener('keydown', e => { if (curView !== 'library' || area || book || drawerOpen || e.target.closest('input,textarea')) return; if (e.key === 'ArrowLeft') turn(1); else if (e.key === 'ArrowRight') turn(-1); });
    $('#lbRows').onclick = e => { const b = e.target.closest('[data-vol]'); if (!b || book) return; const s = SETS[+b.closest('[data-set]').dataset.set]; cur = { s }; b.classList.add('pull'); setTimeout(() => openVol(s.vols[+b.dataset.vol], b, s.tex), reduce() ? 0 : 230); };
    $('#lbCase').addEventListener('click', e => {
      const x = e.target.closest('[data-book]'); if (x && book) { const k = x.dataset.k; if (k === undefined) { const bk = L.by[x.dataset.book]; book.v = { name: short(bk.he), books: [bk] }; return drawContents(book.v); } return openBook(x.dataset.book, +k); }
    });
    $('#lbDim').onclick = () => { if (drawerOpen) return closeTray(); if (book) closeVol(); };
    $('#lbTray').addEventListener('click', e => {
      if (e.target.id === 'lbTrayX') return closeTray();
      const o = e.target.closest('[data-open],[data-go]'); if (!o) return;
      if (o.dataset.go) { closeTray(); return go(o.dataset.go); }
      closeTray(); openBook(o.dataset.open, o.dataset.k !== undefined ? +o.dataset.k : null, { label: o.dataset.label, seg: o.dataset.seg !== undefined ? +o.dataset.seg : null });
    });
    $('#lbFind').onclick = () => go('#find');
    $('#lbBack').onclick = () => { if (drawerOpen) return closeTray(); if (book) return closeVol(); if (area) return leaveArea(); history.back(); };
    $('#lrPrev').onclick = () => step(-1); $('#lrNext').onclick = () => step(1); swipe($('#lrBody'));
    $('#lrModes').onclick = e => { const b = e.target.closest('[data-mode]'); if (!b) return; R.mode = b.dataset.mode; store.set('libmode', R.mode); drawReader(); };
    $('#lrBody').addEventListener('click', e => {
      if (e.target.id === 'lrZoom') { dafZoom = dafZoom > 1.05 ? 1 : 2.4; return fitDaf(dafZoom > 1 ? { x: 290, y: 60, cx: $('#lrDaf').clientWidth / 2, cy: 0, top: 0 } : null); }
      const m = e.target.closest('[data-mark]'); if (m) { const i = +m.dataset.mark, sec = R.t.sections.find(x => x.k === R.k), marks = store.get('libmarks', []), at = marks.findIndex(f => f.id === R.id && f.k === R.k && f.seg === i);
        if (at >= 0) marks.splice(at, 1); else marks.unshift({ id: R.id, k: R.k, seg: i, label: sec.label, snip: (document.querySelector('#ls' + i + ' .txt') || {}).textContent.slice(0, 40) }); store.set('libmarks', marks.slice(0, 200)); m.textContent = at >= 0 ? '☆' : '★'; return; }
      const pk = e.target.closest('[data-pick]'); if (pk) { const pick = store.get('libcomm', {}), on = pk.getAttribute('aria-pressed') === 'true';
        if (!on && R.shown.size >= 40) return; pick[pk.dataset.pick] = !on; store.set('libcomm', pick); R.pickOpen = true; R.open = {}; const top = window.scrollY; return drawReader().then(() => window.scrollTo(0, top)); }
      if (e.target.closest('.lrpick summary')) { R.pickOpen = !$('.lrpick').open; return; }
      const b = e.target.closest('[data-seg][data-c]'); if (!b) return; const i = +b.dataset.seg, j = +b.dataset.c; R.open[i] = R.open[i] === j ? undefined : j;
      chunk(R.id, R.k).then(drawRead);
    });
    $('#lrStar').onclick = () => { const f = store.get('libfav', []), at = f.findIndex(x => x.id === R.id && x.k === R.k), sec = R.t.sections.find(x => x.k === R.k);
      if (at >= 0) f.splice(at, 1); else f.unshift({ id: R.id, k: R.k, label: sec.label }); store.set('libfav', f.slice(0, 200)); $('#lrStar').setAttribute('aria-pressed', String(at < 0)); };
    $('#lsList').onclick = e => { const g = e.target.closest('[data-get],[data-cancel],[data-del]'); if (!g || !N) return;
      const p = L.packs.find(x => x.id === (g.dataset.get || g.dataset.cancel || g.dataset.del));
      if (g.dataset.get) getPack(p); if (g.dataset.cancel) partsOf(p).forEach(x => N.libCancel(x)); if (g.dataset.del) partsOf(p).forEach(x => N.libDelete(x)); setTimeout(drawSave, 300); };
    $('#lsWifi').onclick = () => { store.set('libWifi', !store.get('libWifi', true)); drawSave(); };
    window.addEventListener('resize', () => { if (curView === 'library') { sizeHall(); paint(false); } if (curView === 'libread') fitDaf(); });
    /* the shell tells us when a pack has landed */
    window.SidurLibChanged = () => { refreshInstalled(); if (curView === 'library' && !area) { drawHall(); paint(false); } if (curView === 'libsave') drawSave(); };
  }
  /* a page turns over on its spine: forward the page lifts from the left and goes over to the right, as in a Hebrew
     book; back it comes over from the right. The browser photographs the page before and after (View Transitions). */
  function turnPage(dir, change) {
    const root = document.documentElement;
    if (reduce() || !document.startViewTransition) return change();
    root.dataset.turn = dir > 0 ? 'fwd' : 'back';
    const t = document.startViewTransition(async () => { await change(); window.scrollTo(0, 0); });
    t.finished.finally(() => { delete root.dataset.turn; });
  }
  async function step(d) {
    const i = R.t.sections.findIndex(x => x.k === R.k), s = R.t.sections[i + d]; if (!s) return;
    turnPage(d, async () => { R.k = s.k; R.open = {}; R.hl = null; await drawReader(); });
  }
  /* a swipe turns the page too: a finger moving right turns forward, left turns back */
  function swipe(el) {
    let x0 = 0, y0 = 0, on = false;
    el.addEventListener('touchstart', e => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; on = e.touches.length === 1; }, { passive: true });
    el.addEventListener('touchend', e => { if (!on) return; on = false; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6 && !(e.target.closest && e.target.closest('#lrDaf'))) step(dx > 0 ? 1 : -1); }, { passive: true });
  }
  let wired = false;
  async function open(fromBack) {
    if (fromBack) show('library'); else if (curView !== 'library') nav('library', { depth: depth() });
    if (!wired) { wired = true; wire(); }
    try { await load(); } catch (e) { head('ספרייה', 'הספרייה עוד לא זמינה'); return; }
    if (fromBack && (book || area)) { if (book) head(book.v.name, (cur ? cur.s.name + ' › ' : '') + book.v.name); return; }
    buildSets(); drawHall(); sizeHall();
    if (book) closeVol(true); if (drawerOpen) closeTray(); if (area) leaveArea();
    /* the room comes round to the wall one stood at last */
    const at = Math.min(7, Math.max(0, store.get('libwall', 0) | 0)); head('ספרייה', `${num(L.count)} ספרים · ${HINT}`); H.zoom = 0; H.a = at * 45 - 45; paint(false);
    requestAnimationFrame(() => requestAnimationFrame(() => { H.a = at * 45; paint(true, true); }));
  }
  window.SidurLib = { open, openBook, openSave, search, snippet, load, packs: () => L.packs, getPack, cat: () => L.cat, back: () => { if (curView === 'library' && (drawerOpen || book || area)) { $('#lbBack').click(); return true; } return false; }, reader: () => curView === 'libread' && drawReader() };
})();
