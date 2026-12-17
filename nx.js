/* Cable Scan: sistemas nuevos (Conexionado en lista y tarjeta, FDS, HVAC, Procesos) y carga de tablas.
   Se alimenta de las tablas CABLEADO, SCHEDULE, WORKING y MAESTRA que el administrador carga desde Drive o desde un Excel del móvil.
   Lo rellenado en campo se guarda en el Google Sheet (pestañas CX_CAMPO y MAESTRA_CAMPO) y se ve en todos los móviles.
   Todo vive dentro de esta función para no chocar con el resto de la app. */
(function () {
  'use strict';
  const NXS = { tab: '', edit: LS.get('nx_edit', false), syncing: false, last: 0, pinOk: false,
    cx: { lista: '', f: 'all', q: '', lim: 100, sel: '', vis: [] },
    mae: { sis: '', f: 'all', q: '', area: '', room: '', tabla: '', lim: 100, sel: '', vis: [] } };
  const TABS = { nxcx: 'cx', nxfds: 'FDS', nxhvac: 'HVAC', nxpro: 'PROCESOS', nxcarga: 'carga' };
  const T = {}, OV = { cx: new Map(), mae: new Map(), v: '0' }, LISTAS = { rows: [] };
  let META = {};
  const CLAVE = { cableado: 'CABLE_NUMBER', schedule: 'CABLE_NUMBER', working: 'Cable_number', maestra: 'TAG' };
  const TNAME = { cableado: 'Cableado (tu tabla)', schedule: 'Schedule (todo el proyecto)', working: 'Working', maestra: 'Tabla maestra (FDS, HVAC, Procesos)' };

  /* ---------- utilidades ---------- */
  const nrm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const natural = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' });
  const short = t => String(t ?? '').replace(/^\/?#HKF\.BW41\s*=\s*/, '').replace(/^\/?#HKF\./, '').trim();
  const pad2 = n => String(n).padStart(2, '0');
  const isoDate = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const today = () => isoDate(new Date());
  function fmtDate(v) {
    if (v === '' || v == null) return '';
    if (typeof v === 'number' || /^\d{5}$/.test(String(v))) { const n = +v; if (n > 30000 && n < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); } return String(v); }
    const s = String(v).trim(), m = /^(\d{4}-\d{2}-\d{2})/.exec(s); if (m) return m[1];
    const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); if (d) return d[3] + '-' + pad2(d[2]) + '-' + pad2(d[1]);
    return s;
  }
  const showDate = v => { const f = fmtDate(v); return /^\d{4}-\d{2}-\d{2}$/.test(f) ? f.slice(8) + '/' + f.slice(5, 7) + '/' + f.slice(2, 4) : f; };
  function isoWeek(v) {
    const f = fmtDate(v); if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return '';
    const d = new Date(Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10))), day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - y0) / 86400000 + 1) / 7);
  }
  const sha256 = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const online = () => navigator.onLine !== false;
  const ICON = {
    plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M4 12l5 5L20 6"/>', back: '<path d="M15 5l-7 7 7 7"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M16 16l5 5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>', sync: '<path d="M20 11a8 8 0 0 0-14-4.5L4 9m0-5v5h5M4 13a8 8 0 0 0 14 4.5L20 15m0 5v-5h-5"/>',
    upload: '<path d="M12 16V4m0 0l-4 4m4-4l4 4M5 20h14"/>', bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>'
  };
  const ico = (n, c = '') => `<svg class="ico ${c}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[n] || ''}</svg>`;
  const tabEl = () => $('#app').dataset.tab;
  const isNx = () => NXS.tab && tabEl() === NXS.tab;

  /* permisos: salen de lo que el servidor dijo al entrar */
  const perm = () => ({
    nombre: LS.get('userName', '') || LS.get('userCode', '') || 'Sin identificar',
    admin: !!(cloud.admin && cloud.admin()),
    conex: typeof canConex === 'function' ? canConex() : true,
    mae: LS.get('userNotes', true) !== false || LS.get('userAdmin', false) || !LS.get('userCode', '')
  });
  const editing = kind => NXS.edit && (kind === 'cx' ? perm().conex : perm().mae);

  /* conexión con Google (mismas claves que el resto de la app) */
  async function api(action, p = {}, post = false, ms = 60000) {
    if (!cloud.on()) throw new Error('Conecta tu Google en Ajustes');
    const tok = cloudTok(), user = LS.get('userCode', '');
    let r;
    if (!post) r = await fetchT(scriptUrl() + '?' + new URLSearchParams({ action, token: tok, user, ...p }), {}, ms);
    else r = await fetchT(scriptUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token: tok, user, ...(LS.get('adminToken', '') ? { admin: LS.get('adminToken', '') } : {}), ...p }) }, ms);
    const j = await r.json();
    if (!j.ok) { if (j.login) loginNeeded(j.error); throw new Error(j.error || 'error del servidor'); }
    return j;
  }
  const dbGet = k => DB.get('meta', 'nx_' + k).catch(() => null), dbSet = (k, v) => DB.put('meta', v, 'nx_' + k);

  /* ventana de pregunta propia */
  function ask({ title, body = '', input, ok = 'Aceptar', cancel = 'Cancelar', danger = false, options, type = 'text' }) {
    return new Promise(res => {
      const d = $('#nxDlg');
      d.innerHTML = `<form method="dialog" class="nx-dlg-box"><h2>${esc(title)}</h2>${body ? `<p>${body}</p>` : ''}
        ${input !== undefined ? `<input id="nxDlgIn" class="nx-in" type="${type}" value="${esc(input)}" autocomplete="off">` : ''}
        ${options ? `<div class="nx-opts">${options.map((o, i) => `<label class="nx-opt"><input type="radio" name="o" value="${esc(o.value)}" ${i === 0 ? 'checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}</div>` : ''}
        <div class="nx-dlg-act">${cancel ? `<button class="btn quiet" type="button" id="nxDlgNo">${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'danger' : 'primary'}" id="nxDlgOk">${esc(ok)}</button></div></form>`;
      const end = v => { d.close(); res(v); };
      $('#nxDlgNo') && ($('#nxDlgNo').onclick = () => end(null));
      $('form', d).onsubmit = e => { e.preventDefault(); const o = $('input[name=o]:checked', d); end(o ? o.value : input !== undefined ? $('#nxDlgIn').value : true); };
      d.oncancel = () => res(null);
      d.showModal(); const i = $('#nxDlgIn') || $('#nxDlgOk'); i && i.focus();
    });
  }

  /* ---------- tablas ---------- */
  function indexar(nombre, d) {
    const c = {}; d.cols.forEach((n, i) => { c[n] = i; });
    const ix = new Map(), k = c[CLAVE[nombre]];
    if (nombre === 'maestra') { const si = c.SISTEMA_APP; d.rows.forEach((r, i) => ix.set(r[si] + '|' + r[k], i)); }
    else d.rows.forEach((r, i) => { const t = String(r[k] || '').trim(); if (t) ix.set(t, i); });
    T[nombre] = { v: d.v, cols: d.cols, rows: d.rows, ix, c };
  }
  const rowObj = (nombre, i) => { const t = T[nombre], o = {}; if (!t || i == null) return o; t.cols.forEach((c, j) => { o[c] = t.rows[i][j] ?? ''; }); return o; };
  const hasT = n => !!(T[n] && T[n].rows.length);
  function setCampo(c) {
    OV.v = c.v || '0';
    OV.cx = new Map((c.cx || []).map(r => [String(r[0]), { from_marca: r[1], from_status: r[2], from_fecha: fmtDate(r[3]), to_marca: r[4], to_status: r[5], to_fecha: fmtDate(r[6]), observacion: r[7], autor: r[8], fecha_mod: r[9] }]));
    OV.mae = new Map((c.mae || []).map(r => [String(r[0]), { soporte: r[3], equipo: r[4], tierra_soporte: r[5], tierra_equipo: r[6], conexionado: r[7], timbrado: r[8], tag_equipo: r[9], tag_cable: r[10], n_serie: r[11], observaciones: r[12], autor: r[13], fecha_mod: r[14] }]));
  }
  async function saveCampoLocal() {
    const cx = [...OV.cx].map(([k, o]) => [k, o.from_marca, o.from_status, o.from_fecha, o.to_marca, o.to_status, o.to_fecha, o.observacion, o.autor, o.fecha_mod]);
    const mae = [...OV.mae].map(([k, o]) => { const [s, ...t] = k.split('|'); return [k, s, t.join('|'), o.soporte, o.equipo, o.tierra_soporte, o.tierra_equipo, o.conexionado, o.timbrado, o.tag_equipo, o.tag_cable, o.n_serie, o.observaciones, o.autor, o.fecha_mod]; });
    await dbSet('campo', { v: OV.v, cx, mae });
  }
  async function loadLocal() {
    for (const n of Object.keys(CLAVE)) { const d = await dbGet('t_' + n); if (d && d.cols) indexar(n, d); }
    const c = await dbGet('campo'); if (c) setCampo(c);
    META = (await dbGet('meta')) || {};
    LISTAS.rows = (await dbGet('listas')) || [];
  }
  async function pullTabla(nombre, progreso) {
    const m = META[nombre]; if (!m) return false;
    if (T[nombre] && T[nombre].v === m.v) return false;
    let rows = [], cols = m.cols;
    for (let i = 0; i < m.partes; i++) {
      progreso && progreso(nombre, i, m.partes);
      const j = await api('v2tabla', { nombre, parte: i }, false, 120000);
      if (j.vacio) return false;
      if (j.v !== m.v) throw new Error('La tabla ' + nombre + ' cambió mientras se descargaba. Vuelve a sincronizar');
      rows = rows.concat(j.rows); cols = j.cols;
    }
    const d = { v: m.v, cols, rows }; await dbSet('t_' + nombre, d); indexar(nombre, d); return true;
  }
  function setMsg(t) { const e = $('#nxSyncMsg'); if (e) e.textContent = t; }
  async function syncAll(silent) {
    if (NXS.syncing) return; if (!online() || !cloud.on()) { silent || toast('Sin conexión: trabajas con lo guardado en el teléfono'); return; }
    NXS.syncing = true; $('#nxFab') && $('#nxFab').classList.add('busy'); setMsg('Sincronizando...');
    try {
      const j = await api('v2meta'); META = j.meta || {}; await dbSet('meta', META);
      let cambio = false;
      for (const n of Object.keys(CLAVE)) {
        if (!META[n]) continue;
        if (!silent) toast('Descargando ' + TNAME[n] + '...', 60000);
        if (await pullTabla(n, (nm, i, tot) => setMsg(TNAME[nm].split(' ')[0] + ' ' + (i + 1) + '/' + tot))) cambio = true;
      }
      await pullCampo(true); await pullListas(); NXS.last = Date.now();
      setMsg('Sincronizado ' + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
      silent || toast(cambio ? 'Tablas al día' : 'Todo estaba al día');
      if (cambio || !silent) paint();
    } catch (e) { setMsg('Sin sincronizar'); silent || toast('No se pudo sincronizar: ' + e.message, 5000); }
    finally { NXS.syncing = false; $('#nxFab') && $('#nxFab').classList.remove('busy'); }
  }
  async function pullCampo(silent) {
    if (!online() || !cloud.on()) return;
    try { const j = await api('v2campo', { v: OV.v }); if (!j.same) { setCampo(j); await saveCampoLocal(); silent || paint(); } } catch (e) { }
  }
  /* cola de cambios: se guarda en el teléfono y sale en cuanto hay cobertura */
  let flushing = false;
  async function flushOutbox() {
    if (flushing || !online() || !cloud.on()) return; flushing = true;
    try {
      let q = (await dbGet('outbox')) || [];
      while (q.length) {
        try { const j = await api(q[0].action, q[0].p, true); if (j.v) OV.v = j.v; q.shift(); await dbSet('outbox', q); }
        catch (e) { if (/permiso|puede|administrador|acceso|imputad/i.test(e.message)) { toast(e.message, 5000); q.shift(); await dbSet('outbox', q); } else break; }
      }
      paintPend(q.length);
    } finally { flushing = false; }
  }
  async function enqueue(action, p) { const q = (await dbGet('outbox')) || []; q.push({ action, p }); await dbSet('outbox', q); paintPend(q.length); flushOutbox(); }
  function paintPend(n) { const e = $('#nxPend'); if (e) { e.hidden = !n; e.textContent = n + ' por enviar'; } }

  /* ---------- conexionado: cálculo de cada punta ---------- */
  const CX_ST = ['FALTA', 'POR IMPUTAR', 'IMPUTADO', 'COIL', 'NO ENCONTRADO'];
  const cxDone = st => /^(POR IMPUTAR|IMPUTADO)$/i.test(String(st || '').trim());
  function cableRef(tag) {
    const si = T.schedule && T.schedule.ix.get(tag), oi = T.cableado && T.cableado.ix.get(tag), wi = T.working && T.working.ix.get(tag);
    return { tag, si, oi, wi, sch: si != null ? rowObj('schedule', si) : null, own: oi != null ? rowObj('cableado', oi) : null, wrk: wi != null ? rowObj('working', wi) : null, cx: OV.cx.get(tag) || {} };
  }
  function cxEnds(tag) {
    const r = cableRef(tag), g = k => (r.sch && r.sch[k] !== '' && r.sch[k] != null ? r.sch[k] : r.own ? r.own[k] : ''), w = r.wrk || {}, c = r.cx || {};
    const end = (L, l) => {
      const marca = c[l + '_marca'] ?? '', fecha = c[l + '_fecha'] ?? '', st = c[l + '_status'] || 'FALTA';
      return {
        lado: L, tag: g(L + '_Tag'), area: g(L + '_Area'), subc: g('Subc_Conn_' + L), instalado: fmtDate(g(L + '_Tag_Installed')),
        marcaTendido: l === 'from' ? w.Pulledfrom ?? '' : w.Pulledto ?? '', marca, real: l === 'from' ? w['Real from'] ?? '' : w['Real to'] ?? '', status: st, fecha, semana: isoWeek(fecha),
        terminado: fmtDate(l === 'from' ? w.Terminatedfromdate : w.Terminatedtodate) || fmtDate(g(l === 'from' ? 'Terminatedfrom_date' : 'Terminatedto_date')), done: cxDone(st)
      };
    };
    const f = end('From', 'from'), t = end('To', 'to');
    return { ref: r, from: f, to: t, pct: (f.done ? 50 : 0) + (t.done ? 50 : 0), obs: c.observacion || '', autor: c.autor || '', mod: c.fecha_mod || '' };
  }
  async function saveCx(tag, campos) {
    const cur = OV.cx.get(tag) || { from_marca: '', from_status: '', from_fecha: '', to_marca: '', to_status: '', to_fecha: '', observacion: '' }, nuevo = { ...cur, ...campos };
    for (const l of ['from', 'to']) {   // marca y fecha puestas: la punta pasa sola a POR IMPUTAR; si se quitan, vuelve a FALTA
      const sk = l + '_status', st = String(nuevo[sk] || '').toUpperCase();
      if (campos[l + '_marca'] !== undefined || campos[l + '_fecha'] !== undefined) {
        if (nuevo[l + '_marca'] && nuevo[l + '_fecha'] && (!st || st === 'FALTA')) { nuevo[sk] = 'POR IMPUTAR'; campos[sk] = 'POR IMPUTAR'; }
        else if ((!nuevo[l + '_marca'] || !nuevo[l + '_fecha']) && st === 'POR IMPUTAR') { nuevo[sk] = 'FALTA'; campos[sk] = 'FALTA'; }
      }
    }
    nuevo.autor = perm().nombre; nuevo.fecha_mod = today(); OV.cx.set(tag, nuevo); await saveCampoLocal();
    await enqueue('v2setCx', { cable: tag, campos });
  }
  const MAE_ETAPAS = [['soporte', 'Soporte'], ['equipo', 'Equipo'], ['tierra_soporte', 'Tierra soporte'], ['tierra_equipo', 'Tierra equipo'], ['conexionado', 'Conexionado'], ['timbrado', 'Timbrado']];
  const MAE_TXT = [['tag_equipo', 'Tag equipo'], ['tag_cable', 'Tag de cable'], ['n_serie', 'Nº de serie']];
  const maeKey = (sis, tag) => sis + '|' + tag;
  const isSi = v => /^(SI|OK|X|1)$/i.test(String(v || '').trim());
  const maeProg = o => o ? MAE_ETAPAS.filter(([k]) => isSi(o[k])).length : 0;
  async function saveMae(sis, tag, campos) {
    const k = maeKey(sis, tag), cur = OV.mae.get(k) || {}, nuevo = { ...cur, ...campos, autor: perm().nombre, fecha_mod: today() };
    OV.mae.set(k, nuevo); await saveCampoLocal(); await enqueue('v2setMae', { sistema: sis, tag, campos });
  }

  /* ---------- listas de trabajo (en el servidor) ---------- */
  async function pullListas() { try { const j = await api('v2listas'); LISTAS.rows = j.listas || []; await dbSet('listas', LISTAS.rows); } catch (e) { } }
  const listaNombres = () => [...new Set(LISTAS.rows.map(r => r[0]))].sort(natural);
  const listaCables = n => LISTAS.rows.filter(r => r[0] === n).sort((a, b) => a[2] - b[2]).map(r => String(r[1]));
  async function addToLista(cables) {
    if (!cables.length) return toast('No hay cables para añadir');
    const opt = [{ value: '__nueva', label: 'Lista nueva' }, ...listaNombres().map(n => ({ value: n, label: n + ' (' + listaCables(n).length + ')' }))];
    let n = await ask({ title: 'Añadir ' + cables.length + (cables.length === 1 ? ' cable' : ' cables') + ' a una lista', options: opt, ok: 'Continuar' });
    if (!n) return;
    if (n === '__nueva') { n = await ask({ title: 'Nombre de la lista', input: 'Conexionado ' + today().slice(5).replace('-', '/'), ok: 'Crear' }); if (!n || !n.trim()) return; }
    try { const j = await api('v2listaGuardar', { nombre: n.trim(), cables }, true); await pullListas(); toast(`Lista "${n.trim()}": ${j['añadidos']} cables añadidos`); paint(); }
    catch (e) { toast('No se pudo guardar la lista: ' + e.message, 5000); }
  }

  /* ---------- ficha a la derecha (en el móvil, pantalla completa) ---------- */
  function openCard(html) {
    $('#view').classList.add('open'); $('#vAddList').hidden = true;
    if (typeof cam !== 'undefined') cam.paused = !isWide();
    if (!isWide() && !(history.state && history.state.detail)) history.pushState({ detail: 1 }, '');
    $('#vBody').innerHTML = html; $('.detail-body').scrollTop = 0;
  }
  function cardEmpty(t, p) { $('#vBody').innerHTML = `<div class="d-empty"><h2>${esc(t)}</h2><p>${esc(p)}</p></div>`; $('#vAddList').hidden = true; }
  window.nxClose = function () { NXS.cx.sel = ''; NXS.mae.sel = ''; if (isNx()) paint(); };
  const dots = n => `<span class="nx-dots" aria-hidden="true">${MAE_ETAPAS.map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
  const kv = (k, v) => v !== '' && v != null && String(v) !== '-' ? `<div class="nx-kv"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>` : '';

  /* ---------- CONEXIONADO ---------- */
  function cxUniverso() {
    if (NXS.cx.lista) return listaCables(NXS.cx.lista);
    if (!hasT('cableado')) return [];
    const si = T.cableado.c['Status Actual'], ti = T.cableado.c.CABLE_NUMBER, o = [];
    T.cableado.rows.forEach(r => { if (/TENDIDO/i.test(r[si])) o.push(String(r[ti])); });
    return o;
  }
  const noData = (que) => `<div class="empty-big"><h3>Todavía no hay ${que}</h3><p>${cloud.on() ? 'El administrador debe cargar las tablas (menú, Cargar tablas). Después pulsa el botón amarillo y Sincronizar.' : 'Conecta tu Google en Ajustes.'}</p></div>`;
  function renderCx() {
    const host = $('#nxCx'), C = NXS.cx; if (!host) return;
    if (!hasT('cableado')) { host.innerHTML = noData('la tabla de cableado'); $('#nxCxInfo').textContent = ''; return; }
    if (!listaNombres().length && LISTAS.rows.length === 0) pullListas().then(() => { if (listaNombres().length && isNx()) paint(); });
    const uni = cxUniverso(), ends = new Map(uni.map(t => [t, cxEnds(t)])), cnt = { all: uni.length, 0: 0, 50: 0, 100: 0 };
    ends.forEach(e => { cnt[e.pct]++; });
    const q = nrm(C.q), vis = uni.filter(t => (C.f === 'all' || ends.get(t).pct === +C.f) && (!q || nrm(t).includes(q)));
    C.vis = vis; $('#nxCxInfo').textContent = `${uni.length.toLocaleString('es-ES')} cables`;
    const ns = listaNombres();
    host.innerHTML = `<label class="field"><span>Qué cables mostrar</span><select id="nxLista" class="nx-in"><option value="">Todos los cables tendidos</option>${ns.map(n => `<option value="${esc(n)}" ${n === C.lista ? 'selected' : ''}>${esc(n)} (${listaCables(n).length})</option>`).join('')}</select></label>
      <div class="filters" role="group" aria-label="Filtrar por avance">${[['all', 'Todos'], ['0', '0 %'], ['50', '50 %'], ['100', '100 %']].map(([k, n]) => `<button class="filter ${String(C.f) === k ? 'on' : ''}" data-f="${k}">${n} ${cnt[k]}</button>`).join('')}</div>
      <label class="field"><span>Buscar en la lista</span><input id="nxCxQ" type="search" placeholder="Parte del tag" value="${esc(C.q)}" autocomplete="off"></label>
      <p class="help">${vis.length.toLocaleString('es-ES')} cables${C.lista ? ' en la lista ' + esc(C.lista) : ''}. ${editing('cx') ? 'Modo edición activado.' : 'Para rellenar, activa Editar arriba.'}</p>
      ${uni.length ? '' : `<div class="empty"><h3>${C.lista ? 'La lista está vacía' : 'No hay cables tendidos'}</h3><p>${C.lista ? 'Añade cables desde cualquier buscador o desde la ficha de un cable.' : 'Ningún cable de tu tabla tiene status TENDIDO.'}</p></div>`}
      <div class="rows">${vis.slice(0, C.lim).map(t => { const e = ends.get(t), cls = e.pct === 100 ? 'st-ok' : e.pct === 50 ? 'st-warn' : 'st-na'; return `<button class="row ${cls} ${t === C.sel ? 'sel' : ''}" data-tag="${esc(t)}"><span class="t">${esc(short(t))}</span>
        <span class="m"><span class="s">${e.pct} %</span><span>From ${e.from.done ? 'conectada' : 'falta'}</span><span>To ${e.to.done ? 'conectada' : 'falta'}</span></span></button>`; }).join('')}</div>
      ${vis.length > C.lim ? `<button class="btn more" id="nxCxMore">Mostrar más (${vis.length - C.lim})</button>` : ''}`;
  }
  function cxEndHtml(e, l, ed, adm) {
    const k = l.toLowerCase(), imp = /^IMPUTADO$/i.test(e.status), lock = imp && !adm, dis = ed && !lock ? '' : 'disabled';
    return `<div class="nx-end ${e.done ? 'done' : ''}"><h3>${l}${e.done ? ' · conectada' : ''}</h3><b class="nx-mono">${esc(short(e.tag))}</b>
      <dl class="nx-kvs">${kv('Área', e.area)}${kv('Subcontrata', e.subc)}${kv('Tag instalado', showDate(e.instalado))}${kv('Marca de tendido', e.marcaTendido)}${kv('Real', e.real)}${kv('Terminado', showDate(e.terminado))}</dl>
      <label class="field"><span>Marca de campo</span><input class="nx-in" data-cxf="${k}_marca" value="${esc(e.marca)}" ${dis} autocomplete="off" inputmode="numeric"></label>
      <label class="field"><span>Fecha</span><input class="nx-in" type="date" data-cxf="${k}_fecha" value="${esc(e.fecha)}" ${dis}></label>
      <label class="field"><span>Status</span><select class="nx-in" data-cxf="${k}_status" ${dis}>${CX_ST.map(s => `<option ${s === e.status ? 'selected' : ''} ${s === 'IMPUTADO' && !adm && !imp ? 'disabled' : ''}>${s}</option>`).join('')}</select></label>
      <p class="nx-wk"><span>Semana</span><b>${e.semana || '-'}</b></p>
      ${ed && !lock && !e.done ? `<button class="btn primary big" data-ahora="${k}">Conectada hoy</button>` : ''}${lock ? '<p class="help">Imputada: solo la cambia el administrador.</p>' : ''}</div>`;
  }
  function cxCardHtml(tag) {
    const e = cxEnds(tag), ed = editing('cx'), adm = perm().admin, vis = NXS.cx.vis || [], ix = vis.indexOf(tag);
    if (!e.ref.sch && !e.ref.own) return `<div class="d-empty"><h2>Cable sin datos</h2><p>${esc(tag)} no está en las tablas cargadas.</p></div>`;
    const info = [e.ref.own ? e.ref.own['Status Actual'] : e.ref.sch ? e.ref.sch.CURRENT_STATUS : '', e.ref.sch ? e.ref.sch.Cable_Type : (e.ref.own || {}).Cable_Type, e.ref.sch ? e.ref.sch.Formation : (e.ref.own || {}).Formation].filter(Boolean).join(' · ');
    return `<article class="nx-card"><p class="marker"><span class="sleeve"></span><span class="mk-body"><b>${esc(short(tag))}</b></span></p>
      <div class="nx-top"><small>${esc(info)}</small><div class="nx-pct"><span class="nx-pbar"><i style="width:${e.pct}%"></i></span><b class="${e.pct === 100 ? 'ok' : e.pct ? 'mid' : 'bad'}">${e.pct} %</b></div></div>
      <div class="nx-ends">${cxEndHtml(e.from, 'From', ed, adm)}${cxEndHtml(e.to, 'To', ed, adm)}</div>
      <label class="field"><span>Observación</span><textarea class="nx-in" rows="2" data-cxf="observacion" ${ed ? '' : 'disabled'}>${esc(e.obs)}</textarea></label>
      <p class="help">${e.mod ? 'Última actualización ' + esc(showDate(e.mod)) + (e.autor ? ' · ' + esc(e.autor) : '') : 'Sin datos de campo todavía'}${ed ? '' : ' · para rellenar activa Editar arriba'}</p>
      <div class="nx-nav"><button class="btn" data-go="${esc(vis[ix - 1] || '')}" ${ix > 0 ? '' : 'disabled'}>Anterior</button><button class="btn quiet" data-ficha="${esc(tag)}">Ficha del cable</button><button class="btn" data-go="${esc(vis[ix + 1] || '')}" ${ix >= 0 && ix < vis.length - 1 ? '' : 'disabled'}>Siguiente</button></div></article>`;
  }
  function cxOpen(tag) { NXS.cx.sel = tag; openCard(cxCardHtml(tag)); renderCx(); }
  async function cxChange(el) {
    const tag = NXS.cx.sel; if (!tag) return;
    const k = el.dataset.cxf; let v = el.value.trim();
    if (/_status$/.test(k) && v === 'IMPUTADO' && !perm().admin) { toast('Solo el administrador puede imputar', 3000); return paint(); }
    await saveCx(tag, { [k]: v }); toast('Guardado', 900); paint();
  }
  async function cxAhora(tag, l) {
    const e = cxEnds(tag), end = l === 'from' ? e.from : e.to;
    if (!end.marca) { toast('Escribe primero la marca de campo', 3000); const i = $(`[data-cxf="${l}_marca"]`); i && i.focus(); return; }
    await saveCx(tag, { [l + '_fecha']: today() }); toast('Punta ' + l.toUpperCase() + ' conectada', 1500); paint();
  }

  /* ---------- FDS, HVAC y PROCESOS ---------- */
  function renderMae(sis) {
    const host = $('#nxMae-' + sis), M = NXS.mae; if (!host) return;
    if (M.sis !== sis) Object.assign(M, { sis, f: 'all', q: '', area: '', room: '', tabla: '', lim: 100, sel: '', vis: [] });
    if (!hasT('maestra')) { host.innerHTML = noData('la tabla maestra'); return; }
    const t = T.maestra, c = t.c, mine = []; t.rows.forEach((r, i) => { if (r[c.SISTEMA_APP] === sis) mine.push(i); });
    const uniq = col => [...new Set(mine.map(i => String(t.rows[i][c[col]] ?? '')).filter(String))].sort(natural);
    const prog = i => maeProg(OV.mae.get(maeKey(sis, t.rows[i][c.TAG])));
    const cnt = { all: mine.length, 0: 0, mid: 0, 6: 0 }; mine.forEach(i => { const x = prog(i); x === 0 ? cnt[0]++ : x === 6 ? cnt[6]++ : cnt.mid++; });
    const q = nrm(M.q);
    const vis = mine.filter(i => {
      const r = t.rows[i], x = prog(i);
      if (M.f === '0' && x !== 0) return false; if (M.f === 'mid' && (x === 0 || x === 6)) return false; if (M.f === '6' && x !== 6) return false;
      if (M.area && r[c.AREA] !== M.area) return false; if (M.room && r[c.ROOM] !== M.room) return false; if (M.tabla && r[c.TABLA] !== M.tabla) return false;
      return !q || nrm(r[c.TAG] + ' ' + r[c.DESCRIPTION]).includes(q);
    });
    M.vis = vis.map(i => String(t.rows[i][c.TAG])); $('#nxInfo-' + sis).textContent = `${mine.length.toLocaleString('es-ES')} equipos`;
    const sel = (id, col, lab, cur) => `<label class="field"><span>${lab}</span><select id="${id}" class="nx-in"><option value="">Todas</option>${uniq(col).map(v => `<option ${cur === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
    host.innerHTML = `<div class="filters" role="group" aria-label="Filtrar por avance">${[['all', 'Todos'], ['0', 'Sin iniciar'], ['mid', 'En curso'], ['6', 'Completos']].map(([k, n]) => `<button class="filter ${M.f === k ? 'on' : ''}" data-f="${k}">${n} ${cnt[k]}</button>`).join('')}</div>
      <label class="field"><span>Buscar equipo</span><input id="nxMQ" type="search" placeholder="Tag o descripción" value="${esc(M.q)}" autocomplete="off"></label>
      <div class="nx-sel3">${sel('nxMArea', 'AREA', 'Área', M.area)}${sel('nxMRoom', 'ROOM', 'Room', M.room)}${sel('nxMTabla', 'TABLA', 'Tabla', M.tabla)}</div>
      <p class="help">${vis.length.toLocaleString('es-ES')} equipos. ${editing('mae') ? 'Modo edición activado.' : 'Para rellenar, activa Editar arriba.'}</p>
      <div class="rows">${vis.slice(0, M.lim).map(i => { const r = t.rows[i], x = prog(i), cls = x === 6 ? 'st-ok' : x ? 'st-warn' : 'st-na'; return `<button class="row ${cls} ${String(r[c.TAG]) === M.sel ? 'sel' : ''}" data-tag="${esc(r[c.TAG])}"><span class="t">${esc(short(r[c.TAG]))}</span>
        <span class="m"><span class="s">${x}/6</span><span>${esc(r[c.DESCRIPTION])}</span>${r[c.AREA] ? `<span>Área ${esc(r[c.AREA])}</span>` : ''}</span></button>`; }).join('')}</div>
      ${vis.length > M.lim ? `<button class="btn more" id="nxMMore">Mostrar más (${vis.length - M.lim})</button>` : ''}`;
  }
  function maeCardHtml(tag) {
    const sis = NXS.mae.sis, t = T.maestra, i = t.ix.get(maeKey(sis, tag)); if (i === undefined) return '<div class="d-empty"><h2>Equipo no encontrado</h2></div>';
    const r = rowObj('maestra', i), o = OV.mae.get(maeKey(sis, tag)) || {}, ed = editing('mae'), n = maeProg(o), vis = NXS.mae.vis || [], ix = vis.indexOf(tag);
    const base = [['ITEM', 'Ítem'], ['STD SUPPORT', 'Std support'], ['FIXING', 'Fixing'], ['HOOK UP', 'Hook up'], ['ELEV.', 'Elevación'], ['ROOM', 'Room'], ['AREA', 'Área'], ['LEVEL', 'Level'], ['TABLA', 'Tabla']];
    return `<article class="nx-card"><p class="marker"><span class="sleeve"></span><span class="mk-body"><b>${esc(short(r.TAG))}</b></span></p>
      <div class="nx-top"><small>${esc(r.DESCRIPTION)}</small><div class="nx-pct">${dots(n)}<b class="${n === 6 ? 'ok' : n ? 'mid' : 'bad'}">${n}/6</b></div></div>
      <dl class="nx-kvs">${base.map(([k, l]) => kv(l, r[k])).join('')}</dl>
      <p class="chart-t">Avance en campo</p>
      <div class="nx-checks">${MAE_ETAPAS.map(([k, l]) => { const on = isSi(o[k]); return `<label class="nx-check ${on ? 'on' : ''}"><input type="checkbox" data-maef="${k}" ${on ? 'checked' : ''} ${ed ? '' : 'disabled'}><span class="nx-box">${ico('check')}</span><span>${l}</span></label>`; }).join('')}</div>
      ${ed ? `<div class="btn-row"><button class="btn quiet" data-all="1">Marcar todo</button><button class="btn quiet" data-all="0">Quitar todo</button></div>` : ''}
      ${MAE_TXT.map(([k, l]) => `<label class="field"><span>${l}</span><input class="nx-in" data-maef="${k}" value="${esc(o[k] || '')}" ${ed ? '' : 'disabled'} autocomplete="off"></label>`).join('')}
      <label class="field"><span>Observaciones</span><textarea class="nx-in" rows="2" data-maef="observaciones" ${ed ? '' : 'disabled'}>${esc(o.observaciones || '')}</textarea></label>
      <p class="help">${o.fecha_mod ? 'Última actualización ' + esc(showDate(o.fecha_mod)) + (o.autor ? ' · ' + esc(o.autor) : '') : 'Sin datos de campo todavía'}${ed ? '' : ' · para rellenar activa Editar arriba'}</p>
      <div class="nx-nav"><button class="btn" data-go="${esc(vis[ix - 1] || '')}" ${ix > 0 ? '' : 'disabled'}>Anterior</button><span></span><button class="btn" data-go="${esc(vis[ix + 1] || '')}" ${ix >= 0 && ix < vis.length - 1 ? '' : 'disabled'}>Siguiente</button></div></article>`;
  }
  function maeOpen(tag) { NXS.mae.sel = tag; openCard(maeCardHtml(tag)); renderMae(NXS.mae.sis); }
  async function maeSave(el) {
    const k = el.dataset.maef, v = el.type === 'checkbox' ? (el.checked ? 'SI' : '') : el.value.trim();
    await saveMae(NXS.mae.sis, NXS.mae.sel, { [k]: v }); toast('Guardado', 900); paint();
  }
  async function maeAll(on) { const c = {}; MAE_ETAPAS.forEach(([k]) => { c[k] = on ? 'SI' : ''; }); await saveMae(NXS.mae.sis, NXS.mae.sel, c); toast(on ? 'Todas las etapas marcadas' : 'Etapas quitadas', 1200); paint(); }

  /* ---------- CARGAR TABLAS (administrador) ---------- */
const CARGA = {
  cableado: { hoja: /^cableado$/i, cols: ['CABLE_NUMBER', 'Status Actual', 'Fecha de Status', 'SEMANA', 'REAL_TENDIDO', 'Tipo de Incidencia', 'Descripcion adicional', 'MiniRuta_From', 'MiniRuta_to', 'RUTA_PROPUESTA', 'Discipline', 'Level', 'Installer', 'System', 'Cable_Type', 'Formation', 'Real Length', 'From_Tag', 'From_Description', 'From_Area', 'To_Tag', 'To_Description', 'To_Area', 'ROUTE_CODES', 'Subc_Conn_From', 'Subc_Conn_To', 'From_Tag_Installed', 'To_Tag_Installed', 'CURRENT_STATUS', 'Released_CT'], ayuda: 'El Excel "CABLEADO CONEXIONADO Y TIMBRADO" (pestaña CABLEADO)' },
  schedule: { hoja: null, cabecera: 'OBRA', cols: ['CABLE_NUMBER', 'Installer', 'Discipline', 'Level', 'System', 'Cable_Type', 'Formation', 'Real Length', 'CURRENT_STATUS', 'From_Tag', 'From_Description', 'From_Area', 'From_Room_Number', 'To_Tag', 'To_Description', 'To_Area', 'To_Room_Number', 'ROUTE_CODES', 'Cable_Routing_Produc', 'Subc_Conn_From', 'Subc_Conn_To', 'From_Tag_Installed', 'To_Tag_Installed', 'Pulledby_date', 'Terminatedfrom_date', 'Terminatedto_date', 'Released_CT', 'Priority'], ayuda: 'El CC_SCHEDULE del proyecto (todas las disciplinas)' },
  working: { hoja: /cable list|^wrk$/i, cols: ['Cable_number', 'Status', 'Pulledfrom', 'Pulledto', 'Pulleddate', 'Real length', 'Real from', 'Real to', 'Terminatedfromdate', 'Terminatedtodate', 'Measurementbydate', 'Approvedbydate'], ayuda: 'El Cable List Extended Working' },
  maestra: { hoja: /^(FDS|HVAC|PROCESOS)$/i, multi: true, cols: ['ITEM', 'TAG', 'DESCRIPTION', 'ELEV.', 'STD SUPPORT', 'FIXING', 'HOOK UP', 'ROOM', 'AREA', 'LEVEL', 'TABLA', 'SISTEMA_APP'], ayuda: 'La TABLA MAESTRA (pestañas FDS, HVAC y PROCESOS)' }
};
  const nk = s => String(s ?? '').toLowerCase().replace(/[\s_\-.]+/g, '');
  const celda = v => { if (v instanceof Date) return isoDate(new Date(v.getTime() + 43200000)); return v === undefined || v === null ? '' : v; };
  function leerHojaXlsx(ws, cfg, cols) {
    const m = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
    let h = 0; if (cfg.cabecera) { h = m.findIndex(r => String(r[0]).trim() === cfg.cabecera); if (h < 0) h = 0; }
    const head = (m[h] || []).map(nk), idx = cols.map(c => head.indexOf(nk(c))), out = [];
    for (let r = h + 1; r < m.length; r++) { const row = m[r], clave = idx[0] >= 0 ? row[idx[0]] : row[0]; if (!String(clave).trim()) continue; out.push(idx.map(j => j < 0 ? '' : celda(row[j]))); }
    return out;
  }
  async function cargarExcel(nombre, file, estado) {
    const cfg = CARGA[nombre]; estado('Leyendo el Excel...');
    if (!window.XLSX) await loadScript('vendor/xlsx.full.min.js');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, dense: true });
    let rows = [], cols = cfg.cols.slice();
    if (cfg.multi) { wb.SheetNames.filter(n => cfg.hoja.test(n)).forEach(n => { const part = leerHojaXlsx(wb.Sheets[n], cfg, cfg.cols.slice(0, -1)), sis = n.toUpperCase(); part.forEach(r => { r.push(sis); rows.push(r); }); }); }
    else { const n = cfg.hoja ? wb.SheetNames.find(x => cfg.hoja.test(x)) : wb.SheetNames[0]; if (!n) throw new Error('No encuentro la pestaña correcta en este Excel'); rows = leerHojaXlsx(wb.Sheets[n], cfg, cols); }
    if (!rows.length) throw new Error('La tabla salió vacía: ¿es el Excel correcto?');
    const ok = await ask({ title: 'Cargar ' + TNAME[nombre], body: `Se encontraron <b>${rows.length.toLocaleString('es-ES')}</b> filas. Sustituyen a la tabla actual para todo el equipo. Lo rellenado en campo no se toca.`, ok: 'Cargar' }); if (!ok) return false;
    const v = String(Date.now()), per = 2500, partes = Math.ceil(rows.length / per);
    for (let i = 0; i < partes; i++) { estado(`Subiendo ${i + 1} de ${partes}...`); await api('v2subirParte', { nombre, v, parte: i, rows: rows.slice(i * per, (i + 1) * per) }, true, 180000); }
    const j = await api('v2subirFin', { nombre, v, partes, n: rows.length, cols, archivo: file.name }, true); META = j.meta; await dbSet('meta', META); return true;
  }
  async function renderCarga() {
    const host = $('#nxCarga'); if (!host) return;
    if (!perm().admin) { host.innerHTML = '<div class="empty-big"><h3>Solo para administradores</h3><p>Pide al administrador que cargue las tablas.</p></div>'; return; }
    if (!NXS.pinOk) {
      const ph = (self.CABLE_CONFIG || {}).pinHash;
      if (ph) { const pin = await ask({ title: 'PIN de administrador', input: '', ok: 'Entrar', type: 'password' }); if (!pin || (await sha256(pin)) !== ph) { toast('PIN incorrecto', 3000); setTab('nxcx'); return; } }
      NXS.pinOk = true;
    }
    try { const j = await api('v2meta'); META = j.meta || {}; dbSet('meta', META); } catch (e) { }
    host.innerHTML = `<p class="help">Estas tablas alimentan Cableado, Conexionado, FDS, HVAC, Procesos y los buscadores. Puedes cargarlas desde la carpeta <b>CableScan_Tablas</b> de tu Drive o con el Excel desde este teléfono.</p>
      <div class="btn-row"><button class="btn primary big" id="nxAdSync">Sincronizar todo desde Drive</button></div><p class="help" id="nxAdMsg"></p>
      ${Object.keys(CARGA).map(n => { const m = META[n]; return `<div class="nx-load"><h3>${esc(TNAME[n])}</h3><small>${esc(CARGA[n].ayuda)}</small>
        <p class="help">${m ? `${(m.n || 0).toLocaleString('es-ES')} filas · ${esc(String(m.fecha || '').slice(0, 16))}<br>${esc(m.origen || '')}` : 'Todavía sin cargar'}</p>
        <div class="btn-row"><button class="btn" data-sync="${n}">Desde Drive</button><label class="btn nx-file">Excel del móvil<input type="file" accept=".xlsx,.xlsm" data-xl="${n}" hidden></label></div></div>`; }).join('')}`;
  }
  async function cargaClick(b) {
    const msg = t => { const e = $('#nxAdMsg'); if (e) e.textContent = t; };
    msg('Sincronizando desde Drive... puede tardar un minuto'); b.disabled = true;
    try {
      const j = await api('v2sync', b.dataset.sync ? { solo: b.dataset.sync } : {}, true, 300000); META = j.meta; await dbSet('meta', META);
      msg(Object.entries(j.cargadas).map(([k, v]) => k + ': ' + v.toLocaleString('es-ES') + ' filas').join(' · ') + (j.errores.length ? '\n' + j.errores.join('\n') : ''));
      await syncAll(true); renderCarga();
    } catch (er) { msg(er.message); toast(er.message, 6000); }
    b.disabled = false;
  }

  /* ---------- pintar, menú, botón flotante, modo edición ---------- */
  function paint() {
    if (!isNx()) return;
    const k = TABS[NXS.tab];
    if (k === 'cx') { renderCx(); if (NXS.cx.sel && $('#view').classList.contains('open')) $('#vBody').innerHTML = cxCardHtml(NXS.cx.sel); else if (isWide()) cardEmpty('Ningún cable abierto', 'Toca un cable de la lista para ver sus dos puntas y rellenar marcas, fechas y observaciones.'); }
    else if (k === 'carga') { /* se pinta al entrar */ }
    else { renderMae(k); if (NXS.mae.sel && $('#view').classList.contains('open')) $('#vBody').innerHTML = maeCardHtml(NXS.mae.sel); else if (isWide()) cardEmpty('Ningún equipo abierto', 'Toca un equipo de la lista para ver sus datos y marcar lo que se hizo.'); }
    paintMode();
  }
  function paintMode() {
    const show = !!NXS.tab && isNx() && TABS[NXS.tab] !== 'carga', can = NXS.tab === 'nxcx' ? perm().conex : perm().mae;
    $$('.nx-mode').forEach(b => {
      b.hidden = !show; b.setAttribute('aria-pressed', !!NXS.edit); b.dataset.on = NXS.edit && can ? '1' : '0';
      b.querySelector('span').textContent = NXS.edit ? 'Editar' : 'Ver';
      b.title = can ? 'Cambiar entre ver y editar' : 'Tu código no puede editar este sistema';
    });
    const f = $('#nxFabWrap'); if (f) f.hidden = !(NXS.tab && isNx()) || TABS[NXS.tab] === 'carga';
  }
  function fabItems() {
    const k = TABS[NXS.tab], o = [];
    if (k === 'cx' && NXS.cx.sel) o.push({ t: 'Añadir este cable a una lista', fn: () => addToLista([NXS.cx.sel]) });
    if (k === 'cx' && !NXS.cx.sel && NXS.cx.vis.length) o.push({ t: `Guardar estos ${NXS.cx.vis.length} cables en una lista`, fn: () => addToLista(NXS.cx.vis.slice(0, 1000)) });
    if (k === 'cx' && NXS.cx.lista && !NXS.cx.sel) o.push({ t: 'Borrar la lista "' + NXS.cx.lista + '"', fn: delLista });
    if (k !== 'carga' && NXS.mae.sel && k !== 'cx' && editing('mae')) o.push({ t: 'Marcar todas las etapas', fn: () => maeAll(true) });
    o.push({ t: 'Buscar cable, equipo o ruta', fn: () => setTab('search') });
    o.push({ t: 'Sincronizar ahora', fn: () => syncAll(false) });
    return o;
  }
  async function delLista() {
    const n = NXS.cx.lista; if (!n) return;
    if (!(await ask({ title: 'Borrar la lista', body: `Se borra la lista <b>${esc(n)}</b>. Los cables y lo rellenado no se tocan.`, ok: 'Borrar', danger: true }))) return;
    try { await api('v2listaBorrar', { nombre: n }, true); NXS.cx.lista = ''; await pullListas(); paint(); toast('Lista borrada'); } catch (e) { toast(e.message, 5000); }
  }
  function openFab() {
    const m = $('#nxFabMenu'), btn = $('#nxFab'), open = m.hidden;
    if (!open) { m.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
    const it = fabItems(); m.innerHTML = it.map((x, i) => `<button class="nx-fab-it" data-i="${i}">${esc(x.t)}</button>`).join(''); m._it = it; m.hidden = false; btn.setAttribute('aria-expanded', 'true');
  }

  /* menú de la app: ocultar lo que la persona no puede ver */
  window.nxAccess = function () {
    const ok = k => (typeof sysOk === 'function' ? sysOk(k) : true);
    [['nxfds', 'FDS'], ['nxhvac', 'HVAC'], ['nxpro', 'PROCESOS']].forEach(([t, s]) => { $$('.snav[data-tab="' + t + '"]').forEach(b => { b.hidden = !ok(s); }); });
    $$('.snav[data-tab="nxcarga"]').forEach(b => { b.hidden = !perm().admin; });
    paintMode();
  };
  window.nxOnTab = function (name) {
    NXS.tab = TABS[name] ? name : '';
    if (!NXS.tab) { paintMode(); return; }
    const k = TABS[name];
    $('#vBody').innerHTML = ''; $('#view').classList.remove('open'); NXS.cx.sel = ''; NXS.mae.sel = '';
    if (k === 'carga') renderCarga();
    else { paint(); if (Date.now() - NXS.last > 120000) syncAll(true); }
    paintMode();
  };

  /* eventos */
  document.addEventListener('click', async e => {
    const host = e.target.closest('#nxCx,#nxMae-FDS,#nxMae-HVAC,#nxMae-PROCESOS,#nxCarga,#vBody,#nxFabWrap,.nx-mode'); if (!host) { const m = $('#nxFabMenu'); if (m && !m.hidden) m.hidden = true; return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('nx-mode')) { NXS.edit = !NXS.edit; LS.set('nx_edit', NXS.edit); const can = NXS.tab === 'nxcx' ? perm().conex : perm().mae; if (NXS.edit && !can) toast('Tu código no puede editar este sistema', 3500); paint(); return; }
    if (b.id === 'nxFab') { openFab(); return; }
    if (b.classList.contains('nx-fab-it')) { const m = $('#nxFabMenu'), f = m._it[+b.dataset.i]; m.hidden = true; $('#nxFab').setAttribute('aria-expanded', 'false'); f && f.fn(); return; }
    if (b.id === 'nxAdSync' || (b.dataset.sync && host.id === 'nxCarga')) { cargaClick(b); return; }
    if (b.dataset.f !== undefined) { const S = TABS[NXS.tab] === 'cx' ? NXS.cx : NXS.mae; S.f = b.dataset.f; S.lim = 100; paint(); return; }
    if (b.id === 'nxCxMore') { NXS.cx.lim += 150; paint(); return; }
    if (b.id === 'nxMMore') { NXS.mae.lim += 150; paint(); return; }
    if (b.dataset.tag && host.id === 'nxCx') { cxOpen(b.dataset.tag); return; }
    if (b.dataset.tag && host.id.startsWith('nxMae')) { maeOpen(b.dataset.tag); return; }
    if (b.dataset.go) { TABS[NXS.tab] === 'cx' ? cxOpen(b.dataset.go) : maeOpen(b.dataset.go); return; }
    if (b.dataset.ahora) { cxAhora(NXS.cx.sel, b.dataset.ahora); return; }
    if (b.dataset.all !== undefined) { maeAll(b.dataset.all === '1'); return; }
    if (b.dataset.ficha) { const i = typeof IDX !== 'undefined' ? IDX.get(norm(b.dataset.ficha)) : undefined; if (i === undefined) return toast('Este cable no está en tu tabla de Cableado', 3500); setTab('search'); openCable(i, true); return; }
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'nxLista') { NXS.cx.lista = el.value; NXS.cx.f = 'all'; NXS.cx.lim = 100; NXS.cx.sel = ''; $('#view').classList.remove('open'); paint(); }
    else if (el.id === 'nxMArea' || el.id === 'nxMRoom' || el.id === 'nxMTabla') { NXS.mae[el.id.slice(4).toLowerCase()] = el.value; NXS.mae.lim = 100; paint(); }
    else if (el.dataset.cxf && el.closest('#vBody')) cxChange(el);
    else if (el.dataset.maef && el.closest('#vBody')) maeSave(el);
    else if (el.dataset.xl && el.closest('#nxCarga')) {
      const f = el.dataset.xl, msg = t => { const m = $('#nxAdMsg'); if (m) m.textContent = t; };
      if (!el.files[0]) return;
      cargarExcel(f, el.files[0], msg).then(async ok => { if (ok) { msg('Listo'); toast('Tabla cargada', 2500); await syncAll(true); renderCarga(); } else msg(''); }).catch(er => { msg(er.message); toast(er.message, 6000); });
    }
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'nxCxQ' || e.target.id === 'nxMQ') {
      const S = e.target.id === 'nxCxQ' ? NXS.cx : NXS.mae; S.q = e.target.value; S.lim = 100; const pos = e.target.selectionStart, id = e.target.id; paint();
      const i = $('#' + id); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (er) { } }
    }
  });

  $$('#tab-nxcx .ptitle,#tab-nxfds .ptitle,#tab-nxhvac .ptitle,#tab-nxpro .ptitle').forEach(h => {
    const b = document.createElement('button'); b.className = 'tool nx-mode nx-mode-title'; b.hidden = true; b.type = 'button'; b.dataset.on = '0';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Ver</span>'; h.appendChild(b);
  });
  /* arranque: tablas del teléfono, cola pendiente y sincronización en segundo plano */
  window.addEventListener('online', () => { flushOutbox(); if (isNx()) syncAll(true); });
  setInterval(() => { if (document.visibilityState === 'visible') { flushOutbox(); if (isNx() && !NXS.syncing) pullCampo(false); } }, 45000);
  loadLocal().then(async () => { const q = (await dbGet('outbox')) || []; paintPend(q.length); flushOutbox(); if (isNx()) paint(); window.nxAccess(); });
  window.NX = { sync: syncAll, state: NXS, T, OV, has: tag => !!((T.cableado && T.cableado.ix.has(tag)) || (T.schedule && T.schedule.ix.has(tag))), open: tag => { NXS.cx.lista = ''; cxOpen(tag); } };
})();
