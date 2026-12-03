// Versión web del dashboard de People Analytics.
// Lee los mismos CSV de data/ y calcula las mismas medidas que el modelo DAX (powerbi/modelo.dax).

import { lineas, barras, mapaCalor, tarjetas, tablaDatos, formato as F } from './graficas.js';

const CORTE = '2026-11-30';
const REDISENO = '2025-07-01';
const NOMBRE_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const pad = (n) => String(n).padStart(2, '0');

// Colores fijos por entidad (la sede conserva su color aunque cambien los filtros)
const COLOR = { serie1: 'var(--s1)', serie2: 'var(--s2)' };
const COLOR_SEDE = { 'Veracruz': 'var(--s1)', 'Monterrey': 'var(--s2)', 'Querétaro': 'var(--s3)', 'Ciudad de México': 'var(--s4)' };

const MESES = [];
for (let y = 2023; y <= 2026; y++) {
  for (let m = 1; m <= 12; m++) {
    const ini = `${y}-${pad(m)}-01`;
    if (ini > CORTE) break;
    let fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    if (fin > CORTE) fin = CORTE;
    MESES.push({ ini, fin, anio: y, mes: m, trimestre: `${y} T${Math.ceil(m / 3)}`, etiqueta: `${NOMBRE_MES[m - 1]} ${String(y).slice(2)}` });
  }
}

// ---------- carga ----------
function leerCsv(texto) {
  texto = texto.replace(/^﻿/, '');
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') comillas = false; else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo.replace(/\r$/, '')); filas.push(fila); fila = []; campo = ''; }
    else campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  const [enc, ...datos] = filas;
  return datos.filter((f) => f.length === enc.length).map((f) => Object.fromEntries(enc.map((c, i) => [c, f[i]])));
}
const cargar = (n) => fetch(`data/${n}.csv`).then((r) => { if (!r.ok) throw new Error(n); return r.text(); }).then(leerCsv);

const [empleados, puestos, sedes, onboarding, desempeno] = await Promise.all(['empleados', 'puestos', 'sedes', 'onboarding', 'desempeno'].map(cargar));
const PUESTO = Object.fromEntries(puestos.map((p) => [p.id_puesto, p]));
const SEDE = Object.fromEntries(sedes.map((s) => [s.id_sede, s.sede]));
const DIA = 86400000;
const dias = (a, b) => (Date.parse(b) - Date.parse(a)) / DIA;
const masMeses = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

for (const e of empleados) {
  const p = PUESTO[e.id_puesto];
  e.area = p.area;
  e.nivel = p.nivel;
  e.puesto = p.puesto;
  e.sede = SEDE[e.id_sede];
  e.compa = Number(e.salario_mensual) / ((Number(p.salario_min) + Number(p.salario_max)) / 2);
  e.diasHastaBaja = e.fecha_baja ? dias(e.fecha_ingreso, e.fecha_baja) : null;
}
const EMP = Object.fromEntries(empleados.map((e) => [e.id_empleado, e]));
const AREAS = [...new Set(puestos.map((p) => p.area))];
const SEDES = sedes.map((s) => s.sede);

