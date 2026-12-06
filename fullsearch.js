/* fullsearch.js - search in the words of everything built into the app, without a connection (index in fts/, built by
   tools/build-search-index.mjs): prayers, Tehillim, Chumash with Rashi and his commentators, Chok LeYisrael, the commentaries.
   The library has its own index in library.js. Hits are found by the index; the words are shown in their place when a row is drawn. */
'use strict';
(function () {
  const SUP = { s: 'שפתי חכמים', g: 'גור אריה', m: 'מזרחי', b: 'ברטנורא', d: 'משכיל לדוד', h: 'אור החיים' }, ALLP = (window.CalCore ? CalCore.PARSHA : []).concat(['וזאת הברכה']);
  const PRE = ['', 'ו', 'ה', 'ב', 'כ', 'ל', 'מ', 'ש', 'וה', 'וב', 'ול', 'שה', 'שב', 'בה', 'מה', 'לה', 'כש', 'וש', 'דה'];   /* a word with the little letters before it */
  const GROUPS = [['p', 'בנוסח התפילות'], ['t', 'בתהילים'], ['o', 'בחומש ובתרגום'], ['r', 'ברש"י ובמפרשיו'], ['k', 'בחוק לישראל'], ['c', 'בפירושים על התפילה'], ['h', 'בפירושים על תהילים'], ['g', 'במדריך']];
  const nrm = w => String(w).replace(/[֑-ׇ]/g, '').replace(/[^א-ת]/g, '').replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ');
  const key = w => { w = nrm(w); return w.length > 1 ? w[0] + w.slice(1).replace(/[וי]/g, '') : w; };
  const fileOf = n => [...n].map(c => (c.charCodeAt(0) - 0x5D0).toString(36)).join('_');
  const json = f => fetch(f).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  const memo = {}, once = f => memo[f] || (memo[f] = json(f).catch(e => { delete memo[f]; throw e; }));
  const meta = () => once('fts/meta.json').then(m => { if (!m.set) m.set = new Set(m.shards); return m; });
  const unpack = s => { const out = []; let v = 0; for (const p of s.split('.')) { v += parseInt(p, 36); out.push(v); } return out; };
  async function postings(k) { const m = await meta(), f = fileOf(k.slice(0, 2)); if (!m.set.has(f)) return []; const sh = await once('fts/' + f + '.json'); return sh[k] ? unpack(sh[k]) : []; }
  /* every word of the query, with or without the little letters before it */
  async function search(q) {
    const words = [...new Set(String(q).split(/\s+/).map(nrm).filter(w => w.length > 1))]; if (!words.length) return [];
    const m = await meta(); let set = null;
    for (const w of words) {
      const all = await Promise.all(PRE.map(p => postings(key(p + w)))), one = new Set(); all.forEach(l => l.forEach(x => one.add(x)));
      set = set === null ? one : new Set([...set].filter(x => one.has(x))); if (!set.size) return [];
    }
    return [...set].sort((a, b) => a - b).map(i => m.docs[i]);
  }
  const groupOf = d => { const k = d[0]; if (k === 'v') return d.endsWith('|o') ? 'o' : 'r'; return k === 'a' ? 'p' : k === 'i' ? 'k' : k; };
  function byGroup(docs) { const by = {}; docs.forEach(d => { const g = groupOf(d); (by[g] = by[g] || []).push(d); }); return GROUPS.filter(x => by[x[0]]).map(x => ({ id: x[0], title: x[1], docs: by[x[0]] })); }

  /* a word in pointed text: any points between the letters, and vav or yod may stand between them */
  function wordRe(q) {
    const ws = String(q).split(/\s+/).map(nrm).filter(w => w.length > 1); if (!ws.length) return null;
    const P = '[\\u0591-\\u05C7]*', V = '(?:[\\u05D5\\u05D9]' + P + ')*', fin = { 'כ': '[כך]', 'מ': '[מם]', 'נ': '[נן]', 'פ': '[פף]', 'צ': '[צץ]' };
    return new RegExp(ws.map(w => [...w.replace(/[וי]/g, '')].map(c => (fin[c] || c) + P).join(V)).join('|'), 'g');
  }
  const strip = s => String(s).replace(/<[^>]+>/g, ' ').replace(/~/g, '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ');
  async function textOf(d) {
    const a = d.split('|');
    if (a[0] === 'p') return { label: labelOfPrayer(a[1], (await once('content.json'))[a[1]]), text: (await once('content.json'))[a[1]] };
    if (a[0] === 't') return { label: 'תהילים פרק ' + CalCore.heNum(+a[1]), text: (await once('content.json'))['tehilim/t' + a[1]] };
    if (a[0] === 'v') {
      const i = +a[1], where = ALLP[i] + ' ' + CalCore.heNum(+a[2]) + ', ' + CalCore.heNum(+a[3]), n = String(i + 1).padStart(2, '0');
      if (a[4] === 'o' || a[4] === 'r') { const V = (await once('smv/p' + n + '.json')).v.find(x => x[0] === +a[2] && x[1] === +a[3]); if (!V) return { label: where, text: '' };
        return a[4] === 'o' ? { label: where, text: V[2] + ' ' + (V[3] || '') } : { label: 'רש"י · ' + where, text: (V[5] || []).map(r => r.slice(0, 2).join(' ')).join(' ') }; }
      const f = await once('smv/' + a[4] + n + '.json'); return { label: SUP[a[4]] + ' · ' + where, text: (f[a[2] + ':' + a[3]] || []).map(x => x.slice(1).join(' ')).join(' ') };
    }
    if (a[0] === 'k') { const j = await once('chok/' + a[1] + '/' + a[2] + '.json'), p = j.portions[+a[3]] || {}; return { label: j.parsha + ' · ' + j.day + ' · ' + (p.k || ''), text: (p.rows ? p.rows.map(r => r[1]) : p.t || []).join(' ') }; }
    if (a[0] === 'i') return { label: 'הקדמות חוק לישראל', text: JSON.stringify(await once('chok/intro.json')).replace(/["{}[\]]/g, ' ') };
    if (a[0] === 'c') { const f = await once('commentary/' + a[1] + '.json'), u = f.units[a[2]] || {}; return { label: u.h || a[1], text: u.t || '' }; }
    if (a[0] === 'h') { const f = await once('commentary/tehillim/' + String(a[1]).padStart(3, '0') + '.json'), ix = await once('commentary/index.json'), t = ix.tehillim.find(x => x.id === a[3]); return { label: (t ? t.he : a[3]) + ' · תהילים ' + CalCore.heNum(+a[1]) + ', ' + CalCore.heNum(+a[2]), text: ((f.verses[a[2]] || {})[a[3]] || []).join(' ') }; }
    if (a[0] === 'a') { const h = await once('haman.json'); return { label: 'פרשת המן', text: JSON.stringify([h.before, h.verses, h.after]).replace(/["{}[\]]/g, ' ') }; }
    if (a[0] === 'g') return { label: 'מדריך · ' + a[1], text: '' };
    return { label: d, text: '' };
  }
  function labelOfPrayer(f, raw) {
    const m = String(raw || '').match(/-----([^\r\n]+)/); if (m) return m[1].trim();
    const first = strip(String(raw || '').split(/\r?\n/).filter(l => l.trim() && !/^\s*\(/.test(l)).join(' ')).replace(/[֑-ׇ]/g, '').replace(/K/g, '').trim().split(' ').slice(0, 7).join(' ');
    return first || f;
  }
  async function snippet(d, q) {
    const t = await textOf(d), s = strip(t.text).replace(/K/g, ''), re = wordRe(q), m = re && re.exec(s); let html = '';
    if (m) { const a = Math.max(0, m.index - 60), z = Math.min(s.length, m.index + 100); html = (a ? '... ' : '') + esc(s.slice(a, z)).replace(wordRe(q), x => `<mark>${x}</mark>`) + (z < s.length ? ' ...' : ''); }
    else if (s) html = esc(s.slice(0, 120)) + (s.length > 120 ? ' ...' : '');
    return { label: t.label, html };
  }
  async function open(d) {
    const a = d.split('|');
    if (a[0] === 'p') { const t = await textOf(d); return go('page:' + a[1], t.label); }
    if (a[0] === 't') return SidurExtras.goTarget('ps:' + a[1]);
    if (a[0] === 'v') return Luach.openVerse(+a[1], +a[2], +a[3]);
    if (a[0] === 'k') return SidurExtras.openChokAt(+a[1], a[2]);
    if (a[0] === 'i') return SidurExtras.openChokAt(1, 'intro');
    if (a[0] === 'c') return SidurCom.openUnit(a[1], a[2]);
    if (a[0] === 'h') return SidurCom.openVerse(+a[1], +a[2]);
    if (a[0] === 'a') return go('#haman');
    if (a[0] === 'g') return go('#guide');
  }
  window.SidurFts = { search, byGroup, snippet, open };
})();
