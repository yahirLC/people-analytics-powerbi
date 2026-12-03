// Genera el dataset ficticio de RH de "Grupo Alimentos del Golfo" (empresa inventada).
// Simula mes a mes, de ene-2023 a nov-2026, altas, bajas, contratos, desempeño y onboarding.
// Es reproducible: con la misma semilla siempre salen los mismos datos.
//
// Uso:  node scripts/generar_datos.mjs

import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const SALIDA = join(RAIZ, 'data');
const SEMILLA = 20261203;
const INICIO = new Date(Date.UTC(2023, 0, 1));
const CORTE = new Date(Date.UTC(2026, 10, 30)); // fecha de corte del dataset
const REDISENO_ONBOARDING = new Date(Date.UTC(2025, 6, 1)); // jul-2025

// ---------- utilidades ----------
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEMILLA);
const wpick = (items) => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rnd() * total;
  for (const [v, w] of items) if ((r -= w) < 0) return v;
  return items.at(-1)[0];
};
const normal = (m, sd) => {
  let u = 0;
  while (!u) u = rnd();
  return m + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
};
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const DIA = 86400000;
const addDays = (d, n) => new Date(d.getTime() + n * DIA);
const fmt = (d) => (d ? d.toISOString().slice(0, 10) : '');
const mesesEntre = (a, b) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
const finDeMes = (y, m) => new Date(Date.UTC(y, m + 1, 0));
const diaEnMes = (y, m, desde = 1) => {
  const ultimo = finDeMes(y, m).getUTCDate();
  return new Date(Date.UTC(y, m, desde + Math.floor(rnd() * (ultimo - desde + 1))));
};

// ---------- catálogos ----------
const SEDES = [
  { id_sede: 'S01', sede: 'Veracruz', estado: 'Veracruz', tipo: 'Planta', base: 380, crecimiento: 0.02 },
  { id_sede: 'S02', sede: 'Monterrey', estado: 'Nuevo León', tipo: 'Planta', base: 230, crecimiento: 0.08 },
  { id_sede: 'S03', sede: 'Querétaro', estado: 'Querétaro', tipo: 'Centro de distribución', base: 150, crecimiento: 0.05 },
  { id_sede: 'S04', sede: 'Ciudad de México', estado: 'Ciudad de México', tipo: 'Corporativo', base: 190, crecimiento: 0.0 },
];

const NIVELES = ['Operativo', 'Técnico', 'Analista', 'Supervisor', 'Gerente'];
const AREAS = {
  'Operaciones': ['Operador de producción', 'Técnico de proceso', 'Analista de producción', 'Supervisor de turno', 'Gerente de planta'],
  'Mantenimiento': ['Ayudante de mantenimiento', 'Técnico de mantenimiento', 'Planeador de mantenimiento', 'Supervisor de mantenimiento', 'Gerente de mantenimiento'],
  'Calidad': ['Inspector de calidad', 'Técnico de laboratorio', 'Analista de calidad', 'Supervisor de calidad', 'Gerente de calidad'],
  'Logística': ['Almacenista', 'Montacarguista', 'Analista de inventarios', 'Supervisor de almacén', 'Gerente de logística'],
  'Recursos Humanos': ['Auxiliar de RH', 'Técnico de nómina', 'Analista de RH', 'Coordinador de RH', 'Gerente de RH'],
  'Finanzas': ['Auxiliar contable', 'Técnico de cuentas por pagar', 'Analista financiero', 'Coordinador de contabilidad', 'Gerente de finanzas'],
  'TI': ['Auxiliar de soporte', 'Técnico de soporte', 'Analista de sistemas', 'Coordinador de TI', 'Gerente de TI'],
  'Comercial': ['Auxiliar comercial', 'Representante de ventas', 'Analista comercial', 'Coordinador de ventas', 'Gerente comercial'],
};
const AREAS_OFICINA = new Set(['Recursos Humanos', 'Finanzas', 'TI', 'Comercial']);
const PESO_AREA = {
  'Planta': [['Operaciones', 50], ['Mantenimiento', 15], ['Calidad', 10], ['Logística', 10], ['Recursos Humanos', 5], ['Finanzas', 3], ['TI', 3], ['Comercial', 4]],
  'Centro de distribución': [['Logística', 60], ['Operaciones', 10], ['Mantenimiento', 8], ['Calidad', 5], ['Recursos Humanos', 6], ['Finanzas', 4], ['TI', 3], ['Comercial', 4]],
  'Corporativo': [['Comercial', 30], ['Recursos Humanos', 20], ['Finanzas', 20], ['TI', 20], ['Logística', 5], ['Calidad', 5]],
};
const PESO_NIVEL_PLANTA = [['Operativo', 58], ['Técnico', 18], ['Analista', 13], ['Supervisor', 8], ['Gerente', 3]];
const PESO_NIVEL_OFICINA = [['Operativo', 15], ['Técnico', 15], ['Analista', 48], ['Supervisor', 15], ['Gerente', 7]];
const BANDA = { // salario mensual bruto en MXN
  'Operativo': [9500, 13500], 'Técnico': [13000, 19000], 'Analista': [18000, 28000],
  'Supervisor': [26000, 40000], 'Gerente': [55000, 90000],
};

