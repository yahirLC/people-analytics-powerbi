// Ajustes visuales del reporte de Power BI (formato PBIP) aplicados sobre los visual.json.
// Es idempotente: se puede ejecutar varias veces. Uso:  node scripts/ajustar_reporte.mjs
// Cierra Power BI Desktop antes de ejecutarlo y vuelve a abrir el .pbip después.

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGINAS = join(RAIZ, 'powerbi', 'people-analytics.Report', 'definition', 'pages');

const lit = (v) => ({ expr: { Literal: { Value: String(v) } } });
const txt = (s) => lit(`'${s}'`);
const num = (n) => lit(`${n}D`);
const bool = (b) => lit(b ? 'true' : 'false');

const PAG = { resumen: '7a02e284586c466680a0', rotacion: 'ae7b31f614f843a08558', onboarding: 'c33ce7ca27424f15adc6', desempeno: '086d10246f894d48b914' };

// Visuales por página: se identifican por el prefijo de su carpeta (6 caracteres)
function visuales(pagina) {
  const dir = join(PAGINAS, PAG[pagina], 'visuals');
  const mapa = {};
  for (const id of readdirSync(dir)) mapa[id.slice(0, 6)] = join(dir, id, 'visual.json');
  return mapa;
}
const leer = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));
const guardar = (ruta, j) => writeFileSync(ruta, JSON.stringify(j, null, 2));

function proyecciones(v) {
  return Object.values(v.visual.query.queryState).flatMap((r) => r.projections);
}
const propiedad = (p) => p.field.Column?.Property ?? p.field.Measure?.Property;

function objeto(v, nombre, props) {
  v.visual.objects ??= {};
  v.visual.objects[nombre] = [{ properties: props }];
}
function contenedor(v, nombre, props) {
  v.visual.visualContainerObjects ??= {};
  const actual = v.visual.visualContainerObjects[nombre]?.[0]?.properties ?? {};
  v.visual.visualContainerObjects[nombre] = [{ properties: { ...actual, ...props } }];
}
function renombrar(v, propiedadOrigen, nuevo) {
  for (const p of proyecciones(v)) if (propiedad(p) === propiedadOrigen) p.displayName = nuevo;
}
function posicion(v, x, y, w, h) {
  Object.assign(v.position, { x, y, width: w, height: h });
}

const NOMBRE_SLICER = { 'Año': 'Año', anio: 'Año', sede: 'Sede', area: 'Área', 'Area': 'Área' };

function comun(pagina) {
  for (const ruta of Object.values(visuales(pagina))) {
    const v = leer(ruta);
    const tipo = v.visual?.visualType;
    if (!tipo) continue; // cuadros de texto
    if (tipo === 'slicer') {
      for (const p of proyecciones(v)) {
        const n = NOMBRE_SLICER[propiedad(p)];
        if (n) p.displayName = n;
      }
    } else if (tipo !== 'card') {
      contenedor(v, 'subTitle', { show: bool(false) });
    }
    guardar(ruta, v);
  }
}

function tarjetas(pagina, nombres) {
  for (const ruta of Object.values(visuales(pagina))) {
    const v = leer(ruta);
    if (v.visual?.visualType !== 'card') continue;
    for (const [origen, nuevo] of Object.entries(nombres)) renombrar(v, origen, nuevo);
    objeto(v, 'categoryLabels', { fontSize: num(10) });
    objeto(v, 'labels', { fontSize: num(24) });
    guardar(ruta, v);
  }
}

function etiquetasDatos(v, { fontSize = 10, unidades } = {}) {
  const props = { show: bool(true), fontSize: num(fontSize) };
  if (unidades) props.labelDisplayUnits = num(unidades);
  objeto(v, 'labels', props);
}

// Degradado de azul en las celdas de una matriz (el total no se pinta)
const CON_DEGRADADO = process.env.CON_DEGRADADO === '1';
function degradado(v, medida) {
  if (!CON_DEGRADADO) {
    objeto(v, 'values', { fontSize: num(10) });
    objeto(v, 'columnHeaders', { fontSize: num(10) });
    objeto(v, 'rowHeaders', { fontSize: num(10) });
    objeto(v, 'grid', { rowPadding: num(1) });
    return;
  }
  objeto(v, 'values', {
    backColor: {
      solid: {
        color: {
          expr: {
            FillRule: {
              Input: { Measure: { Expression: { SourceRef: { Entity: 'Medidas' } }, Property: medida } },
              FillRule: {
                linearGradient2: {
                  min: { color: lit("'#EAF2FB'") },
                  max: { color: lit("'#6FA8DC'") },
                  nullColoringStrategy: { strategy: lit("'noColor'") },
                },
              },
            },
          },
        },
      },
    },
    fontSize: num(10),
  });
  v.visual.objects.values[0].selector = { data: [{ dataViewWildcard: { matchingOption: 1 } }], metadata: `Medidas.${medida}` };
  objeto(v, 'columnHeaders', { fontSize: num(10) });
  objeto(v, 'rowHeaders', { fontSize: num(10) });
}

function titulo(v, texto) { contenedor(v, 'title', { show: bool(true), text: txt(texto) }); }