// ---------- medidas (equivalentes al DAX) ----------
const headcount = (lista, fecha) => lista.reduce((n, e) => n + (e.fecha_ingreso <= fecha && (!e.fecha_baja || e.fecha_baja > fecha) ? 1 : 0), 0);
const hcPromedio = (lista, meses) => meses.reduce((s, m) => s + headcount(lista, m.fin), 0) / meses.length;
const bajas = (lista, ini, fin, tipo) => lista.filter((e) => e.fecha_baja && e.fecha_baja >= ini && e.fecha_baja <= fin && (!tipo || e.tipo_baja === tipo)).length;
const altas = (lista, ini, fin) => lista.filter((e) => e.fecha_ingreso >= ini && e.fecha_ingreso <= fin).length;
function rotacionAnual(lista, meses, tipo) {
  const hc = hcPromedio(lista, meses);
  return hc ? (bajas(lista, meses[0].ini, meses.at(-1).fin, tipo) / hc) * (12 / meses.length) : null;
}
function antiguedad(lista, fecha) {
  const act = lista.filter((e) => e.fecha_ingreso <= fecha && (!e.fecha_baja || e.fecha_baja > fecha));
  return act.length ? act.reduce((s, e) => s + dias(e.fecha_ingreso, fecha) / 365.25, 0) / act.length : null;
}
function renunciaTemprana(lista, ini, fin) {
  const cohorte = lista.filter((e) => e.fecha_ingreso >= ini && e.fecha_ingreso <= fin && e.fecha_ingreso >= '2023-01-01' && masMeses(e.fecha_ingreso, 6) <= CORTE);
  const r = cohorte.filter((e) => e.tipo_baja === 'Voluntaria' && e.diasHastaBaja <= 182).length;
  return { ingresos: cohorte.length, renuncias: r, pct: cohorte.length ? r / cohorte.length : null };
}
const promedio = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

// ---------- estado y filtros ----------
const estado = { anio: 'Todos', sede: 'Todas', area: 'Todas', pagina: 'resumen' };
const params = new URLSearchParams(location.hash.slice(1));
for (const k of Object.keys(estado)) if (params.get(k)) estado[k] = params.get(k);

function llenarSelect(id, opciones, valor) {
  const s = document.getElementById(id);
  s.replaceChildren(...opciones.map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; }));
  s.value = valor;
  s.addEventListener('change', () => { estado[id] = s.value; dibujar(); });
}
llenarSelect('anio', [['Todos', '2023 a nov-2026'], ...[2023, 2024, 2025, 2026].map((a) => [String(a), a === 2026 ? '2026 (a nov)' : String(a)])], estado.anio);
llenarSelect('sede', [['Todas', 'Todas'], ...SEDES.map((s) => [s, s])], estado.sede);
llenarSelect('area', [['Todas', 'Todas'], ...AREAS.map((a) => [a, a])], estado.area);
document.getElementById('limpiar').addEventListener('click', () => {
  Object.assign(estado, { anio: 'Todos', sede: 'Todas', area: 'Todas' });
  for (const id of ['anio', 'sede', 'area']) document.getElementById(id).value = estado[id];
  dibujar();
});
for (const b of document.querySelectorAll('[role="tab"]')) {
  b.addEventListener('click', () => { estado.pagina = b.dataset.pagina; dibujar(); });
}

const filtrar = (lista, { sinSede = false, sinArea = false } = {}) =>
  lista.filter((e) => (sinSede || estado.sede === 'Todas' || e.sede === estado.sede) && (sinArea || estado.area === 'Todas' || e.area === estado.area));
const mesesPeriodo = () => (estado.anio === 'Todos' ? MESES : MESES.filter((m) => m.anio === Number(estado.anio)));
const etiquetaPeriodo = () => (estado.anio === 'Todos' ? 'ene-2023 a nov-2026' : estado.anio === '2026' ? 'ene a nov de 2026' : `año ${estado.anio}`);

// ---------- utilidades de maquetado ----------
const contenido = document.getElementById('contenido');
function h(tag, clase, txt) { const e = document.createElement(tag); if (clase) e.className = clase; if (txt != null) e.textContent = txt; return e; }
function tarjetaGrafica(titulo, subtitulo, { ancho = false } = {}) {
  const c = h('section', 'panel' + (ancho ? ' panel-ancho' : ''));
  c.append(h('h3', null, titulo));
  if (subtitulo) c.append(h('p', 'subtitulo', subtitulo));
  const area = h('div', 'grafica');
  c.append(area);
  return { c, area };
}
function hallazgos(items) {
  const c = h('section', 'panel panel-ancho hallazgos');
  c.append(h('h3', null, 'Hallazgos del periodo completo'));
  const ul = h('ul');
  for (const t of items) ul.append(h('li', null, t));
  c.append(ul);
  return c;
}
let tareasGraficas = [];
const agregar = (padre, tarjeta, dibujo, datos) => {
  padre.append(tarjeta.c);
  tareasGraficas.push(() => dibujo(tarjeta.area));
  if (datos) tarjeta.c.append(tablaDatos(...datos));
};

