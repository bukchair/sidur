/* minyanim.js - the minyanim of the Karlin-Stolin synagogues (data in minyanim-data.js, scanned from the community's bot):
   the nearest minyan by the clock with navigation to it, all the minyanim of a city, one synagogue, and alerts for a
   minyan the user picks for each prayer. Times tied to sunset move with it from day to day; the rest are fixed hours. */
'use strict';
(function () {
  const DATA = window.MINYANIM || { cities: [] }, PRAYERS = ['שחרית', 'מנחה', 'מעריב'], N = window.SidurNative || null;
  const SCAN = new Date(2026, 10, 2, 12), DAY_NAMES = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'], BEFORE = [10, 15, 20, 30];
  const pad = n => String(n).padStart(2, '0'), hm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  const alert0 = store.get('minAlert', null);
  const A = alert0 || { before: 15, days: [0, 1, 2, 3, 4, 5], picks: {} };
  let cityName = store.get('minCity', ''), tab = '', shulAt = -1, picking = '';

  /* ---- which city ---- */
  const cities = DATA.cities;
  function cityOf(name) { return cities.find(c => c.n === name) || null; }
  function defaultCity() {
    if (cityName && cityOf(cityName)) return cityOf(cityName);
    const here = (place().name || '').split(',')[0].trim();
    const hit = cityOf(here); if (hit) return hit;
    /* a city without minyanim of its own: the closest city in the list, if it is near */
    const p = place(); if (!p.latitude) return null; const me = { lat: toDeg(p.latitude), lon: toDeg(p.longitude) }; let best = null, bd = 30;
    for (const c of cities) if (c.geo) { const d = kmBetween(me, { lat: c.geo[0], lon: c.geo[1] }); if (d < bd) { bd = d; best = c; } }
    return best;
  }

  /* ---- the sunset's move since the scan day: only the difference is used, so each city keeps the scan's own time ---- */
  const rad = Math.PI / 180, memo = {};
  function sunsetUtc(d, lat, lon) {
    const y = d.getFullYear(), m = d.getMonth() + 1, a = Math.floor((14 - m) / 12), Y = y + 4800 - a, M = m + 12 * a - 3;
    const jdn = d.getDate() + Math.floor((153 * M + 2) / 5) + 365 * Y + Math.floor(Y / 4) - Math.floor(Y / 100) + Math.floor(Y / 400) - 32045;
    let t = 720;
    for (let i = 0; i < 3; i++) {
      const T = (jdn - 0.5 + t / 1440 - 2451545) / 36525, L = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360, G = 357.52911 + T * (35999.05029 - 0.0001537 * T), e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
      const C = Math.sin(G * rad) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * G * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * G * rad) * 0.000289;
      const om = (125.04 - 1934.136 * T) * rad, lam = L + C - 0.00569 - 0.00478 * Math.sin(om), ob = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(om);
      const dec = Math.asin(Math.sin(ob * rad) * Math.sin(lam * rad)) / rad, yy = Math.tan(ob / 2 * rad) ** 2;
      const eq = 4 / rad * (yy * Math.sin(2 * L * rad) - 2 * e * Math.sin(G * rad) + 4 * e * yy * Math.sin(G * rad) * Math.cos(2 * L * rad) - 0.5 * yy * yy * Math.sin(4 * L * rad) - 1.25 * e * e * Math.sin(2 * G * rad));
      const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec * rad)) - Math.tan(lat * rad) * Math.tan(dec * rad)) / rad;
      t = 720 - 4 * (lon - ha) - eq;
    }
    return t;
  }
  function ilOffset(d) {                                 /* minutes from UTC in Israel on that day, summer time included */
    try { const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', hour12: false, hour: 'numeric', minute: 'numeric', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(d), g = k => +p.find(x => x.type === k).value;
      return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute')) - d.getTime()) / 60000; } catch (e) { return 120; }
  }
  function moved(c, d) {
    if (!c.geo) return 0;
    const key = c.n + d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
    if (memo[key] === undefined) { const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
      memo[key] = sunsetUtc(noon, c.geo[0], c.geo[1]) + ilOffset(noon) - sunsetUtc(SCAN, c.geo[0], c.geo[1]) - ilOffset(SCAN); }
    return memo[key];
  }

  /* ---- the minyanim of a day: the times of the week, or of Shabbat where the bot has them ---- */
  function dayRows(c, d, prayer) {
    const src = d.getDay() === 6 ? c.shabbat : c.week, list = (src && src[prayer]) || [];
    return list.map((m, i) => ({ i, p: prayer, min: m.o ? Math.round(m.t + moved(c, d)) : m.t, s: m.s, r: m.r || '', o: m.o || 0 })).sort((a, b) => a.min - b.min || a.i - b.i);
  }
  function upcoming(c, from, count) {
    const out = [];
    for (let k = 0; k < 8 && out.length < count; k++) {
      const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + k), nowMin = k ? -1 : from.getHours() * 60 + from.getMinutes();
      PRAYERS.flatMap(p => dayRows(c, d, p)).filter(m => m.min >= nowMin).sort((a, b) => a.min - b.min).forEach(m => out.push(Object.assign(m, { k, d })));
    }
    return out.slice(0, count);
  }
  const soon = (m, from) => { const left = Math.round((new Date(m.d.getFullYear(), m.d.getMonth(), m.d.getDate(), 0, m.min) - from) / 60000);
    if (left <= 0) return 'עכשיו'; if (left < 60) return `עוד ${left} דק'`; if (left < 180) return `עוד ${Math.floor(left / 60)} שע' ו-${left % 60} דק'`;
    return m.k === 0 ? 'היום' : m.k === 1 ? 'מחר' : 'יום ' + DOW[m.d.getDay()].replace(' קודש', ''); };
  const tie = m => m.o ? (m.o < 0 ? `${-m.o} דק' לפני השקיעה` : `${m.o} דק' אחרי השקיעה`) : '';
  const shulLine = (c, m) => [m.r, c.shuls[m.s].a].filter(Boolean).join(' · ');
  const navBtn = (c, s, label, cls) => c.shuls[s].a ? `<button class="${cls || 'mnv'}" data-nav="${s}">${label || 'ניווט'}</button>` : '';

  function navigate(c, s) { const a = c.shuls[s].a; if (!a) return; const u = shulLinks({ q: a })[0][1]; if (IS_APP || u.startsWith('geo:')) location.href = u; else window.open(u, '_blank', 'noopener'); }

  /* ---- a city must be chosen once when the siddur's city has no minyanim in the list ---- */
  const cityPick = () => `<label class="mcity"><span class="sr">עיר</span><select id="minCitySel">${cities.some(x => x.n === (defaultCity() || {}).n) ? '' : '<option value="">בחירת עיר</option>'}${['ארץ ישראל', 'ארצות הברית', 'אנגליה'].map(k => `<optgroup label="${k}">${cities.filter(x => x.c === k).map(x => `<option value="${esc(x.n)}"${(defaultCity() || {}).n === x.n ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
  const dateLine = d => 'יום ' + DOW[d.getDay()].replace(' קודש', '');
  const SOURCE = '<p class="msrc">מקור: בוט הרישומון של הקהילה, נסרק ב-2.11.2026. זמנים לפי השקיעה מתעדכנים מדי יום, ושאר השעות כפי שנסרקו. כדאי לוודא בבית הכנסת.</p>';

  /* ================= all the minyanim of the city ================= */
  function draw() {
    const el = $('#minBody'), c = defaultCity(), now = NOW();
    if (!c) { el.innerHTML = `<div class="mhead">${cityPick()}</div><p class="mnone">בחרו עיר כדי לראות את המניינים שלה.</p>${SOURCE}`; return; }
    const next = upcoming(c, now, 1)[0], today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), nowMin = now.getHours() * 60 + now.getMinutes();
    if (!tab) tab = next && next.k === 0 ? next.p : 'שחרית';
    const rows = dayRows(c, today, tab), isShabbat = now.getDay() === 6;
    el.innerHTML = `<div class="mhead">${cityPick()}<span>${esc(dateLine(now))}</span></div>`
      + (next ? `<div class="mhero" data-near="1"><span class="mhm"><small>המניין הקרוב · ${esc(soon(next, now))}</small><b>${esc(next.p)} ${hm(next.min)}</b><span>${esc(c.shuls[next.s].n)}${c.shuls[next.s].a ? ', ' + esc(c.shuls[next.s].a) : ''}</span></span>${navBtn(c, next.s, 'ניווט', 'mnvb')}</div>` : '')
      + `<div class="mtabs" role="tablist">${PRAYERS.map(p => `<button role="tab" aria-selected="${p === tab}" data-tab="${p}">${p}</button>`).join('')}</div>`
      + (rows.length ? `<ul class="mlist">${rows.map(m => `<li class="${m.min < nowMin ? 'past' : ''}"><button data-shul="${m.s}"><b>${hm(m.min)}</b><span class="mw"><span>${esc(c.shuls[m.s].n)}</span><small>${esc(shulLine(c, m))}</small></span>${m.o ? '<i class="mtie">לפי השקיעה</i>' : ''}</button></li>`).join('')}</ul>`
        : `<p class="mnone">${isShabbat && !c.shabbat ? 'אין במאגר זמני שבת לעיר הזו.' : 'אין במאגר מניין ' + esc(tab) + ' בעיר הזו ביום הזה.'}</p>`)
      + (now.getDay() === 5 ? '<p class="mnone">בערב שבת הזמנים עשויים להיות שונים.</p>' : '')
      + `<p style="margin:14px 0 6px"><button class="pbtn" id="minToAlerts">התראות על מניינים</button></p>`
      + `<div class="mcap2">בתי הכנסת בעיר</div><ul class="mlist">${c.shuls.map((s, i) => `<li><button data-shul="${i}"><span class="mw" style="grid-column:1/-1"><span>${esc(s.n)}</span><small>${esc(s.a || 'אין כתובת במאגר')}</small></span></button></li>`).join('')}</ul>` + SOURCE;
  }

  /* ================= the nearest one, what a notification opens ================= */
  function drawNear() {
    const el = $('#minNearBody'), c = defaultCity(), now = NOW();
    const list = c ? upcoming(c, now, 5) : [], m = list[0];
    if (!m) { el.innerHTML = `<div class="mhead">${cityPick()}</div><p class="mnone">${c ? 'אין במאגר מניין קרוב בעיר הזו.' : 'בחרו עיר כדי לראות את המניין הקרוב.'}</p>`; return; }
    const tied = tie(m), prayerOpen = m.k === 0 && m.p !== 'שחרית' ? (m.p === 'מעריב' ? 'ערבית' : m.p) : (m.k === 0 ? 'שחרית' : '');
    el.innerHTML = `<div class="mbig"><small>${esc(m.p)} · ${esc(c.n)}</small><b>${hm(m.min)}</b><em>${esc(soon(m, now))}${tied ? ' · ' + esc(tied) : ''}</em><strong>${esc(c.shuls[m.s].n)}</strong><span>${esc(shulLine(c, m)) || 'אין כתובת במאגר'}</span></div>`
      + navBtn(c, m.s, 'ניווט למניין', 'mnvbig')
      + (prayerOpen ? `<button class="pbtn mopen" data-pray="${prayerOpen}">לפתוח ${prayerOpen} בסידור</button>` : '')
      + (list.length > 1 ? `<div class="mcap2">המניינים הבאים</div><ul class="mlist">${list.slice(1).map(x => `<li><div class="mrow"><b>${hm(x.min)}</b><span class="mw"><span>${esc(c.shuls[x.s].n)}</span><small>${esc([x.k ? soon(x, now) : '', x.p, shulLine(c, x)].filter(Boolean).join(' · '))}</small></span>${navBtn(c, x.s)}</div></li>`).join('')}</ul>` : '')
      + '<p style="margin:12px 0 6px;text-align:center"><button class="lnk" id="minAll">כל המניינים בעיר</button></p>';
  }

  /* ================= one synagogue ================= */
  function drawShulPage() {
    const el = $('#minShulBody'), c = defaultCity(); if (!c || !c.shuls[shulAt]) return; const s = c.shuls[shulAt], d = NOW(), base = d.getDay() === 6 ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1) : d;
    const chips = rows => rows.filter(m => m.s === shulAt).map(m => `<span class="mchip${m.o ? ' tied' : ''}"><b>${hm(m.min)}</b><small>${esc(m.o ? (m.o < 0 ? 'לפני השקיעה' : 'אחרי השקיעה') : m.r)}</small></span>`).join('');
    const groups = PRAYERS.map(p => [p, chips(dayRows(c, base, p))]).filter(g => g[1]);
    const sat = c.shabbat ? PRAYERS.map(p => { const r = (c.shabbat[p] || []).filter(m => m.s === shulAt); return r.map(m => `<span class="mchip"><b>${hm(m.t)}</b><small>${p}</small></span>`).join(''); }).join('') : '';
    el.innerHTML = `<h2 class="mname">${esc(s.n)}</h2><p class="maddr">${esc(s.a || 'אין כתובת במאגר')}</p>` + navBtn(c, shulAt, 'ניווט לבית הכנסת', 'mnvbig')
      + groups.map(g => `<div class="mgrp"><h3>${g[0]}</h3><div>${g[1]}</div></div>`).join('')
      + (sat ? `<div class="mgrp"><h3>שבת קודש</h3><div>${sat}</div></div>` : '')
      + (groups.length || sat ? '' : '<p class="mnone">אין במאגר זמנים לבית הכנסת הזה.</p>') + SOURCE;
  }

  /* ================= alerts ================= */
  const saveA = () => { store.set('minAlert', A); if (window.SidurPerm) SidurPerm(); };
  function pickRow(c, p) { const k = A.picks[p]; return k && k.city === c.n ? ((c.week[p] || [])[k.i] || null) : null; }
  function drawAlerts() {
    const el = $('#minAlertBody'), c = defaultCity(), d = NOW(), base = d.getDay() === 6 ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1) : d;
    let info = null; try { info = N ? JSON.parse(N.info()) : null; } catch (e) { }
    if (!c) { el.innerHTML = `<div class="mhead">${cityPick()}</div><p class="mnone">בחרו עיר כדי להגדיר התראות.</p>`; return; }
    el.innerHTML = `<div class="mhead">${cityPick()}</div>`
      + (N && info && !info.notify ? '<p class="mnone">כדי שההתראה תופיע בזמן, צריך לאשר לסידור להציג התראות.</p><p><button class="pbtn main" id="minAsk">אישור התראות</button></p>' : '')
      + (!N && !window.Capacitor ? '<p class="mnone">ההתראות פועלות באפליקציה. כאן, בדפדפן, הבחירה רק נשמרת.</p>' : '')
      + '<div class="mcap2">על איזה מניין להזכיר לי</div><div class="mpicks">' + PRAYERS.map(p => {
        const k = A.picks[p], m = pickRow(c, p), on = !!(k && k.on && m), list = dayRows(c, base, p);
        const label = m ? hm(m.o ? Math.round(m.t + moved(c, base)) : m.t) + ' · ' + c.shuls[m.s].n + (m.o ? ' · לפי השקיעה' : '') : (list.length ? 'לא נבחר מניין' : 'אין במאגר מניין כזה');
        return `<div class="mpick"><span class="mw"><span class="mpn">${p}</span><small>${esc(label)}</small>${list.length ? `<button class="lnk" data-change="${p}">${picking === p ? 'סגירה' : 'שינוי המניין'}</button>` : ''}</span><button class="msw" role="switch" aria-checked="${on}" aria-label="${p}" data-sw="${p}"${m ? '' : ' disabled'}><i></i></button></div>`
          + (picking === p ? `<ul class="mlist mchoose">${list.map(x => `<li><button data-choose="${p}:${x.i}"><b>${hm(x.min)}</b><span class="mw"><span>${esc(c.shuls[x.s].n)}</span><small>${esc(x.r)}</small></span></button></li>`).join('')}</ul>` : '');
      }).join('') + '</div>'
      + '<div class="mcap2">כמה זמן לפני המניין</div><div class="mchips4">' + BEFORE.map(b => `<button aria-pressed="${A.before === b}" data-before="${b}">${b} דק'</button>`).join('') + '</div>'
      + '<div class="mcap2">באילו ימים</div><div class="mchips7">' + DAY_NAMES.map((n, i) => `<button aria-pressed="${A.days.includes(i)}" data-day="${i}">${n}</button>`).join('') + '</div>'
      + '<p class="mnone">ההתראה פועלת גם בלי אינטרנט. מניין שנקבע לפי השקיעה מתעדכן מעצמו מדי יום. לחיצה על ההתראה פותחת את המניין הקרוב.</p>';
  }

  /* the plan of alarms: extras.js calls this while it plans the reminders */
  function addAlarms(alarms, nowMs, dayAt, horizon) {
    Object.keys(A.picks).forEach((p, pi) => {
      const k = A.picks[p]; if (!k || !k.on) return; const c = cityOf(k.city), m = c && (c.week[p] || [])[k.i]; if (!m) return;
      const s = c.shuls[m.s];
      for (let day = 0; day <= horizon; day++) {
        const d = dayAt(day, 12), wd = d.getDay(); if (!A.days.includes(wd)) continue;
        /* on Shabbat: the same synagogue, at its Shabbat time, where the list has one */
        const row = dayRows(c, d, p).find(x => wd === 6 ? x.s === m.s : x.i === k.i);
        if (!row) continue;
        const at = dayAt(day, 0, row.min - A.before).getTime(); if (at <= nowMs) continue;
        alarms.push({ id: 900 + pi, at, title: `${p} בעוד ${A.before} דקות`, text: `${hm(row.min)} · ${s.n}${s.a ? '\n' + s.a : ''}`, go: '#minnear', nav: s.a || '' });
      }
    });
  }

  /* ---- what the home page's changing panel shows ---- */
  function homeRow(now) {
    const c = defaultCity(); if (!c) return null; const m = upcoming(c, now, 1)[0]; if (!m || m.k > 0) return null;
    return { cap: 'המניין הקרוב · ' + soon(m, now), title: m.p + ' ' + hm(m.min), shul: c.shuls[m.s].n };
  }

  /* ---- presses ---- */
  function setCity(v) { cityName = v; store.set('minCity', v); tab = ''; picking = ''; redraw(); }
  function redraw() { if (curView === 'min') draw(); else if (curView === 'minnear') drawNear(); else if (curView === 'minshul') drawShulPage(); else if (curView === 'minalert') drawAlerts(); }
  function onBody(e) {
    const c = defaultCity(), t = e.target, b = t.closest('[data-nav]');
    if (b) { e.stopPropagation(); return c && navigate(c, +b.dataset.nav); }
    const tabB = t.closest('[data-tab]'); if (tabB) { tab = tabB.dataset.tab; return draw(); }
    const sh = t.closest('[data-shul]'); if (sh) { shulAt = +sh.dataset.shul; nav('minshul', { depth: depth(), shul: shulAt }); return drawShulPage(); }
    if (t.closest('[data-near]')) return openNear();
    const pr = t.closest('[data-pray]'); if (pr) { try { SidurExtras.goTarget('tfila:' + pr.dataset.pray); } catch (err) { go('menu:showTfilaMenu'); } return; }
    if (t.closest('#minAll')) return open();
    if (t.closest('#minToAlerts')) return openAlerts();
    if (t.closest('#minAsk')) { if (N) N.askNotify(); return; }
    const ch = t.closest('[data-change]'); if (ch) { picking = picking === ch.dataset.change ? '' : ch.dataset.change; return drawAlerts(); }
    const cho = t.closest('[data-choose]'); if (cho && c) { const [p, i] = cho.dataset.choose.split(':'); A.picks[p] = { city: c.n, i: +i, on: 1 }; picking = ''; saveA(); return drawAlerts(); }
    const sw = t.closest('[data-sw]'); if (sw) { const k = A.picks[sw.dataset.sw]; if (k) { k.on = k.on ? 0 : 1; saveA(); drawAlerts(); } return; }
    const bf = t.closest('[data-before]'); if (bf) { A.before = +bf.dataset.before; saveA(); return drawAlerts(); }
    const dy = t.closest('[data-day]'); if (dy) { const i = +dy.dataset.day, at = A.days.indexOf(i); if (at >= 0) A.days.splice(at, 1); else A.days.push(i); saveA(); return drawAlerts(); }
  }
  ['#minBody', '#minNearBody', '#minShulBody', '#minAlertBody'].forEach(id => {
    $(id).addEventListener('click', onBody);
    $(id).addEventListener('change', e => { if (e.target.id === 'minCitySel' && e.target.value) setCity(e.target.value); });
  });
  function open() { nav('min', { depth: depth() }); draw(); }
  function openNear() { nav('minnear', { depth: depth() }); drawNear(); }
  function openAlerts() { nav('minalert', { depth: depth() }); drawAlerts(); }
  setInterval(() => { if (['min', 'minnear'].includes(curView)) redraw(); }, 30000);

  function openShulAt(cname, i) { setCity(cname); shulAt = i; nav('minshul', { depth: depth(), shul: i }); drawShulPage(); }
  window.SidurMin = { open, openNear, openAlerts, openShulAt, list: () => cities, addAlarms, homeRow, restore(st) { if (st.view === 'minshul') shulAt = st.shul; if (st.view === 'min') draw(); if (st.view === 'minnear') drawNear(); if (st.view === 'minshul') drawShulPage(); if (st.view === 'minalert') drawAlerts(); }, _moved: moved, _upcoming: upcoming };
})();
