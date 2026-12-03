// Gráficas SVG sin dependencias: líneas, barras, mapa de calor, tarjetas y tabla de datos.
// Todo el texto que viene de los datos se inserta con textContent.

const NS = 'http://www.w3.org/2000/svg';

export const formato = {
  entero: (n) => (n == null || !isFinite(n) ? '–' : Math.round(n).toLocaleString('es-MX')),
  pct: (n) => (n == null || !isFinite(n) ? '–' : (n * 100).toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'),
  pct0: (n) => (n == null || !isFinite(n) ? '–' : Math.round(n * 100) + '%'),
  dec1: (n) => (n == null || !isFinite(n) ? '–' : n.toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 })),
  dec2: (n) => (n == null || !isFinite(n) ? '–' : n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
};

// Rampa secuencial azul (100 → 700)
export const RAMPA = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e'];

function el(tag, attrs = {}, padre) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    // los atributos SVG no aceptan var(); los colores de tema van como estilo
    if ((k === "fill" || k === "stroke") && String(v).startsWith("var(")) e.style[k] = v;
    else e.setAttribute(k, v);
  }
  if (padre) padre.appendChild(e);
  return e;
}
function texto(padre, x, y, contenido, clase, ancla = 'start') {
  const t = el('text', { x, y, class: clase, 'text-anchor': ancla }, padre);
  t.textContent = contenido;
  return t;
}
const lienzo = document.createElement('canvas').getContext('2d');
export function medir(s, px = 12) {
  lienzo.font = `${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  return lienzo.measureText(String(s)).width;
}
function html(tag, clase, contenido) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (contenido != null) e.textContent = contenido;
  return e;
}

function escala(lo, hi, desdeCero) {
  if (desdeCero) lo = Math.min(0, lo);
  const crudo = (hi - lo) / 4 || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(crudo)));
  const paso = [1, 2, 2.5, 5, 10].find((s) => s * mag >= crudo) * mag;
  const min = desdeCero ? 0 : Math.floor(lo / paso) * paso;
  let max = Math.ceil(hi / paso) * paso;
  if (max <= min) max = min + paso;
  const marcas = [];
  for (let v = min; v <= max + paso / 2; v += paso) marcas.push(+v.toFixed(10));
  return { min, max, marcas };
}

// ---------- tooltip ----------
const tip = document.getElementById('tooltip');
export function mostrarTooltip(titulo, filas, cx, cy) {
  tip.replaceChildren();
  tip.appendChild(html('div', 'tip-titulo', titulo));
  for (const f of filas) {
    const fila = html('div', 'tip-fila');
    const llave = html('span', f.tipo === 'barra' ? 'llave-barra' : 'llave-linea');
    llave.style.background = f.color;
    fila.append(llave, html('strong', null, f.valor), html('span', 'tip-nombre', f.nombre));
    tip.appendChild(fila);
  }
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  let x = cx + 14, y = cy + 14;
  if (x + r.width > innerWidth - 8) x = cx - r.width - 14;
  if (y + r.height > innerHeight - 8) y = cy - r.height - 14;
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}
export const ocultarTooltip = () => { tip.hidden = true; };

function leyenda(series, tipo) {
  const l = html('div', 'leyenda');
  for (const s of series) {
    const item = html('span', 'leyenda-item');
    const llave = html('span', tipo === 'barra' ? 'llave-barra' : 'llave-linea');
    llave.style.background = s.color;
    item.append(llave, document.createTextNode(s.nombre));
    l.appendChild(item);
  }
  return l;
}

// ---------- tabla de datos (vista accesible de cada gráfica) ----------
export function tablaDatos(categorias, series, fmt, encabezado = '') {
  const d = html('details', 'ver-datos');
  d.appendChild(html('summary', null, 'Ver datos'));
  const t = html('table');
  const thead = t.createTHead().insertRow();
  thead.appendChild(html('th', null, encabezado));
  series.forEach((s) => thead.appendChild(html('th', null, s.nombre)));
  const tb = t.createTBody();
  categorias.forEach((c, i) => {
    const r = tb.insertRow();
    r.appendChild(html('th', null, c));
    series.forEach((s) => r.appendChild(html('td', null, fmt(s.valores[i]))));
  });
  d.appendChild(t);
  return d;
}

// ---------- gráfica de líneas ----------
// o: { etiquetas, titulosTooltip?, series:[{nombre,color,valores}], fmt, fmtEje, alto, desdeCero, marca:{indice,texto} }
export function lineas(host, o) {
  host.replaceChildren();
  const multi = o.series.length > 1;
  if (multi) host.appendChild(leyenda(o.series, 'linea'));
  const W = Math.max(280, host.clientWidth), H = o.alto || 240;
  const vals = o.series.flatMap((s) => s.valores).filter((v) => v != null && isFinite(v));
  if (!vals.length) { host.appendChild(html('p', 'vacio', 'Sin datos para estos filtros.')); return; }
  const { min, max, marcas } = escala(Math.min(...vals), Math.max(...vals), o.desdeCero !== false);
  const fmtEje = o.fmtEje || o.fmt;
  const n = o.etiquetas.length;

  // etiquetas directas al final de cada línea (solo si no chocan)
  const m = { t: 14, b: 26, l: Math.max(...marcas.map((v) => medir(fmtEje(v)))) + 10, r: 10 };
  const ultimos = o.series.map((s) => { for (let i = n - 1; i >= 0; i--) if (s.valores[i] != null) return i; return -1; });
  let directas = multi && o.series.length <= 4;
  if (directas) m.r = Math.max(...o.series.map((s) => medir(s.nombre))) + 14;
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const X = (i) => m.l + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
  const Y = (v) => m.t + ih - ((v - min) / (max - min)) * ih;
  if (directas) {
    const ys = o.series.map((s, k) => (ultimos[k] >= 0 ? Y(s.valores[ultimos[k]]) : null)).filter((y) => y != null).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] < 13) directas = false;
  }

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.titulo || '', tabindex: 0 });
  host.appendChild(svg);
  for (const v of marcas) {
    el('line', { x1: m.l, x2: m.l + iw, y1: Y(v), y2: Y(v), class: v === min ? 'base' : 'rejilla' }, svg);
    texto(svg, m.l - 6, Y(v) + 4, fmtEje(v), 'eje', 'end');
  }
  const cada = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 64))));
  o.etiquetas.forEach((l, i) => { if (i % cada === 0) texto(svg, X(i), H - 8, l, 'eje', n === 1 ? 'middle' : i === 0 ? 'start' : 'middle'); });

  if (o.marca && o.marca.indice >= 0 && o.marca.indice < n) {
    const x = X(o.marca.indice);
    el('line', { x1: x, x2: x, y1: m.t, y2: m.t + ih, class: 'marca' }, svg);
    texto(svg, x + 4, m.t + 10, o.marca.texto, 'eje marca-texto');
  }

  o.series.forEach((s, k) => {
    let d = '', abierto = false;
    s.valores.forEach((v, i) => {
      if (v == null || !isFinite(v)) { abierto = false; return; }
      d += `${abierto ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
      abierto = true;
    });
    el('path', { d, class: 'linea', stroke: s.color }, svg);
    if (ultimos[k] >= 0) {
      const v = s.valores[ultimos[k]];
      el('circle', { cx: X(ultimos[k]), cy: Y(v), r: 4, fill: s.color, class: 'punto' }, svg);
      if (directas) texto(svg, X(ultimos[k]) + 8, Y(v) + 4, s.nombre, 'etiqueta');
    }
  });

  // retícula de seguimiento + tooltip
  const cruz = el('line', { y1: m.t, y2: m.t + ih, class: 'cruz', visibility: 'hidden' }, svg);
  const puntos = o.series.map((s) => el('circle', { r: 4, fill: s.color, class: 'punto', visibility: 'hidden' }, svg));
  const capa = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' }, svg);
  let actual = -1;
  const mostrar = (i, cx, cy) => {
    actual = i;
    cruz.setAttribute('x1', X(i)); cruz.setAttribute('x2', X(i)); cruz.setAttribute('visibility', 'visible');
    o.series.forEach((s, k) => {
      const v = s.valores[i];
      if (v == null) { puntos[k].setAttribute('visibility', 'hidden'); return; }
      puntos[k].setAttribute('cx', X(i)); puntos[k].setAttribute('cy', Y(v)); puntos[k].setAttribute('visibility', 'visible');
    });
    const filas = o.series.map((s) => ({ color: s.color, nombre: s.nombre, valor: o.fmt(s.valores[i]) }));
    mostrarTooltip((o.titulosTooltip || o.etiquetas)[i], filas, cx, cy);
  };
  const ocultar = () => { cruz.setAttribute('visibility', 'hidden'); puntos.forEach((p) => p.setAttribute('visibility', 'hidden')); ocultarTooltip(); };
  capa.addEventListener('pointermove', (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) * W) / r.width;
    const i = n === 1 ? 0 : Math.min(n - 1, Math.max(0, Math.round(((px - m.l) * (n - 1)) / iw)));
    mostrar(i, ev.clientX, ev.clientY);
  });
  capa.addEventListener('pointerleave', ocultar);
  svg.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    ev.preventDefault();
    const i = Math.min(n - 1, Math.max(0, (actual < 0 ? n - 1 : actual) + (ev.key === 'ArrowRight' ? 1 : -1)));
    const r = svg.getBoundingClientRect();
    mostrar(i, r.left + (X(i) * r.width) / W, r.top + r.height / 3);
  });
  svg.addEventListener('blur', ocultar);
}