// ---------- páginas ----------
function paginaResumen(cont) {
  const lista = filtrar(empleados);
  const meses = mesesPeriodo();
  const ini = meses[0].ini, fin = meses.at(-1).fin;
  const t = h('div', 'tarjetas');
  cont.append(t);
  tarjetas(t, [
    { etiqueta: 'Headcount', valor: F.entero(headcount(lista, fin)), nota: `al ${fin.split('-').reverse().join('/')}` },
    { etiqueta: 'Altas', valor: F.entero(altas(lista, ini, fin)), nota: etiquetaPeriodo() },
    { etiqueta: 'Bajas', valor: F.entero(bajas(lista, ini, fin)), nota: etiquetaPeriodo() },
    { etiqueta: 'Rotación anualizada', valor: F.pct(rotacionAnual(lista, meses)), nota: 'bajas / headcount promedio' },
    { etiqueta: 'Rotación voluntaria', valor: F.pct(rotacionAnual(lista, meses, 'Voluntaria')), nota: 'anualizada' },
    { etiqueta: 'Antigüedad promedio', valor: `${F.dec1(antiguedad(lista, fin))} años`, nota: 'plantilla activa al cierre' },
  ]);
  const g = h('div', 'rejilla-paneles');
  cont.append(g);

  const hc = meses.map((m) => headcount(lista, m.fin));
  const serieHc = [{ nombre: 'Headcount', color: COLOR.serie1, valores: hc }];
  agregar(g, tarjetaGrafica('Headcount al cierre de cada mes', 'Personas activas el último día del mes', { ancho: true }),
    (a) => lineas(a, { etiquetas: meses.map((m) => m.etiqueta), series: serieHc, fmt: F.entero, desdeCero: false, titulo: 'Headcount mensual' }),
    [meses.map((m) => m.etiqueta), serieHc, F.entero, 'Mes']);

  const porTrimestre = estado.anio === 'Todos';
  const grupos = porTrimestre ? [...new Set(meses.map((m) => m.trimestre))].map((tr) => meses.filter((m) => m.trimestre === tr)) : meses.map((m) => [m]);
  const cats = grupos.map((gr) => (porTrimestre ? gr[0].trimestre : gr[0].etiqueta));
  const ab = [
    { nombre: 'Altas', color: COLOR.serie1, valores: grupos.map((gr) => altas(lista, gr[0].ini, gr.at(-1).fin)) },
    { nombre: 'Bajas', color: COLOR.serie2, valores: grupos.map((gr) => bajas(lista, gr[0].ini, gr.at(-1).fin)) },
  ];
  agregar(g, tarjetaGrafica(`Altas y bajas por ${porTrimestre ? 'trimestre' : 'mes'}`, null),
    (a) => barras(a, { categorias: cats, series: ab, fmt: F.entero, titulo: 'Altas y bajas' }),
    [cats, ab, F.entero, porTrimestre ? 'Trimestre' : 'Mes']);

  const porSede = filtrar(empleados, { sinSede: true });
  const sedesVis = estado.sede === 'Todas' ? SEDES : [estado.sede];
  const rotSede = sedesVis.map((s) => rotacionAnual(porSede.filter((e) => e.sede === s), meses));
  const orden = sedesVis.map((s, i) => [s, rotSede[i]]).sort((a, b) => b[1] - a[1]);
  const serieSede = [{ nombre: 'Rotación anualizada', color: COLOR.serie1, valores: orden.map((x) => x[1]) }];
  agregar(g, tarjetaGrafica('Rotación anualizada por sede', etiquetaPeriodo()),
    (a) => barras(a, { categorias: orden.map((x) => x[0]), series: serieSede, fmt: F.pct, horizontal: true, titulo: 'Rotación por sede' }),
    [orden.map((x) => x[0]), serieSede, F.pct, 'Sede']);

  cont.append(hallazgos([
    'Monterrey es el foco rojo: 25% a 31% de rotación anualizada cada año, contra 12% a 23% en las demás sedes (salvo Ciudad de México en 2024, por la reestructura de Comercial).',
    'En Operaciones de Monterrey el compa-ratio promedio es 0.93 y el 41% de las personas ha renunciado, contra 29% en el resto.',
    'El nuevo onboarding (jul-2025) bajó la renuncia en los primeros 6 meses de 18.6% a 8.0%.',
  ]));
}