const puestos = [];
for (const [area, nombres] of Object.entries(AREAS)) {
  nombres.forEach((puesto, i) => {
    const nivel = NIVELES[i];
    const f = area === 'TI' ? 1.1 : 1;
    const [min, max] = BANDA[nivel].map((x) => Math.round((x * f) / 100) * 100);
    puestos.push({ id_puesto: `P${String(puestos.length + 1).padStart(2, '0')}`, puesto, area, nivel, salario_min: min, salario_max: max });
  });
}
const buscarPuesto = (area, nivel) => puestos.find((p) => p.area === area && p.nivel === nivel);

// ---------- empleados ----------
const empleados = [];
let consecutivo = 0;

function nuevoEmpleado(sede, fechaIngreso, contratoTemporalPosible) {
  const area = wpick(PESO_AREA[sede.tipo]);
  const nivel = wpick(AREAS_OFICINA.has(area) ? PESO_NIVEL_OFICINA : PESO_NIVEL_PLANTA);
  const p = buscarPuesto(area, nivel);
  const edadIngreso = Math.round(clamp(
    nivel === 'Gerente' ? normal(41, 6) : nivel === 'Operativo' ? normal(27, 6) : normal(31, 6), 18, 60));
  const nacimiento = addDays(fechaIngreso, -Math.round(edadIngreso * 365.25 + rnd() * 360));
  const pctMujeres = !AREAS_OFICINA.has(area) && (nivel === 'Operativo' || nivel === 'Técnico') ? 0.22 : 0.5;
  // Monterrey paga por debajo del mercado en Operaciones: compa-ratio promedio más bajo.
  const crMedio = sede.sede === 'Monterrey' && area === 'Operaciones' ? 0.93 : 1.0;
  const compa = clamp(normal(crMedio, 0.08), 0.8, 1.2);
  const medio = (p.salario_min + p.salario_max) / 2;
  const escolaridad = wpick({
    'Operativo': [['Secundaria', 35], ['Bachillerato', 50], ['Carrera técnica', 15]],
    'Técnico': [['Bachillerato', 20], ['Carrera técnica', 60], ['Licenciatura', 20]],
    'Analista': [['Licenciatura', 85], ['Posgrado', 15]],
    'Supervisor': [['Carrera técnica', 20], ['Licenciatura', 70], ['Posgrado', 10]],
    'Gerente': [['Licenciatura', 50], ['Posgrado', 50]],
  }[nivel]);
  const temporal = contratoTemporalPosible && (nivel === 'Operativo' || nivel === 'Técnico') && rnd() < 0.3;
  const e = {
    id_empleado: `E${String(++consecutivo).padStart(5, '0')}`,
    id_puesto: p.id_puesto,
    id_sede: sede.id_sede,
    genero: rnd() < pctMujeres ? 'Mujer' : 'Hombre',
    fecha_nacimiento: nacimiento,
    escolaridad,
    tipo_contrato_ingreso: temporal ? 'Temporal' : 'Indeterminado',
    modalidad: sede.tipo === 'Corporativo' && AREAS_OFICINA.has(area) && rnd() < 0.7 ? 'Híbrido' : 'Presencial',
    salario_mensual: Math.round((medio * compa) / 50) * 50,
    fecha_ingreso: fechaIngreso,
    fecha_baja: null,
    tipo_baja: '',
    motivo_baja: '',
    // atributos internos de la simulación (no se exportan)
    _sede: sede, _area: area, _nivel: nivel, _compa: compa,
    _desempeno: wpick([[1, 4], [2, 12], [3, 50], [4, 26], [5, 8]]),
  };
  empleados.push(e);
  return e;
}

// Plantilla inicial al 1-ene-2023, con antigüedades de 0 a ~20 años.
for (const s of SEDES) {
  for (let i = 0; i < s.base; i++) {
    const anios = Math.pow(rnd(), 1.8) * 20;
    nuevoEmpleado(s, addDays(INICIO, -Math.max(15, Math.round(anios * 365))), false);
  }
}