// ---------- barras (verticales u horizontales, agrupadas) ----------
// o: { categorias, series:[{nombre,color,valores}], fmt, fmtEje, horizontal, alto, resaltar }
export function barras(host, o) {
  host.replaceChildren();
  const k = o.series.length;
  if (k > 1) host.appendChild(leyenda(o.series, 'barra'));
  const n = o.categorias.length;
  const vals = o.series.flatMap((s) => s.valores).filter((v) => v != null && isFinite(v));
  if (!vals.length) { host.appendChild(html('p', 'vacio', 'Sin datos para estos filtros.')); return; }
  const { max, marcas } = escala(0, Math.max(...vals), true);
  const W = Math.max(280, host.clientWidth);
  const fmtEje = o.fmtEje || o.fmt;
  const GAP = 2;
  let svg;

  const atenuar = (i) => o.resaltar != null && o.resaltar !== i;
  const conectar = (forma, i, s) => {
    forma.setAttribute('tabindex', 0);
    forma.setAttribute('aria-label', `${o.categorias[i]}, ${s.nombre}: ${o.fmt(s.valores[i])}`);
    const ver = (cx, cy) => mostrarTooltip(o.categorias[i], o.series.map((x) => ({ tipo: 'barra', color: x.color, nombre: x.nombre, valor: o.fmt(x.valores[i]) })), cx, cy);
    forma.addEventListener('pointermove', (ev) => ver(ev.clientX, ev.clientY));
    forma.addEventListener('pointerleave', ocultarTooltip);
    forma.addEventListener('focus', () => { const r = forma.getBoundingClientRect(); ver(r.right, r.top); });
    forma.addEventListener('blur', ocultarTooltip);
  };

  if (o.horizontal) {
    const anchoCat = Math.min(170, Math.max(...o.categorias.map((c) => medir(c)))) + 12;
    const anchoVal = Math.max(...vals.map((v) => medir(o.fmt(v)))) + 10;
    const grosor = Math.min(24, k === 1 ? 20 : 16);
    const banda = k * grosor + (k - 1) * GAP + 14;
    const m = { t: 6, b: 6, l: anchoCat, r: anchoVal };
    const H = m.t + m.b + n * banda;
    const iw = W - m.l - m.r;
    const Xs = (v) => (v / max) * iw;
    svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.titulo || '' });
    host.appendChild(svg);
    el('line', { x1: m.l, x2: m.l, y1: m.t, y2: H - m.b, class: 'base' }, svg);
    o.categorias.forEach((c, i) => {
      const y0 = m.t + i * banda + 7;
      texto(svg, m.l - 8, y0 + (k * grosor + (k - 1) * GAP) / 2 + 4, c, 'eje-cat', 'end');
      o.series.forEach((s, j) => {
        const v = s.valores[i];
        if (v == null || !isFinite(v)) return;
        const w = Math.max(0, Xs(v)), y = y0 + j * (grosor + GAP), r = Math.min(4, w, grosor / 2);
        const x = m.l + 1;
        const p = el('path', {
          d: `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + grosor - r}Q${x + w},${y + grosor} ${x + w - r},${y + grosor}H${x}Z`,
          fill: s.color, class: 'barra' + (atenuar(i) ? ' atenuada' : ''),
        }, svg);
        conectar(p, i, s);
        texto(svg, x + w + 6, y + grosor / 2 + 4, o.fmt(v), 'valor');
      });
    });
    return;
  }

  const H0 = o.alto || 240;
  const anchoBanda = (W - 60) / n;
  const dosLineas = o.categorias.some((c) => medir(c) + 8 > anchoBanda);
  const H = H0 + (dosLineas ? 14 : 0);
  const m = { t: 18, b: dosLineas ? 40 : 26, l: Math.max(...marcas.map((v) => medir(fmtEje(v)))) + 10, r: 6 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const Y = (v) => m.t + ih - (v / max) * ih;
  const banda = iw / n;
  const grosor = Math.min(24, (banda * 0.72 - (k - 1) * GAP) / k);
  const grupo = k * grosor + (k - 1) * GAP;
  svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.titulo || '' });
  host.appendChild(svg);
  for (const v of marcas) {
    el('line', { x1: m.l, x2: m.l + iw, y1: Y(v), y2: Y(v), class: v === 0 ? 'base' : 'rejilla' }, svg);
    texto(svg, m.l - 6, Y(v) + 4, fmtEje(v), 'eje', 'end');
  }
  const cabe = (s) => medir(s) + 4 <= banda;
  const partir = (c) => {
    if (!dosLineas) return [c];
    const p = c.split(" ");
    let mejor = [c], peor = Infinity;
    for (let i = 1; i < p.length; i++) {
      const a = p.slice(0, i).join(" "), b = p.slice(i).join(" ");
      const w = Math.max(medir(a), medir(b));
      if (w < peor) { peor = w; mejor = [a, b]; }
    }
    return mejor;
  };
  const cada = Math.max(1, Math.ceil(Math.max(...o.categorias.map((c) => Math.max(...partir(c).map((x) => medir(x))) + 10)) / banda));
  o.categorias.forEach((c, i) => {
    const cx = m.l + banda * i + banda / 2;
    if (i % cada === 0) {
      const lineasCat = partir(c);
      lineasCat.forEach((l, j) => texto(svg, cx, H - 8 - (lineasCat.length - 1 - j) * 14, l, 'eje', 'middle'));
    }
    o.series.forEach((s, j) => {
      const v = s.valores[i];
      if (v == null || !isFinite(v)) return;
      const x = cx - grupo / 2 + j * (grosor + GAP), y = Y(v), h = m.t + ih - y, r = Math.min(4, h, grosor / 2);
      const p = el('path', {
        d: `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + grosor - r}Q${x + grosor},${y} ${x + grosor},${y + r}V${y + h}Z`,
        fill: s.color, class: 'barra' + (atenuar(i) ? ' atenuada' : ''),
      }, svg);
      conectar(p, i, s);
      const etiqueta = o.fmt(v);
      if ((k === 1 && cabe(etiqueta)) || (k > 1 && medir(etiqueta) + 4 <= banda / k)) {
        texto(svg, x + grosor / 2, y - 5, etiqueta, 'valor', 'middle');
      }
    });
  });
}

