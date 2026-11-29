/* Informe semanal por sistema: se alimenta del Excel INFORME_SEMANAL (hojas HISTORIAL_TABLAS, RESUMEN_SEMANAL y BD_HH) */
const INF_SYS = [
  { k: 'CAB', name: 'Cableado', unit: 'm tendidos', hh: 'Cableado', card: ['B', 'B', 'C', 'B', 'C', 'C'], css: '--v-good' },
  { k: 'CON', name: 'Conexionado', unit: 'extremos conectados', hh: 'Conexionado', card: ['D', 'D', 'E', 'D', 'E', 'E'], css: '--v-other' },
  { k: 'FDS', name: 'FDS', unit: 'equipos instalados', hh: 'FDS', card: ['F', 'F', 'G', 'F', 'G', 'G'], css: '--v-other' },
  { k: 'HVAC', name: 'HVAC', unit: 'equipos instalados', hh: 'HVAC', card: ['H', 'H', 'I', 'H', 'I', 'I'], css: '--v-good' },
  { k: 'PROC', name: 'Procesos', unit: 'equipos instalados', hh: 'Procesos', card: ['J', 'J', 'K', 'J', 'K', 'K'], css: '--v-warn' },
  { k: 'VESDA', name: 'VESDA (tubería)', unit: 'm de tubería ASD', hh: 'VESDA', card: ['L', 'L', null, 'L', null, 'M'], css: '--v-good' },
  { k: 'VT', name: 'VESDA (tableros)', unit: 'tableros ASD', hh: null, card: ['M', 'M', null, 'M', null, null], css: '--v-warn' },
  { k: 'TIE', name: 'Tierra', unit: 'puntos de tierra', hh: 'Tierra', card: ['N', 'N', 'O', 'N', 'O', 'O'], css: '--v-good' },
];
const INF = { data: null, wk: '', busy: false };
const infNum = v => { const n = Number(v); return isFinite(n) ? n : 0; };
const infFmt = n => (Math.round(n * 10) / 10).toLocaleString('es-ES');
const infPct = (v, m) => m ? Math.round(v * 1000 / m) / 10 : null;
async function loadInf() { INF.data = (await DB.get('meta', 'informe').catch(() => null)) || null; }
async function pullInf(silent) {
  if (!cloud.on() || INF.busy) return false;
  INF.busy = true;
  try {
    const j = await apiGet('informe', INF.data && INF.data.hash ? { hash: INF.data.hash } : {});
    if (j.same) return true;
    if (j.none) { INF.data = null; return true; }
    INF.data = j; await DB.put('meta', j, 'informe');
    if ($('#app').dataset.tab === 'sinforme') renderInforme();
    return true;
  } catch (e) { if (!silent) toast('No se pudo leer el informe semanal: ' + e.message, 5000); return false; }
  finally { INF.busy = false; }
}
/* historial: Map sistema -> Map semana -> {v, m, v2, m2} */
function infHist() {
  const h = {}; (INF.data ? INF.data.hist : []).forEach(([s, w, v, m, v2, m2]) => { (h[s] = h[s] || new Map()).set(w, { v, m: m === '' ? 0 : m, v2, m2 }); });
  return h;
}
const infYear = () => { const ks = Object.values(INF.data.snaps || {}).map(s => s.key).filter(Boolean); return ks.length ? String(ks[0]).slice(0, 4) : String(new Date().getFullYear()); };
function infHH(w) {
  const key = infYear() + '-S' + w, o = {}; INF.data.hh.forEach(([k, s, h]) => { if (k === key) o[String(s).toLowerCase()] = (o[String(s).toLowerCase()] || 0) + h; });
  return o;
}
function infWeeks() {
  const set = new Set(); (INF.data.hist || []).forEach(r => { if (r[2] > 0 || (r[4] !== '' && r[4] > 0)) set.add(r[1]); }); Object.keys(INF.data.snaps || {}).forEach(k => set.add(+k));
  return [...set].sort((a, b) => a - b);
}
/* tarjeta de un sistema en una semana: usa el informe guardado de esa semana si existe; si no, lo calcula del historial */
function infCard(sys, w, H) {
  const snap = (INF.data.snaps || {})[w], hh = infHH(w);
  if (snap && snap.cards && snap.cards[sys.k]) return { ...snap.cards[sys.k], snap: true };
  const cur = (H[sys.k] === undefined && sys.k !== 'VT') ? null : (sys.k === 'VT' ? (H.VESDA || new Map()).get(w) : H[sys.k].get(w));
  const val = cur ? (sys.k === 'VT' ? infNum(cur.v2) : infNum(cur.v)) : 0, meta = cur ? (sys.k === 'VT' ? infNum(cur.m2) : infNum(cur.m)) : 0;
  let acum = 0; const m = sys.k === 'VT' ? H.VESDA : H[sys.k]; if (m) m.forEach((x, wk) => { if (wk <= w) acum += sys.k === 'VT' ? infNum(x.v2) : infNum(x.v); });
  return { val, meta, pct: infPct(val, meta), acum, hh: sys.hh ? Math.round(hh[sys.hh.toLowerCase()] || 0) : null };
}
function infSeries(sys, H, upto, n) {
  const m = sys.k === 'VT' ? H.VESDA : H[sys.k]; if (!m) return [];
  const ws = [...m.keys()].filter(x => x <= upto).sort((a, b) => a - b).slice(-n);
  return ws.map(w => { const x = m.get(w); return { w, v: sys.k === 'VT' ? infNum(x.v2) : infNum(x.v), m: sys.k === 'VT' ? infNum(x.m2) : infNum(x.m) }; });
}
function renderInforme() {
  const root = $('#sInforme'); if (!root) return;
  const adm = cloud.admin(), imp = adm ? `<div class="btn-row"><button class="btn primary" id="infImport">Cargar INFORME_SEMANAL.xlsx</button><input id="infFile" type="file" accept=".xlsx,.xlsm" hidden></div><p class="help">Guarda el Excel con la semana elegida en MENU y cárgalo aquí. La app lee solo HISTORIAL_TABLAS, RESUMEN_SEMANAL y BD_HH, y guarda el informe de esa semana para todo el equipo. Las semanas anteriores se conservan.</p>` : '';
  if (!INF.data || !INF.data.hist) { root.innerHTML = `<div class="d-empty"><h2>Sin informe semanal</h2><p>${adm ? 'Carga tu Excel INFORME_SEMANAL para verlo aquí.' : 'Todavía no hay informe. Avisa al administrador.'}</p></div>${imp}`; $('#infInfo').textContent = ''; return; }
  const weeks = infWeeks(), snaps = INF.data.snaps || {}, snapW = Object.keys(snaps).map(Number).sort((a, b) => b - a);
  if (!INF.wk || !weeks.includes(+INF.wk)) INF.wk = String(snapW[0] || weeks[weeks.length - 1]);
  const w = +INF.wk, H = infHist(), snap = snaps[w], inf = INF.data.info || {};
  $('#infInfo').textContent = inf.fecha ? 'Cargado el ' + inf.fecha : '';
  const cards = INF_SYS.map(s => ({ s, c: infCard(s, w, H) }));
  const cardHtml = cards.map(({ s, c }) => { const p = c.pct != null ? c.pct : infPct(c.val, c.meta), ok = p != null && p >= 100; return `<div class="kpi"><span>${esc(s.name)}</span><b>${infFmt(c.val)}</b><small>${esc(s.unit)}${c.meta ? ` · meta ${infFmt(c.meta)}` : ''}</small>${p != null ? `<div class="cx-bar"><span class="cx-seg ${ok ? 'st-ok' : 'st-warn'}" style="--w:${Math.min(100, p)}%"></span></div><small>${infFmt(p)} % de la meta</small>` : ''}<small>Acumulado ${infFmt(c.acum || 0)}${c.hh != null ? ` · ${infFmt(c.hh)} HH` : ''}</small></div>`; }).join('');
  const ch = INF_SYS.filter(s => (H[s.k === 'VT' ? 'VESDA' : s.k] || new Map()).size).map(s => `<p class="chart-t">${esc(s.name)}, ${esc(s.unit)} por semana</p><div class="chart" id="infC_${s.k}"></div>`).join('');
  const t8 = weeks.filter(x => x <= w).slice(-8);
  const tbl = `<div class="tw"><table class="tbl"><thead><tr><th>Sistema</th>${t8.map(x => `<th>S${x}</th>`).join('')}</tr></thead><tbody>${INF_SYS.map(s => { const m = Object.fromEntries(infSeries(s, H, w, 60).map(x => [x.w, x.v])); return `<tr><td>${esc(s.name)}</td>${t8.map(x => `<td>${m[x] != null ? infFmt(m[x]) : '-'}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
  let pers = '<p class="note-s">No hay lista de personal de esta semana: solo se guarda la de las semanas que cargas desde el Excel.</p>';
  if (snap && snap.personal) pers = `<div class="tw"><table class="tbl pers"><thead><tr><th>Sistema</th><th>Personal</th></tr></thead><tbody>${Object.entries(snap.personal).map(([k, l]) => `<tr><td>${esc(k)}</td><td>${l.length ? l.map(esc).join('<br>') : 'Sin personal'}</td></tr>`).join('')}</tbody></table></div><p class="note-s">Total HH de la semana: <b>${infFmt(snap.totalHH || 0)}</b>${snap.workers ? ` · ${snap.workers} trabajadores` : ''}.${snap.indirect ? ' ' + esc(snap.indirect) : ''}</p>`;
  root.innerHTML = `<div class="grid2"><label class="field"><span>Semana</span><select id="infWk">${[...weeks].reverse().map(x => `<option value="${x}" ${x === w ? 'selected' : ''}>S${x}${snaps[x] ? ' (informe completo)' : ''}</option>`).join('')}</select></label></div>
    ${snap && snap.titulo ? `<p class="chart-t">${esc(snap.titulo)}</p>` : `<p class="chart-t">Semana ${w}</p>`}
    <div class="btn-row"><button class="btn primary" id="infPdf">Informe en PDF</button></div>
    <div class="kpis">${cardHtml}</div>
    <p class="chart-t">Personal de la semana</p>${pers}
    <p class="chart-t">Últimas 8 semanas</p>${tbl}
    ${ch}<div class="vtip" id="infTip" hidden></div>${imp}`;
  sTip = $('#infTip');
  INF_SYS.forEach(s => { const host = $('#infC_' + s.k); if (!host) return; const ser = infSeries(s, H, w, 14); if (!ser.length) return; const meta = ser[ser.length - 1].m;
    columnsChart(host, ser.map(x => x.w), [{ k: s.k, name: s.name, css: s.css, values: ser.map(x => x.v) }], { label: s.name, goal: meta || undefined, goalLabel: meta ? 'Meta ' + infFmt(meta) : '', colorFn: i => meta && ser[i].v >= meta ? '--v-good' : '--v-warn', unit: '', extra: i => ser[i].m ? infFmt(infPct(ser[i].v, ser[i].m)) + ' % de la meta' : '' }); });
}
async function infImport(file) {
  try {
    toast('Leyendo el Excel...', 60000);
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, sheets: ['HISTORIAL_TABLAS', 'RESUMEN_SEMANAL', 'BD_HH'] });
    const H = wb.Sheets.HISTORIAL_TABLAS, R = wb.Sheets.RESUMEN_SEMANAL, B = wb.Sheets.BD_HH;
    if (!H || !R) throw new Error('faltan las hojas HISTORIAL_TABLAS o RESUMEN_SEMANAL');
    // historial: bloques de columnas [semana, valor, meta, valor2, meta2]
    const a = XLSX.utils.sheet_to_json(H, { header: 1, raw: true, defval: '' }), off = XLSX.utils.decode_range(H['!ref']).s.c;   // la hoja empieza en la columna B
    const blocks = { CAB: [1, 3, 4], CON: [6, 9, 10], FDS: [12, 13, 14], PROC: [16, 17, 18], HVAC: [20, 21, 22], TIE: [24, 25, 26], VESDA: [28, 29, 30, 31, 32] };
    const hist = [];
    Object.entries(blocks).forEach(([k, [cw, cv, cm, cv2, cm2]]) => {
      const m = new Map(), g = (r, c) => c == null ? '' : r[c - off], nz = x => x === '' || x == null ? '' : Number(x);
      for (let i = 2; i < a.length; i++) { const r = a[i], w = parseInt(g(r, cw), 10); if (!w) continue; let v = g(r, cv); if (k === 'CAB' && (v === '' || v == null)) v = g(r, 2); m.set(w, [k, w, v === '' || v == null ? 0 : Number(v), nz(g(r, cm)), cv2 ? (nz(g(r, cv2)) === '' ? 0 : nz(g(r, cv2))) : '', cm2 ? nz(g(r, cm2)) : '']); }
      m.forEach(x => hist.push(x));
    });
    const cell = ad => { const c = R[ad]; return c ? c.v : ''; };
    const t = String(cell('B3')), mw = /SEMANA\s+(\d+)/i.exec(t); if (!mw) throw new Error('no encuentro la semana en RESUMEN_SEMANAL (celda B3)');
    const cards = {}; INF_SYS.forEach(s => { const [cv, cu, cm, cp, ca, ch] = s.card, num = x => x ? infNum(cell(x + (x === cv ? '6' : ''))) : 0;
      const v = infNum(cell(cv + '6')); const meta = cm ? infNum(cell(cm + '8')) : 0;
      let acum = 0; if (ca) { const ac = cell(ca + '10'); acum = typeof ac === 'number' ? ac : infNum(String(ac).replace(/[^0-9,.]/g, '').replace(',', '.')); }
      cards[s.k] = { val: v, meta, pct: infPct(v, meta), acum, hh: ch ? infNum(cell(ch + '11')) : null }; });
    // VESDA: el texto de meta y acumulado viene como "Meta 100 m", "Acum. 244,5 m"
    const mt = x => { const m = /(\d+(?:[.,]\d+)?)/.exec(String(cell(x))); return m ? infNum(m[1].replace(',', '.')) : 0; };
    cards.VESDA.meta = mt('L8'); cards.VESDA.pct = infPct(cards.VESDA.val, cards.VESDA.meta); cards.VESDA.acum = mt('L10');
    cards.VT.meta = mt('M8'); cards.VT.pct = infPct(cards.VT.val, cards.VT.meta); cards.VT.acum = mt('M10'); cards.VESDA.hh = infNum(cell('M11')); cards.VT.hh = null;
    const personal = {}; ['B', 'D', 'F', 'H', 'J', 'L', 'N'].forEach(c => { const h = String(cell(c + '28')).replace(/\s*\(\d+\)\s*$/, '').trim(), v = String(cell(c + '29')); if (h) personal[h] = /^sin personal$/i.test(v.trim()) || !v ? [] : v.split(/\n+/).map(x => x.trim()).filter(Boolean); });
    const snap = { titulo: t.replace(/\s+/g, ' '), key: String(cell('R3')), cards, personal, totalHH: infNum(cell('F31')), workers: infNum(cell('M31')), indirect: String(cell('B32')) };
    const hh = {}; if (B) XLSX.utils.sheet_to_json(B, { raw: true, defval: '' }).forEach(r => { const k = String(r['Semana'] || ''), s = String(r['Sistema'] || ''); if (!k || !s) return; hh[k + '|' + s] = (hh[k + '|' + s] || 0) + infNum(r['Horas trabajadas']); });
    const hhRows = Object.entries(hh).map(([k, v]) => { const [a1, b1] = k.split('|'); return [a1, b1, Math.round(v * 10) / 10]; });
    if (!confirm(`Se va a guardar el informe de la semana ${mw[1]} y el historial (${hist.length} datos). Sustituye al historial anterior. ¿Continuar?`)) return;
    const j = await apiPost('subirInforme', { semana: mw[1], snap, hist, hh: hhRows, archivo: file.name, author: cloud.author() });
    INF.data = null; INF.wk = String(j.semana); await pullInf(true); renderInforme(); toast('Informe de la semana ' + j.semana + ' guardado', 5000);
  } catch (e) { toast('No se pudo cargar: ' + e.message, 7000); }
}
async function infPdf() {
  if (!(window.jspdf && window.jspdf.jsPDF)) { await loadScript('vendor/jspdf.umd.min.js'); await loadScript('vendor/jspdf.plugin.autotable.min.js'); }
  const w = +INF.wk, H = infHist(), snap = (INF.data.snaps || {})[w], doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth();
  doc.setFontSize(15); doc.setTextColor(16, 32, 48); doc.text('Reporte de avance de obra: Instrumentación', 12, 14);
  doc.setFontSize(10); doc.setTextColor(90, 100, 110); doc.text(snap && snap.titulo ? snap.titulo : 'Semana ' + w, 12, 20);
  const cards = INF_SYS.map(s => ({ s, c: infCard(s, w, H) }));
  doc.autoTable({ startY: 25, head: [['Sistema', 'Avance', 'Unidad', 'Meta', '% de meta', 'Acumulado', 'HH semana']],
    body: cards.map(({ s, c }) => { const p = c.pct != null ? c.pct : infPct(c.val, c.meta); return [s.name, infFmt(c.val), s.unit, c.meta ? infFmt(c.meta) : '-', p != null ? infFmt(p) + ' %' : '-', infFmt(c.acum || 0), c.hh != null ? infFmt(c.hh) : '-']; }),
    styles: { fontSize: 9, cellPadding: 2 }, headStyles: { fillColor: [16, 32, 48] }, margin: { left: 12, right: 12 } });
  const t8 = infWeeks().filter(x => x <= w).slice(-8);
  doc.autoTable({ startY: doc.lastAutoTable.finalY + 6, head: [['Últimas 8 semanas', ...t8.map(x => 'S' + x)]],
    body: INF_SYS.map(s => { const m = Object.fromEntries(infSeries(s, H, w, 60).map(x => [x.w, x.v])); return [s.name, ...t8.map(x => m[x] != null ? infFmt(m[x]) : '-')]; }),
    styles: { fontSize: 9, cellPadding: 1.8 }, headStyles: { fillColor: [16, 32, 48] }, margin: { left: 12, right: 12 } });
  if (snap && snap.personal) {
    doc.autoTable({ startY: doc.lastAutoTable.finalY + 6, head: [['Sistema', 'Personal de la semana']], body: Object.entries(snap.personal).map(([k, l]) => [k + ' (' + l.length + ')', l.length ? l.join(', ') : 'Sin personal']),
      styles: { fontSize: 8.5, cellPadding: 1.8 }, headStyles: { fillColor: [16, 32, 48] }, columnStyles: { 0: { cellWidth: 38 } }, margin: { left: 12, right: 12 } });
    doc.setFontSize(9); doc.setTextColor(60); doc.text(`Total HH de la semana: ${infFmt(snap.totalHH || 0)}${snap.workers ? '   |   Trabajadores: ' + snap.workers : ''}`, 12, doc.lastAutoTable.finalY + 6);
    if (snap.indirect) { const l = doc.splitTextToSize(snap.indirect, W - 24); doc.text(l, 12, doc.lastAutoTable.finalY + 11); }
  }
  doc.save(`informe_semana_${w}.pdf`);
}
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || !t.closest('#sInforme')) return;
  if (t.id === 'infImport') $('#infFile').click(); else if (t.id === 'infPdf') infPdf();
});
document.addEventListener('change', e => {
  if (e.target.id === 'infFile' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; infImport(f); }
  if (e.target.id === 'infWk') { INF.wk = e.target.value; renderInforme(); }
});
loadInf().then(() => { if (cloud.on()) pullInf(true); });