function paginaRotacion(cont) {
  const lista = filtrar(empleados);
  const meses = mesesPeriodo();
  const ini = meses[0].ini, fin = meses.at(-1).fin;
  const t = h('div', 'tarjetas');
  cont.append(t);
  const b = bajas(lista, ini, fin), bv = bajas(lista, ini, fin, 'Voluntaria');
  tarjetas(t, [
    { etiqueta: 'Rotación anualizada', valor: F.pct(rotacionAnual(lista, meses)), nota: etiquetaPeriodo() },
    { etiqueta: 'Voluntaria', valor: F.pct(rotacionAnual(lista, meses, 'Voluntaria')), nota: 'renuncias, anualizada' },
    { etiqueta: 'Involuntaria', valor: F.pct(rotacionAnual(lista, meses, 'Involuntaria')), nota: 'despidos, fin de contrato y reestructura' },
    { etiqueta: 'Bajas que son renuncias', valor: F.pct(b ? bv / b : null), nota: `${F.entero(bv)} de ${F.entero(b)}` },
  ]);
  const g = h('div', 'rejilla-paneles');
  cont.append(g);

  // Matriz sede × área
  const base = filtrar(empleados, { sinSede: true, sinArea: true });
  const filas = estado.sede === 'Todas' ? SEDES : [estado.sede];
  const cols = estado.area === 'Todas' ? AREAS : [estado.area];
  const valores = filas.map((s) => cols.map((a) => {
    const grupo = base.filter((e) => e.sede === s && e.area === a);
    return hcPromedio(grupo, meses) >= 8 ? rotacionAnual(grupo, meses) : null;
  }));
  const tm = tarjetaGrafica('Rotación anualizada por sede y área', `${etiquetaPeriodo()} · la intensidad del azul marca la rotación`, { ancho: true });
  g.append(tm.c);
  tareasGraficas.push(() => mapaCalor(tm.area, { filas, columnas: cols, valores, fmt: F.pct0, notaVacio: '“–”: menos de 8 personas en promedio, muestra demasiado chica para una tasa.' }));

  const motivos = {};
  lista.filter((e) => e.tipo_baja === 'Voluntaria' && e.fecha_baja >= ini && e.fecha_baja <= fin).forEach((e) => { motivos[e.motivo_baja] = (motivos[e.motivo_baja] || 0) + 1; });
  const om = Object.entries(motivos).sort((a, b) => b[1] - a[1]);
  const sm = [{ nombre: 'Renuncias', color: COLOR.serie1, valores: om.map((x) => x[1]) }];
  agregar(g, tarjetaGrafica('¿Por qué renuncian?', `Renuncias por motivo · ${etiquetaPeriodo()}`),
    (a) => barras(a, { categorias: om.map((x) => x[0]), series: sm, fmt: F.entero, horizontal: true }),
    [om.map((x) => x[0]), sm, F.entero, 'Motivo']);

  const rangos = [['Debajo de banda (< 0.92)', (c) => c < 0.92], ['En banda (0.92 a 1.08)', (c) => c >= 0.92 && c <= 1.08], ['Arriba de banda (> 1.08)', (c) => c > 1.08]];
  const sc = [{ nombre: 'Rotación voluntaria anualizada', color: COLOR.serie1, valores: rangos.map(([, f]) => rotacionAnual(lista.filter((e) => f(e.compa)), meses, 'Voluntaria')) }];
  agregar(g, tarjetaGrafica('Rotación voluntaria según el salario', 'Compa-ratio = salario / punto medio de la banda del puesto'),
    (a) => barras(a, { categorias: rangos.map((r) => r[0]), series: sc, fmt: F.pct, fmtEje: F.pct0 }),
    [rangos.map((r) => r[0]), sc, F.pct, 'Compa-ratio']);

  const ra = [['< 6 meses', 0, 182], ['6 a 12 meses', 183, 365], ['1 a 3 años', 366, 1095], ['3 a 5 años', 1096, 1826], ['5 años o más', 1827, 1e9]];
  const renu = lista.filter((e) => e.tipo_baja === 'Voluntaria' && e.fecha_baja >= ini && e.fecha_baja <= fin);
  const sa = [{ nombre: 'Renuncias', color: COLOR.serie1, valores: ra.map(([, a, b2]) => renu.filter((e) => e.diasHastaBaja >= a && e.diasHastaBaja <= b2).length) }];
  agregar(g, tarjetaGrafica('¿Cuándo renuncian?', 'Renuncias según la antigüedad al momento de irse'),
    (a) => barras(a, { categorias: ra.map((r) => r[0]), series: sa, fmt: F.entero }),
    [ra.map((r) => r[0]), sa, F.entero, 'Antigüedad']);

  const inv = {};
  lista.filter((e) => e.tipo_baja === 'Involuntaria' && e.fecha_baja >= ini && e.fecha_baja <= fin).forEach((e) => { inv[e.motivo_baja] = (inv[e.motivo_baja] || 0) + 1; });
  const oi = Object.entries(inv).sort((x, y) => y[1] - x[1]);
  const si2 = [{ nombre: 'Bajas involuntarias', color: COLOR.serie1, valores: oi.map((x) => x[1]) }];
  agregar(g, tarjetaGrafica('Bajas involuntarias por motivo', `Decisión de la empresa · ${etiquetaPeriodo()}`),
    (a) => barras(a, { categorias: oi.map((x) => x[0]), series: si2, fmt: F.entero, horizontal: true }),
    [oi.map((x) => x[0]), si2, F.entero, 'Motivo']);

  const trimestres = [...new Set(meses.map((m) => m.trimestre))];
  const baseSede = filtrar(empleados, { sinSede: true });
  const ss = filas.map((s) => ({
    nombre: s, color: COLOR_SEDE[s],
    valores: trimestres.map((tr) => rotacionAnual(baseSede.filter((e) => e.sede === s), meses.filter((m) => m.trimestre === tr), 'Voluntaria')),
  }));
  agregar(g, tarjetaGrafica('Rotación voluntaria por trimestre y sede', 'Anualizada, para comparar trimestres', { ancho: true }),
    (a) => lineas(a, { etiquetas: trimestres, series: ss, fmt: F.pct, fmtEje: F.pct0, titulo: 'Rotación voluntaria por sede' }),
    [trimestres, ss, F.pct, 'Trimestre']);
}