function darBaja(e, fecha, tipo, motivo) {
  e.fecha_baja = fecha <= e.fecha_ingreso ? addDays(e.fecha_ingreso, 1) : fecha;
  e.tipo_baja = tipo;
  e.motivo_baja = motivo;
}

function motivoVoluntario(e) {
  return wpick([
    ['Mejor oferta salarial', e._compa < 0.92 ? 70 : 30],
    ['Desarrollo profesional', e._nivel === 'Analista' ? 30 : 18],
    ['Cambio de residencia', 10],
    ['Horario o turnos', e._nivel === 'Operativo' ? 25 : 6],
    ['Clima laboral o liderazgo', 12],
    ['Motivos personales', 9],
  ]);
}

// ---------- simulación mensual ----------
const BASE_VOL = { 'Operativo': 0.0135, 'Técnico': 0.009, 'Analista': 0.009, 'Supervisor': 0.0055, 'Gerente': 0.0035 };
const BASE_INV = 0.0025;
const activos = () => empleados.filter((e) => !e.fecha_baja);

for (let y = 2023, m = 0; new Date(Date.UTC(y, m, 1)) <= CORTE; m === 11 ? (y++, (m = 0)) : m++) {
  const inicioMes = new Date(Date.UTC(y, m, 1));
  const fin = finDeMes(y, m) > CORTE ? CORTE : finDeMes(y, m);
  const aniosTranscurridos = mesesEntre(INICIO, inicioMes) / 12;

  // 1) Bajas del mes
  for (const e of activos()) {
    if (e.fecha_ingreso >= inicioMes) continue;
    const meses = mesesEntre(e.fecha_ingreso, inicioMes);

    // Fin de contrato temporal a los 6 meses
    if (e.tipo_contrato_ingreso === 'Temporal' && meses === 6) {
      if (rnd() < 0.25) { darBaja(e, diaEnMes(y, m), 'Involuntaria', 'Fin de contrato'); continue; }
    }

    let hv = BASE_VOL[e._nivel];
    if (meses < 12) hv *= inicioMes < REDISENO_ONBOARDING ? 2.8 : 1.3; // el rediseño del onboarding baja la rotación temprana
    else if (meses > 36) hv *= 0.6;
    if (e._compa < 0.92) hv *= 1.6;
    if (e._sede.sede === 'Monterrey') hv *= e._area === 'Operaciones' ? 1.5 : 1.15;
    const edad = (inicioMes - e.fecha_nacimiento) / (365.25 * DIA);
    if (edad < 25) hv *= 1.3;
    if (e._desempeno === 5) hv *= 1.25; // los mejores también reciben ofertas

    let hi = BASE_INV;
    if (e._desempeno <= 2) hi *= e._desempeno === 1 ? 5 : 2.5;

    const r = rnd();
    if (r < hv) darBaja(e, diaEnMes(y, m), 'Voluntaria', motivoVoluntario(e));
    else if (r < hv + hi) darBaja(e, diaEnMes(y, m), 'Involuntaria', e._desempeno <= 2 && rnd() < 0.7 ? 'Bajo desempeño' : 'Faltas o disciplina');
  }

  // Reestructura del área Comercial en el corporativo (mar-2024)
  if (y === 2024 && m === 2) {
    const afectados = activos().filter((e) => e._sede.sede === 'Ciudad de México' && e._area === 'Comercial' && e._nivel !== 'Gerente');
    afectados.sort(() => rnd() - 0.5).slice(0, 14).forEach((e) => darBaja(e, new Date(Date.UTC(2024, 2, 15)), 'Involuntaria', 'Reestructura'));
  }

  // 2) Altas del mes para llegar a la plantilla objetivo de cada sede
  for (const s of SEDES) {
    let objetivo = s.base * (1 + s.crecimiento * aniosTranscurridos);
    if (s.sede === 'Ciudad de México' && inicioMes >= new Date(Date.UTC(2024, 2, 1))) objetivo -= 14;
    const actuales = activos().filter((e) => e._sede === s && e.fecha_ingreso <= fin).length;
    const temporada = m <= 2 ? 1.1 : 1; // más contrataciones en el primer trimestre
    const altas = Math.max(0, Math.round((objetivo - actuales) * temporada + normal(0, 1.5)));
    for (let i = 0; i < altas; i++) nuevoEmpleado(s, diaEnMes(y, m, 1), true);
  }
}

