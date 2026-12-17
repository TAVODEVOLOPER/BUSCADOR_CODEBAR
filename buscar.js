/* Buscadores prediseñados de Cableado: por cable, por equipo (From/To) y por ruta (bandeja o transit).
   No hay que elegir columnas: cada buscador ya sabe dónde mirar. "Avanzada" conserva el buscador por columnas de siempre. */
const PB = { mode: LS.get('pbMode', 'cable'), q: '', pick: '', noauto: false, lim: 60, fields: LS.get('pbFields', null), pickOpen: false };
const PB_DEF = ['Discipline', 'Level', 'Status Actual', 'CURRENT_STATUS', 'Cable_Type', 'Formation', 'From_Area', 'To_Area'];
/* nivel de segregación: 1A, 1B, 2, 3... se ordena por número y luego por letra */
const pbLvl = v => { const m = /^\s*(\d+)\s*([A-Za-z]?)/.exec(String(v ?? '')); return m ? +m[1] + (m[2] ? (m[2].toUpperCase().charCodeAt(0) - 64) / 100 : 0) : 999; };
const pbDisc = v => String(v ?? '').trim().toUpperCase();
function pbSortOurs(hits, S) {
  const di = pbCi(S, 'Discipline'), li = pbCi(S, 'Level'), dk = i => di >= 0 ? pbDisc(S.rows[i][di]) : '', lk = i => li >= 0 ? pbLvl(S.rows[i][li]) : 999;
  return hits.sort((a, b) => ((dk(b) === 'INS') - (dk(a) === 'INS')) || dk(a).localeCompare(dk(b)) || lk(a) - lk(b) || String(S.rows[a][S.tagi]).localeCompare(String(S.rows[b][S.tagi]), 'es', { numeric: true }));
}
/* por defecto se busca en todo el proyecto (todas las disciplinas); Mi tabla solo tiene instrumentación */
function pbAutoScope() {
  if (pbCcOnly() && !(PB.mode === 'adv' && (pendFilter || PB.keepSrc))) { if (srcMode !== 'cc') setSrc('cc'); if (!pbHasCC() && cloud.on() && !CCD.loading && typeof pullCC === 'function') pullCC(false); return; }
  if (PB.scopeManual || srcMode === 'cc') return;
  if (typeof CCD !== 'undefined' && (CCD.src || (cloud.on() && !CCD.loading))) { setSrc('cc'); if (!CCD.src && typeof pullCC === 'function') pullCC(false); }
}
const PB_NONE = /^(field routing|mini route|no encontrado)$/i;
const pbShort = t => String(t || '').replace(/^\/?#HKF\.BW41=/, '').replace(/^\/?#HKF\./, '').trim();
const pbActive = () => PB.mode !== 'adv';
const pbCcOnly = () => PB.mode !== 'cable';   // Equipo, Ruta y Avanzada: solo la tabla SCHEDULE de todo el proyecto
const pbHasCC = () => typeof CCD !== 'undefined' && !!CCD.src;
function pbSrc() {
  if (pbCcOnly()) return pbHasCC() ? CCD.src : { columns: [], rows: [], tagi: 0, stati: -1, sched: true, cc: true };
  if (srcMode === 'cc' && typeof CCD !== 'undefined' && CCD.src) return CCD.src;
  return { columns: DATA.columns, rows: DATA.rows, tagi: TAGI, stati: STATI };
}
const pbCi = (S, n) => S.columns.findIndex(c => c.name === n);
function pbShow() {
  pbAutoScope();
  $('#advWrap').hidden = PB.mode !== 'adv'; $$('#pbModes .pb-mode').forEach(b => b.classList.toggle('on', b.dataset.m === PB.mode));
  if (PB.mode === 'adv') { const sg = $('#srcSeg'); if (sg) sg.hidden = !(pendFilter || PB.keepSrc); buildChips(); paintSrcSeg(); paintSF(); renderSearch(); } else { setPend(false); pbRender(); }
}
function pbSet(m) {
  PB.mode = m; LS.set('pbMode', m); PB.q = ''; PB.pick = ''; PB.noauto = false; PB.lim = 60;
  const q = $('#pbQ'); if (q) q.value = '';
  pbShow();
}
function pbFields(S) {
  const f = (Array.isArray(PB.fields) ? PB.fields : PB_DEF).filter(n => pbCi(S, n) >= 0);
  return f;
}
function pbRowHtml(i, S, extra) {
  const r = S.rows[i], st = S.stati >= 0 ? r[S.stati] : '', tag = r[S.tagi];
  const cls = S.sched ? (S.cc ? statusClass(st === 'Pulled' ? 'TENDIDO' : st) : 'st-warn') : statusClass(st);
  const cur = S.sched ? (typeof curSched !== 'undefined' && i === curSched) : i === current;
  return `<button class="row ${cls} ${cur ? 'sel' : ''}" data-i="${i}" ${S.sched ? 'data-sched="1"' : ''}><span class="t">${esc(tag)}</span>
    <span class="m"><span class="s">${esc(st ? sentence(st) : 'Sin status')}</span>${extra || ''}</span></button>`;
}
function pbKv(i, S) {
  const r = S.rows[i];
  return pbFields(S).map(n => { const v = String(r[pbCi(S, n)] ?? '').trim(); return v ? `<span><small>${esc(n.replace(/_/g, ' '))}</small> ${esc(v)}</span>` : ''; }).join('');
}
function pbPicker(S) {
  const sel = new Set(pbFields(S));
  return `<details class="cx-pick pb-pick" id="pbPick" ${PB.pickOpen ? 'open' : ''}><summary>Datos del cable a mostrar <small class="muted">${sel.size}</small></summary>
    <div class="cx-pick-act"><button type="button" class="btn small quiet" data-pb-pk="def">Los de siempre</button><button type="button" class="btn small quiet" data-pb-pk="none">Ninguno</button></div>
    <input class="sf-find" id="pbPkFind" type="search" placeholder="Buscar dato" autocomplete="off">
    <fieldset>${S.columns.map(c => `<label class="cx-pk" data-n="${esc(norm(c.name))}"><input type="checkbox" data-pb-fld="${esc(c.name)}" ${sel.has(c.name) ? 'checked' : ''}><span>${esc(c.name.replace(/_/g, ' '))}</span></label>`).join('')}</fieldset></details>`;
}
/* ---- pantalla ---- */
function pbRender() {
  const root = $('#pbBody'); if (!root) return;
  if (!DATA) { root.innerHTML = '<p class="empty">Todavía no hay tabla cargada. Conecta tu Google en Ajustes.</p>'; return; }
  pbAutoScope();
  const S = pbSrc(), m = PB.mode;
  if (pbCcOnly() && !pbHasCC()) { if (CCD.loading) setTimeout(() => { if (pbActive() && $('#tab-search') && pbCcOnly()) pbRender(); }, 1500); root.innerHTML = `<p class="empty">${CCD.loading ? 'Descargando la tabla del proyecto (CC_SCHEDULE). Puede tardar un poco la primera vez.' : cloud.on() ? 'Todavía no se ha descargado la tabla del proyecto. Toca Actualizar para bajarla.' : 'Para buscar por equipo o por ruta hace falta la tabla del proyecto. Conecta tu Google en Ajustes.'}</p>`; return; }
  $('#resCount').textContent = '';
  const hint = { cable: 'Escribe parte del tag del cable', equipo: 'Escribe el tag del equipo, por ejemplo CKA32-BR04', ruta: 'Escribe el código de la bandeja o del transit, por ejemplo UMS00-UG03.WG77' }[m];
  if (!$('#pbQ') || $('#pbQ').dataset.m !== m) {
    root.innerHTML = `<div class="pb-scope" id="pbScope"></div>
      <label class="pb-find"><span class="vh">${esc(hint)}</span><input id="pbQ" data-m="${m}" type="search" inputmode="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="${esc(hint)}" value="${esc(PB.q)}"></label>
      <div id="pbOut"></div>`;
  }
  const sc = $('#pbScope');
  sc.hidden = pbCcOnly();
  sc.innerHTML = `<button class="filter ${srcMode !== 'cc' ? 'on' : ''}" data-pbsrc="table">Mi tabla CABLEADO</button><button class="filter ${srcMode === 'cc' ? 'on' : ''}" data-pbsrc="cc">Todo el proyecto</button>`
    + (srcMode === 'cc' && !(typeof CCD !== 'undefined' && CCD.src) ? `<small class="muted">${cloud.on() ? (typeof CCD !== 'undefined' && CCD.loading ? 'Descargando la tabla de todo el proyecto...' : 'Todavía no se ha descargado.') : 'Conecta tu Google para descargarla.'}</small>` : '');
  const out = $('#pbOut');
  if (m === 'cable') out.innerHTML = pbCable(S); else if (m === 'equipo') out.innerHTML = pbEquipo(S); else out.innerHTML = pbRuta(S);
}
function pbMore(n) { return n > PB.lim ? `<button class="btn more" id="pbMore">Mostrar más (${(n - PB.lim).toLocaleString('es-ES')} restantes)</button>` : ''; }
function pbAddBar(n) { return n ? `<div class="btn-row"><button class="btn" id="pbAddAll">Añadir los ${n.toLocaleString('es-ES')} a la lista</button></div>` : ''; }
/* 1. por tag de cable */
function pbCable(S) {
  const q = norm(PB.q); if (q.length < 2) return '<p class="pb-hint">Escribe al menos 2 caracteres. Sale la lista de cables y al tocar uno ves todos sus datos. Con Enter abres el primero.</p>';
  const hits = []; for (let i = 0; i < S.rows.length; i++) if (norm(S.rows[i][S.tagi]).includes(q)) hits.push(i);
  pbSortOurs(hits, S);
  PB.hits = hits; lastHits = hits;
  $('#resCount').textContent = `${hits.length.toLocaleString('es-ES')} cables`;
  return `${pbAddBar(hits.length)}<div class="rows">${hits.slice(0, PB.lim).map(i => pbRowHtml(i, S)).join('') || '<p class="empty">Ningún cable tiene ese tag. Prueba con otra parte.</p>'}</div>${pbMore(hits.length)}`;
}
/* 2. por equipo: cables que salen o llegan a ese tag */
function pbEquipo(S) {
  const f = pbCi(S, 'From_Tag'), t = pbCi(S, 'To_Tag');
  if (f < 0 || t < 0) return '<p class="empty">Esta tabla no tiene las columnas From_Tag y To_Tag.</p>';
  const q = norm(PB.q); if (q.length < 2 && !PB.pick) return '<p class="pb-hint">Escribe el tag del equipo (parte del tag basta). Verás los cables que salen o llegan a él y eliges qué datos mostrar.</p>';
  const cand = new Map();
  S.rows.forEach(r => { [r[f], r[t]].forEach(v => { const k = String(v || '').trim(); if (k && norm(k).includes(q)) cand.set(k, (cand.get(k) || 0) + 1); }); });
  let pick = PB.pick;
  if (!pick && !PB.noauto) { const ex = [...cand.keys()].find(k => norm(k) === q); if (ex) pick = ex; else if (cand.size === 1) pick = [...cand.keys()][0]; }
  if (!pick) {
    const list = [...cand].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }));
    return `<p class="pb-hint">${list.length.toLocaleString('es-ES')} equipos coinciden. Elige uno.</p><div class="rows">${list.slice(0, PB.lim).map(([k, n]) => `<button class="row st-na" data-pb-eq="${esc(k)}"><span class="t">${esc(pbShort(k))}</span><span class="m"><span>${n} ${n === 1 ? 'cable' : 'cables'}</span></span></button>`).join('') || '<p class="empty">Ningún equipo coincide.</p>'}</div>${pbMore(list.length)}`;
  }
  const hits = []; S.rows.forEach((r, i) => { if (norm(r[f]) === norm(pick) || norm(r[t]) === norm(pick)) hits.push(i); });
  pbSortOurs(hits, S);
  PB.hits = hits; lastHits = hits;
  const nOut = hits.filter(i => norm(S.rows[i][f]) === norm(pick)).length, nIn = hits.length - nOut;
  const back = cand.size > 1 || PB.pick ? `<button class="btn small quiet" data-pb-back="1">Otros equipos${cand.size > 1 ? ' (' + cand.size + ')' : ''}</button>` : '';
  $('#resCount').textContent = `${hits.length.toLocaleString('es-ES')} cables`;
  return `<div class="marker pb-eq"><span class="sleeve"></span><span class="mk-body"><b>${esc(pbShort(pick))}</b><small>${nIn} llegan, ${nOut} salen</small></span>${back}</div>
    ${pbPicker(S)}${pbAddBar(hits.length)}
    <div class="rows">${hits.slice(0, PB.lim).map(i => { const r = S.rows[i], from = norm(r[f]) === norm(pick);
      return pbRowHtml(i, S, `<span class="pb-dir">${from ? 'Sale hacia' : 'Llega desde'} <b>${esc(pbShort(from ? r[t] : r[f]) || '?')}</b></span>`).replace('</button>', `<span class="m pb-kv">${pbKv(i, S)}</span></button>`); }).join('')}</div>${pbMore(hits.length)}`;
}
/* 3. por código de ruta: bandejas y transit por donde pasa el cable */
const pbCodes = v => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
function pbRuta(S) {
  const rc = pbCi(S, 'ROUTE_CODES');
  if (rc < 0) { if (cloud.on() && typeof pullCC === 'function' && !CCD.loading && !PB.rcTried) { PB.rcTried = true; if (CCD.data) CCD.data.hash = ''; pullCC(true); }
    return '<p class="empty">La tabla del proyecto que tiene la app todavía no trae la columna ROUTE_CODES. Se está descargando de nuevo. Si sigue igual, hay que pegar el script de Google nuevo y publicar una versión nueva.</p>'; }
  const q = norm(PB.q), cand = new Map();
  S.rows.forEach(r => pbCodes(r[rc]).forEach(c => { if (!q || norm(c).includes(q)) cand.set(c, (cand.get(c) || 0) + 1); }));
  if (!q && !PB.pick) {
    const top = [...cand].filter(([c]) => !PB_NONE.test(c)).sort((a, b) => b[1] - a[1]).slice(0, 12);
    return `<p class="pb-hint">Escribe el código de la bandeja o del transit. Estas son las que más cables llevan:</p><div class="rows">${top.map(([k, n]) => `<button class="row st-na" data-pb-rt="${esc(k)}"><span class="t">${esc(pbShort(k))}</span><span class="m"><span>${n} cables</span></span></button>`).join('')}</div>`;
  }
  let pick = PB.pick;
  if (!pick && !PB.noauto) { const ex = [...cand.keys()].find(k => norm(k) === q || norm(pbShort(k)) === q); if (ex) pick = ex; else if (cand.size === 1) pick = [...cand.keys()][0]; }
  if (!pick) {
    const list = [...cand].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }));
    return `<p class="pb-hint">${list.length.toLocaleString('es-ES')} códigos coinciden. Elige uno.</p><div class="rows">${list.slice(0, PB.lim).map(([k, n]) => `<button class="row st-na" data-pb-rt="${esc(k)}"><span class="t">${esc(pbShort(k))}</span><span class="m"><span>${n} ${n === 1 ? 'cable' : 'cables'}</span></span></button>`).join('') || '<p class="empty">Ningún código coincide.</p>'}</div>${pbMore(list.length)}`;
  }
  const f = pbCi(S, 'From_Tag'), t = pbCi(S, 'To_Tag'), hits = [];
  S.rows.forEach((r, i) => { if (pbCodes(r[rc]).some(c => norm(c) === norm(pick))) hits.push(i); });
  const di = pbCi(S, 'Discipline'), li = pbCi(S, 'Level');
  const dk = i => di >= 0 ? pbDisc(S.rows[i][di]) : '', lk = i => li >= 0 ? pbLvl(S.rows[i][li]) : 999;
  pbSortOurs(hits, S);
  PB.hits = hits; lastHits = hits;
  const back = cand.size > 1 || PB.pick ? `<button class="btn small quiet" data-pb-back="1">Otros códigos${cand.size > 1 ? ' (' + cand.size + ')' : ''}</button>` : '';
  $('#resCount').textContent = `${hits.length.toLocaleString('es-ES')} cables`;
  return `<div class="marker pb-eq"><span class="sleeve"></span><span class="mk-body"><b>${esc(pbShort(pick))}</b><small>${hits.length} cables pasan por aquí</small></span>${back}</div>
    ${pbPicker(S)}${pbAddBar(hits.length)}
    <div class="rows">${(() => { let g = '', o = ''; hits.slice(0, PB.lim).forEach(i => { const r = S.rows[i], d = dk(i) || 'Sin disciplina', l = lk(i), lt = li >= 0 ? String(r[li] ?? '').trim() : '', gk = d + '|' + l;
      if (gk !== g) { g = gk; const n = hits.filter(x => (dk(x) || 'Sin disciplina') + '|' + lk(x) === gk).length; o += `<h3 class="pb-grp ${d === 'INS' ? 'ours' : ''}">${esc(d)}${lt ? ', nivel ' + esc(lt) : ', sin nivel'}<small>${n} ${n === 1 ? 'cable' : 'cables'}</small></h3>`; }
      const ends = f >= 0 && t >= 0 ? `<span class="pb-dir">${esc(pbShort(r[f]) || '?')} → ${esc(pbShort(r[t]) || '?')}</span>` : '';
      o += pbRowHtml(i, S, ends).replace('</button>', `<span class="m pb-kv">${pbKv(i, S)}</span></button>`); }); return o; })()}</div>${pbMore(hits.length)}`;
}
/* ---- eventos ---- */
document.addEventListener('input', e => {
  if (e.target.id === 'pbQ') { PB.q = e.target.value; PB.pick = ''; PB.noauto = false; PB.lim = 60; const o = $('#pbOut'); const S = DATA ? pbSrc() : null; if (!S) return; o.innerHTML = PB.mode === 'cable' ? pbCable(S) : PB.mode === 'equipo' ? pbEquipo(S) : pbRuta(S); }
  else if (e.target.id === 'pbPkFind') { const t = norm(e.target.value); e.target.parentElement.querySelectorAll('.cx-pk').forEach(l => l.hidden = !!t && !l.dataset.n.includes(t)); }
});
document.addEventListener('keydown', e => { if (e.target.id === 'pbQ' && e.key === 'Enter' && PB.mode === 'cable' && PB.hits && PB.hits.length) { e.preventDefault(); const S = pbSrc(); S.sched ? openSched(PB.hits[0], S) : openCable(PB.hits[0], true); } });
document.addEventListener('change', e => {
  const f = e.target.dataset && e.target.dataset.pbFld; if (f === undefined) return;
  const S = pbSrc(), cur = new Set(pbFields(S)); e.target.checked ? cur.add(f) : cur.delete(f);
  PB.fields = S.columns.map(c => c.name).filter(n => cur.has(n)); LS.set('pbFields', PB.fields); PB.pickOpen = true; pbRefreshList();
});
function pbRefreshList() { const S = pbSrc(), o = $('#pbOut'), pk = $('#pbPkFind'), v = pk ? pk.value : ''; o.innerHTML = PB.mode === 'equipo' ? pbEquipo(S) : PB.mode === 'ruta' ? pbRuta(S) : pbCable(S); const n = $('#pbPkFind'); if (n && v) { n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); } }
document.addEventListener('toggle', e => { if (e.target.id === 'pbPick') PB.pickOpen = e.target.open; }, true);
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !b.closest('#tab-search')) return;
  const S = DATA ? pbSrc() : null;
  if (b.dataset.m && b.closest('#pbModes')) { PB.keepSrc = false; return pbSet(b.dataset.m); }
  if (b.dataset.pbsrc) { PB.scopeManual = true; setPend(false); setSrc(b.dataset.pbsrc); PB.pick = ''; PB.lim = 60; if (srcMode === 'cc' && !CCD.src && cloud.on() && !CCD.loading) pullCC(false); return pbRender(); }
  if (b.dataset.pbEq !== undefined || b.dataset.pbRt !== undefined) { PB.pick = b.dataset.pbEq ?? b.dataset.pbRt; PB.lim = 60; if (b.dataset.pbRt !== undefined && !PB.q) PB.q = pbShort(PB.pick); const q = $('#pbQ'); if (q) q.value = PB.q; return pbRefreshList(); }
  if (b.dataset.pbBack !== undefined) { PB.pick = ''; PB.noauto = true; PB.lim = 60; return pbRefreshList(); }
  if (b.id === 'pbMore') { PB.lim += 100; return pbRefreshList(); }
  if (b.id === 'pbAddAll') { lastHits = PB.hits || []; return $('#btnAddAll').click(); }
  if (b.dataset.pbPk) { const S2 = pbSrc(); PB.fields = b.dataset.pbPk === 'def' ? null : []; LS.set('pbFields', PB.fields); PB.pickOpen = true; return pbRefreshList(); }
  const row = b.closest('#pbOut .row'); if (row && row.dataset.i !== undefined) { S.sched ? openSched(+row.dataset.i, S) : openCable(+row.dataset.i, true); }
});