// ---------- mapa de calor (matriz con color de fondo) ----------
export function mapaCalor(host, { filas, columnas, valores, fmt, notaVacio }) {
  host.replaceChildren();
  const planos = valores.flat().filter((v) => v != null && isFinite(v));
  const lo = Math.min(...planos), hi = Math.max(...planos);
  const t = html('table', 'mapa');
  const h = t.createTHead().insertRow();
  h.appendChild(html('th'));
  columnas.forEach((c) => h.appendChild(html('th', null, c)));
  const tb = t.createTBody();
  filas.forEach((f, i) => {
    const r = tb.insertRow();
    r.appendChild(html('th', null, f));
    columnas.forEach((c, j) => {
      const v = valores[i][j];
      const td = html('td', null, v == null ? '–' : fmt(v));
      if (v != null && isFinite(v)) {
        const paso = hi > lo ? Math.round(((v - lo) / (hi - lo)) * (RAMPA.length - 1)) : 0;
        td.style.background = RAMPA[paso];
        td.style.color = paso >= 7 ? '#ffffff' : '#191919';
      } else td.className = 'celda-vacia';
      td.title = `${f} · ${c}: ${v == null ? 'sin datos suficientes' : fmt(v)}`;
      r.appendChild(td);
    });
  });
  const envoltura = html('div', 'mapa-envoltura');
  envoltura.appendChild(t);
  host.appendChild(envoltura);
  if (notaVacio) host.appendChild(html('p', 'nota', notaVacio));
}

// ---------- tarjetas ----------
export function tarjetas(host, items) {
  host.replaceChildren();
  for (const it of items) {
    const c = html('div', 'tarjeta');
    c.append(html('div', 'tarjeta-etiqueta', it.etiqueta), html('div', 'tarjeta-valor', it.valor));
    if (it.nota) c.appendChild(html('div', 'tarjeta-nota', it.nota));
    host.appendChild(c);
  }
}
