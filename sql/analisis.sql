-- Análisis de People Analytics en SQL (dialecto SQLite).
-- Responde las mismas preguntas que el dashboard, para validar las cifras de Power BI.
-- Se ejecuta con:  node scripts/ejecutar_sql.mjs
-- Fechas en texto ISO (AAAA-MM-DD); fecha de corte del dataset: 2026-11-30.

-- 1. Headcount al cierre de cada año
WITH cortes(fecha) AS (VALUES ('2023-12-31'), ('2024-12-31'), ('2025-12-31'), ('2026-11-30'))
SELECT c.fecha AS cierre,
       COUNT(*) AS headcount
FROM cortes c
JOIN empleados e
  ON e.fecha_ingreso <= c.fecha
 AND (e.fecha_baja IS NULL OR e.fecha_baja > c.fecha)
GROUP BY c.fecha
ORDER BY c.fecha;

-- 2. Rotación por año y sede = bajas del año / headcount promedio de los cierres de mes
WITH RECURSIVE meses(fin) AS (
  SELECT date('2023-01-01', '+1 month', '-1 day')
  UNION ALL
  SELECT date(fin, '+1 day', '+1 month', '-1 day') FROM meses WHERE fin < '2026-11-30'
),
hc_mes AS (
  SELECT strftime('%Y', m.fin) AS anio, e.id_sede, m.fin, COUNT(*) AS hc
  FROM meses m
  JOIN empleados e
    ON e.fecha_ingreso <= m.fin AND (e.fecha_baja IS NULL OR e.fecha_baja > m.fin)
  GROUP BY m.fin, e.id_sede
),
hc_prom AS (
  SELECT anio, id_sede, AVG(hc) AS hc_promedio, COUNT(*) AS meses FROM hc_mes GROUP BY anio, id_sede
),
bajas AS (
  SELECT strftime('%Y', fecha_baja) AS anio, id_sede,
         COUNT(*) AS bajas,
         SUM(tipo_baja = 'Voluntaria') AS voluntarias
  FROM empleados WHERE fecha_baja IS NOT NULL
  GROUP BY 1, 2
)
SELECT h.anio, s.sede,
       ROUND(h.hc_promedio, 0) AS hc_promedio,
       b.bajas,
       -- 2026 tiene 11 meses: se anualiza para compararlo con años completos
       ROUND(100.0 * b.bajas / h.hc_promedio * 12 / h.meses, 1) AS rotacion_anual_pct,
       ROUND(100.0 * b.voluntarias / h.hc_promedio * 12 / h.meses, 1) AS rotacion_voluntaria_pct
FROM hc_prom h
JOIN bajas b ON b.anio = h.anio AND b.id_sede = h.id_sede
JOIN sedes s ON s.id_sede = h.id_sede
ORDER BY h.anio, s.sede;

-- 3. Motivos de baja voluntaria (2023 a la fecha)
SELECT motivo_baja,
       COUNT(*) AS bajas,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct
FROM empleados
WHERE tipo_baja = 'Voluntaria'
GROUP BY motivo_baja
ORDER BY bajas DESC;

-- 4. Rotación temprana: % de ingresos que renunciaron en sus primeros 6 meses,
--    antes y después del rediseño del onboarding (jul-2025).
--    Solo ingresos con al menos 6 meses de historia observada; no cuenta fines de contrato.
SELECT CASE WHEN fecha_ingreso >= '2025-07-01' THEN 'Nuevo (desde jul-2025)' ELSE 'Anterior' END AS proceso,
       COUNT(*) AS ingresos,
       SUM(tipo_baja = 'Voluntaria' AND julianday(fecha_baja) - julianday(fecha_ingreso) <= 182) AS renuncias_6_meses,
       ROUND(100.0 * SUM(tipo_baja = 'Voluntaria' AND julianday(fecha_baja) - julianday(fecha_ingreso) <= 182) / COUNT(*), 1) AS pct_renuncias_6_meses
FROM empleados
WHERE fecha_ingreso >= '2023-01-01'
  AND date(fecha_ingreso, '+6 months') <= '2026-11-30'
GROUP BY 1;

-- 5. Onboarding: días promedio y % completado en 30 días por proceso
SELECT proceso,
       COUNT(*) AS ingresos,
       ROUND(AVG(dias_alta_sistemas), 1) AS dias_alta_sistemas,
       ROUND(AVG(dias_induccion), 1) AS dias_induccion,
       ROUND(100.0 * SUM(completado_en_30_dias = 'Sí') / SUM(estado = 'Completado'), 1) AS pct_en_30_dias,
       ROUND(AVG(calificacion_encuesta), 2) AS encuesta_promedio
FROM onboarding
GROUP BY proceso;

-- 6. Compa-ratio (salario / punto medio de la banda) y rotación voluntaria
SELECT CASE
         WHEN 1.0 * e.salario_mensual / ((p.salario_min + p.salario_max) / 2.0) < 0.92 THEN '1. Debajo de 0.92'
         WHEN 1.0 * e.salario_mensual / ((p.salario_min + p.salario_max) / 2.0) <= 1.08 THEN '2. Entre 0.92 y 1.08'
         ELSE '3. Arriba de 1.08'
       END AS compa_ratio,
       COUNT(*) AS empleados,
       SUM(e.tipo_baja = 'Voluntaria') AS bajas_voluntarias,
       ROUND(100.0 * SUM(e.tipo_baja = 'Voluntaria') / COUNT(*), 1) AS pct_salida_voluntaria
FROM empleados e
JOIN puestos p ON p.id_puesto = e.id_puesto
WHERE e.fecha_ingreso >= '2023-01-01' OR e.fecha_baja IS NULL OR e.fecha_baja >= '2023-01-01'
GROUP BY 1
ORDER BY 1;

-- 7. Monterrey Operaciones contra el resto: compa-ratio promedio y % de salida voluntaria
SELECT CASE WHEN s.sede = 'Monterrey' AND p.area = 'Operaciones' THEN 'Monterrey · Operaciones' ELSE 'Resto de la empresa' END AS grupo,
       COUNT(*) AS empleados,
       ROUND(AVG(1.0 * e.salario_mensual / ((p.salario_min + p.salario_max) / 2.0)), 3) AS compa_ratio_promedio,
       ROUND(100.0 * SUM(e.tipo_baja = 'Voluntaria') / COUNT(*), 1) AS pct_salida_voluntaria
FROM empleados e
JOIN puestos p ON p.id_puesto = e.id_puesto
JOIN sedes s ON s.id_sede = e.id_sede
GROUP BY 1;

-- 8. Gestión del desempeño: % con objetivos capturados y calificación promedio por año
SELECT anio,
       COUNT(*) AS evaluados,
       ROUND(100.0 * SUM(objetivos_capturados = 'Sí') / COUNT(*), 1) AS pct_objetivos_capturados,
       ROUND(AVG(calificacion), 2) AS calificacion_promedio
FROM desempeno
GROUP BY anio
ORDER BY anio;