function paginaOnboarding(cont) {
  const lista = filtrar(empleados);
  const ids = new Set(lista.map((e) => e.id_empleado));
  const meses = mesesPeriodo();
  const ini = meses[0].ini, fin = meses.at(-1).fin;
  const onb = onboarding.filter((o) => ids.has(o.id_empleado)).map((o) => ({ ...o, e: EMP[o.id_empleado] })).filter((o) => o.e.fecha_ingreso >= ini && o.e.fecha_ingreso <= fin);
  const completos = onb.filter((o) => o.estado === 'Completado');
  const rt = renunciaTemprana(lista, ini, fin);
  const t = h('div', 'tarjetas');
  cont.append(t);
  tarjetas(t, [
    { etiqueta: 'Ingresos', valor: F.entero(onb.length), nota: etiquetaPeriodo() },
    { etiqueta: 'Días para alta en sistemas', valor: F.dec1(promedio(onb.map((o) => +o.dias_alta_sistemas))), nota: 'promedio' },
    { etiqueta: 'Días de inducción', valor: F.dec1(promedio(completos.map((o) => +o.dias_induccion))), nota: 'promedio, inducciones completadas' },
    { etiqueta: 'Inducción en 30 días o menos', valor: F.pct(completos.length ? completos.filter((o) => o.completado_en_30_dias === 'Sí').length / completos.length : null) },
    { etiqueta: 'Encuesta de onboarding', valor: F.dec2(promedio(onb.filter((o) => o.calificacion_encuesta).map((o) => +o.calificacion_encuesta))), nota: 'de 1 a 5' },
    { etiqueta: 'Renuncia en los primeros 6 meses', valor: F.pct(rt.pct), nota: `${rt.renuncias} de ${rt.ingresos} ingresos con 6 meses cumplidos` },
  ]);
  const g = h('div', 'rejilla-paneles');
  cont.append(g);

  const ind = meses.map((m) => promedio(completos.filter((o) => o.e.fecha_ingreso >= m.ini && o.e.fecha_ingreso <= m.fin).map((o) => +o.dias_induccion)));
  const si = [{ nombre: 'Días de inducción', color: COLOR.serie1, valores: ind }];
  const idx = meses.findIndex((m) => m.ini === REDISENO);
  agregar(g, tarjetaGrafica('Días de inducción por mes de ingreso', 'Promedio de las inducciones completadas', { ancho: true }),
    (a) => lineas(a, { etiquetas: meses.map((m) => m.etiqueta), series: si, fmt: F.dec1, marca: idx >= 0 ? { indice: idx, texto: 'Rediseño del proceso' } : null }),
    [meses.map((m) => m.etiqueta), si, F.dec1, 'Mes de ingreso']);

  const procesos = ['Anterior', 'Nuevo (desde jul-2025)'];
  const pp = procesos.map((p) => onb.filter((o) => o.proceso === p));
  const sp = [
    { nombre: 'Alta en sistemas', color: COLOR.serie1, valores: pp.map((x) => promedio(x.map((o) => +o.dias_alta_sistemas))) },
    { nombre: 'Inducción', color: COLOR.serie2, valores: pp.map((x) => promedio(x.filter((o) => o.estado === 'Completado').map((o) => +o.dias_induccion))) },
  ];
  agregar(g, tarjetaGrafica('Días promedio: proceso anterior contra nuevo', null),
    (a) => barras(a, { categorias: procesos, series: sp, fmt: F.dec1 }),
    [procesos, sp, F.dec1, 'Proceso']);

  const mayor = (a, b) => (a > b ? a : b), menor = (a, b) => (a < b ? a : b);
  const tramo = (a, b) => (a <= b ? renunciaTemprana(lista, a, b).pct : null);
  const sr = [{
    nombre: 'Renuncia en los primeros 6 meses', color: COLOR.serie1,
    valores: [tramo(mayor(ini, '2023-01-01'), menor(fin, '2025-06-30')), tramo(mayor(ini, REDISENO), fin)],
  }];
  agregar(g, tarjetaGrafica('Renuncia en los primeros 6 meses', 'Ingresos con al menos 6 meses de historia'),
    (a) => barras(a, { categorias: procesos, series: sr, fmt: F.pct, fmtEje: F.pct0 }),
    [procesos, sr, F.pct, 'Proceso']);
}