// ---------------- Resumen ----------------
comun('resumen');
tarjetas('resumen', { 'Rotación anualizada %': 'Rotación anualizada', 'Rotación voluntaria anualizada %': 'Rotación voluntaria', 'Antigüedad promedio (años)': 'Antigüedad (años)' });
{
  const r = visuales('resumen');
  // Altas y bajas: 47 meses × 2 columnas es ilegible; con líneas se lee la tendencia
  let v = leer(r.ebc0f2);
  v.visual.visualType = 'lineChart';
  titulo(v, 'Altas y bajas por mes');
  objeto(v, 'legend', { show: bool(true), position: txt('Bottom'), fontSize: num(10) });
  objeto(v, 'lineStyles', { lineChartType: txt('straight') });
  guardar(r.ebc0f2, v);
  v = leer(r['6f98fc']);
  objeto(v, 'lineStyles', { lineChartType: txt('straight') });
  guardar(r['6f98fc'], v);
  v = leer(r.e16a03);
  etiquetasDatos(v);
  guardar(r.e16a03, v);
}

// ---------------- Rotación ----------------
comun('rotacion');
{
  const r = visuales('rotacion');
  // Matriz: 8 áreas en filas y 4 sedes en columnas (antes 8 columnas se salían del cuadro)
  let v = leer(r.e4adc5);
  const q = v.visual.query.queryState;
  if (q.Rows.projections.some((p) => propiedad(p) === 'sede')) [q.Rows, q.Columns] = [q.Columns, q.Rows];
  renombrar(v, 'area', 'Área');
  renombrar(v, 'sede', 'Sede');
  renombrar(v, 'Rotación anualizada %', 'Rotación anualizada');
  titulo(v, 'Rotación anualizada por área y sede');
  degradado(v, 'Rotación anualizada %');
  posicion(v, 20, 78, 612, 296);
  guardar(r.e4adc5, v);

  v = leer(r['26576e']);
  etiquetasDatos(v);
  titulo(v, 'Motivos de baja voluntaria');
  posicion(v, 646, 78, 614, 296);
  guardar(r['26576e'], v);

  v = leer(r.fcc212);
  etiquetasDatos(v);
  posicion(v, 20, 386, 300, 242);
  guardar(r.fcc212, v);

  v = leer(r['49bbc7']);
  etiquetasDatos(v);
  posicion(v, 332, 386, 300, 242);
  guardar(r['49bbc7'], v);

  // La dona recortaba sus etiquetas ("219 (27...)"): dos barras con etiqueta se leen mejor
  v = leer(r['150544']);
  v.visual.visualType = 'clusteredBarChart';
  delete v.visual.objects;
  etiquetasDatos(v);
  titulo(v, 'Bajas por tipo');
  posicion(v, 644, 386, 220, 242);
  guardar(r['150544'], v);

  v = leer(r['6dc7bb']);
  objeto(v, 'legend', { show: bool(true), position: txt('Bottom'), fontSize: num(9) });
  objeto(v, 'lineStyles', { lineChartType: txt('straight') });
  titulo(v, 'Rotación voluntaria anual por sede');
  posicion(v, 876, 386, 384, 242);
  guardar(r['6dc7bb'], v);

  v = leer(r['638ff3']);
  posicion(v, 20, 636, 1240, 68);
  guardar(r['638ff3'], v);
}

// ---------------- Onboarding ----------------
comun('onboarding');
tarjetas('onboarding', {
  'Días promedio alta en sistemas': 'Días alta en sistemas',
  'Días promedio de inducción': 'Días de inducción',
  '% Inducción completada en 30 días': '% Inducción en 30 días',
  'Encuesta de onboarding (1-5)': 'Encuesta (1 a 5)',
});
{
  const r = visuales('onboarding');
  for (const id of ['0a0c54', '2ff783']) {
    const v = leer(r[id]);
    etiquetasDatos(v);
    guardar(r[id], v);
  }
  const v = leer(r.b23606);
  objeto(v, 'lineStyles', { lineChartType: txt('straight') });
  guardar(r.b23606, v);
}

// ---------------- Desempeño ----------------
comun('desempeno');
for (const ruta of Object.values(visuales('desempeno'))) {
  const c = leer(ruta);
  if (c.visual?.visualType === 'card') { c.position.height = 104; guardar(ruta, c); }
}
{
  const r = visuales('desempeno');
  let v = leer(r.b904a7);
  etiquetasDatos(v);
  guardar(r.b904a7, v);

  v = leer(r['22d84b']);
  etiquetasDatos(v, { unidades: 1 }); // 1D = sin unidades: muestra 1,221 y no "1 mil"
  objeto(v, 'valueAxis', { labelDisplayUnits: num(1) });
  posicion(v, 646, 188, 614, 228);
  guardar(r['22d84b'], v);
  v = leer(r.b904a7);
  posicion(v, 20, 188, 612, 228);
  guardar(r.b904a7, v);

  v = leer(r['19d3ce']);
  const q = v.visual.query.queryState;
  renombrar(v, 'anio', 'Año');
  renombrar(v, 'area', 'Área');
  renombrar(v, '% Objetivos capturados', '% Objetivos capturados');
  degradado(v, '% Objetivos capturados');
  posicion(v, 20, 428, 612, 276);
  guardar(r['19d3ce'], v);
  void q;

  v = leer(r.a094a2);
  etiquetasDatos(v);
  posicion(v, 646, 428, 614, 276);
  guardar(r.a094a2, v);
}
console.log('Reporte ajustado.');