// ---------- onboarding (solo ingresos desde 2023) ----------
const onboarding = [];
for (const e of empleados.filter((x) => x.fecha_ingreso >= INICIO)) {
  const despues = e.fecha_ingreso >= REDISENO_ONBOARDING;
  const diasSistemas = Math.round(clamp(despues ? normal(3, 1.2) : normal(9, 3), 1, 25));
  const diasInduccion = Math.round(clamp(despues ? normal(13, 6) : normal(25, 8), 3, 60));
  const fechaFin = addDays(e.fecha_ingreso, diasInduccion);
  const incompleto = (e.fecha_baja && e.fecha_baja < fechaFin) || fechaFin > CORTE;
  const encuesta = incompleto ? '' : wpick(despues
    ? [[2, 4], [3, 14], [4, 47], [5, 35]]
    : [[1, 5], [2, 14], [3, 38], [4, 33], [5, 10]]);
  onboarding.push({
    id_empleado: e.id_empleado,
    proceso: despues ? 'Nuevo (desde jul-2025)' : 'Anterior',
    dias_alta_sistemas: diasSistemas,
    dias_induccion: incompleto ? '' : diasInduccion,
    estado: incompleto ? (fechaFin > CORTE && !e.fecha_baja ? 'En curso' : 'Baja antes de terminar') : 'Completado',
    completado_en_30_dias: !incompleto && diasInduccion <= 30 ? 'Sí' : 'No',
    calificacion_encuesta: encuesta,
  });
}

// ---------- desempeño anual (2023-2025) ----------
const CAPTURA = { 2023: 0.38, 2024: 0.47, 2025: 0.84 }; // en 2025 hubo campaña para capturar objetivos
const desempeno = [];
for (const anio of [2023, 2024, 2025]) {
  const corte = new Date(Date.UTC(anio, 9, 1)); // activo al 1-oct
  const ingresoMax = new Date(Date.UTC(anio, 6, 1)); // con ingreso antes del 1-jul
  for (const e of empleados) {
    if (e.fecha_ingreso > ingresoMax || (e.fecha_baja && e.fecha_baja < corte)) continue;
    const cal = clamp(e._desempeno + (rnd() < 0.25 ? (rnd() < 0.5 ? -1 : 1) : 0), 1, 5);
    const captura = rnd() < CAPTURA[anio] + (e._nivel === 'Gerente' || e._nivel === 'Supervisor' ? 0.08 : 0);
    desempeno.push({
      id_empleado: e.id_empleado,
      anio,
      objetivos_capturados: captura ? 'Sí' : 'No',
      calificacion: cal,
      etiqueta: ['', 'No cumple', 'Cumple parcialmente', 'Cumple', 'Supera', 'Sobresaliente'][cal],
    });
  }
}

// ---------- seguridad (RLS dinámica) ----------
const seguridad = [
  { correo: 'direccion.rh@alimentosdelgolfo.example', sede: 'Todas' },
  { correo: 'rh.veracruz@alimentosdelgolfo.example', sede: 'Veracruz' },
  { correo: 'rh.monterrey@alimentosdelgolfo.example', sede: 'Monterrey' },
  { correo: 'rh.queretaro@alimentosdelgolfo.example', sede: 'Querétaro' },
  { correo: 'rh.cdmx@alimentosdelgolfo.example', sede: 'Ciudad de México' },
];

// ---------- exportar ----------
function aCsv(filas, columnas) {
  const esc = (v) => {
    const s = v instanceof Date ? fmt(v) : v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [columnas.join(','), ...filas.map((f) => columnas.map((c) => esc(f[c])).join(','))].join('\r\n') + '\r\n';
}
mkdirSync(SALIDA, { recursive: true });
const guardar = (nombre, filas, columnas) => {
  writeFileSync(join(SALIDA, nombre), aCsv(filas, columnas));
  console.log(`${nombre}: ${filas.length} filas`);
};
guardar('empleados.csv', empleados, ['id_empleado', 'id_puesto', 'id_sede', 'genero', 'fecha_nacimiento', 'escolaridad', 'tipo_contrato_ingreso', 'modalidad', 'salario_mensual', 'fecha_ingreso', 'fecha_baja', 'tipo_baja', 'motivo_baja']);
guardar('puestos.csv', puestos, ['id_puesto', 'puesto', 'area', 'nivel', 'salario_min', 'salario_max']);
guardar('sedes.csv', SEDES, ['id_sede', 'sede', 'estado', 'tipo']);
guardar('onboarding.csv', onboarding, ['id_empleado', 'proceso', 'dias_alta_sistemas', 'dias_induccion', 'estado', 'completado_en_30_dias', 'calificacion_encuesta']);
guardar('desempeno.csv', desempeno, ['id_empleado', 'anio', 'objetivos_capturados', 'calificacion', 'etiqueta']);
guardar('seguridad.csv', seguridad, ['correo', 'sede']);
console.log(`Activos al ${fmt(CORTE)}: ${activos().length}`);