function paginaDesempeno(cont) {
  const lista = filtrar(empleados);
  const ids = new Set(lista.map((e) => e.id_empleado));
  const todos = desempeno.filter((d) => ids.has(d.id_empleado));
  const anios = ['2023', '2024', '2025'];
  if (estado.anio === '2026') {
    cont.append(h('p', 'aviso', 'La evaluación de desempeño de 2026 cierra en diciembre: todavía no hay datos. Elige otro año o "2023 a nov-2026".'));
  }
  const sel = estado.anio === 'Todos' ? todos : todos.filter((d) => d.anio === estado.anio);
  const pctCap = (arr) => (arr.length ? arr.filter((d) => d.objetivos_capturados === 'Sí').length / arr.length : null);
  const t = h('div', 'tarjetas');
  cont.append(t);
  tarjetas(t, [
    { etiqueta: 'Evaluaciones', valor: F.entero(sel.length), nota: estado.anio === 'Todos' ? '2023 a 2025' : `año ${estado.anio}` },
    { etiqueta: 'Objetivos capturados', valor: F.pct(pctCap(sel)) },
    { etiqueta: 'Calificación promedio', valor: F.dec2(promedio(sel.map((d) => +d.calificacion))), nota: 'de 1 a 5' },
    { etiqueta: 'Alto desempeño (4 y 5)', valor: F.pct(sel.length ? sel.filter((d) => +d.calificacion >= 4).length / sel.length : null) },
  ]);
  const g = h('div', 'rejilla-paneles');
  cont.append(g);
  const resaltar = anios.indexOf(estado.anio);

  const sc = [{ nombre: 'Objetivos capturados', color: COLOR.serie1, valores: anios.map((a) => pctCap(todos.filter((d) => d.anio === a))) }];
  agregar(g, tarjetaGrafica('Captura de objetivos por año', 'En 2025 hubo una campaña para que todos capturaran sus objetivos'),
    (a) => barras(a, { categorias: anios, series: sc, fmt: F.pct, fmtEje: F.pct0, resaltar: resaltar >= 0 ? resaltar : null }),
    [anios, sc, F.pct, 'Año']);

  const etiquetas = ['No cumple', 'Cumple parcialmente', 'Cumple', 'Supera', 'Sobresaliente'];
  const sd = [{ nombre: 'Evaluaciones', color: COLOR.serie1, valores: [1, 2, 3, 4, 5].map((c) => sel.filter((d) => +d.calificacion === c).length) }];
  agregar(g, tarjetaGrafica('Distribución de calificaciones', null),
    (a) => barras(a, { categorias: etiquetas, series: sd, fmt: F.entero, horizontal: true }),
    [etiquetas, sd, F.entero, 'Calificación']);

  const base = desempeno.filter((d) => { const e = EMP[d.id_empleado]; return (estado.area === 'Todas' || e.area === estado.area); });
  const filasSede = estado.sede === 'Todas' ? SEDES : [estado.sede];
  const tm = tarjetaGrafica('Captura de objetivos por sede y año', 'La campaña de 2025 subió la captura en todas las sedes', { ancho: true });
  g.append(tm.c);
  const valores = filasSede.map((s) => anios.map((a) => { const x = base.filter((d) => d.anio === a && EMP[d.id_empleado].sede === s); return x.length >= 8 ? pctCap(x) : null; }));
  tareasGraficas.push(() => mapaCalor(tm.area, { filas: filasSede, columnas: anios, valores, fmt: F.pct0 }));
}

const PAGINAS = { resumen: paginaResumen, rotacion: paginaRotacion, onboarding: paginaOnboarding, desempeno: paginaDesempeno };

function dibujar() {
  history.replaceState(null, '', '#' + new URLSearchParams(estado).toString());
  for (const b of document.querySelectorAll('[role="tab"]')) b.setAttribute('aria-selected', String(b.dataset.pagina === estado.pagina));
  tareasGraficas = [];
  const cont = h('div');
  PAGINAS[estado.pagina](cont);
  contenido.replaceChildren(cont);
  tareasGraficas.forEach((f) => f());
}

let espera;
addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => tareasGraficas.forEach((f) => f()), 150); });
document.getElementById('cargando')?.remove();
dibujar();

// Para validar contra SQL desde la consola
window.__pa = { empleados, MESES, headcount, rotacionAnual, renunciaTemprana, desempeno };
