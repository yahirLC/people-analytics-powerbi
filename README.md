# People Analytics · Dashboard de RH en Power BI

Dashboard de Recursos Humanos para una empresa manufacturera con 4 sedes en México: plantilla, rotación, onboarding y gestión del desempeño de 2023 a noviembre de 2026. Incluye modelo dimensional, medidas DAX, seguridad a nivel de fila (RLS) y validación de las cifras en SQL.

**[▶ Ver el dashboard interactivo en el navegador](https://yahirlc.github.io/people-analytics-powerbi/)**: es la versión web del reporte, con los mismos datos y las mismas medidas. Se puede filtrar por periodo, sede y área, y no hay que instalar nada.

**[📄 Reporte de Power BI en PDF](docs/people-analytics.pdf)** (4 páginas). El reporte original está en [`powerbi/people-analytics.pbip`](powerbi/people-analytics.pbip), un proyecto de Power BI Desktop en formato PBIP: se puede abrir, revisar y versionar con Git.

> **Datos ficticios.** "Grupo Alimentos del Golfo" no existe. Los datos los genera [`scripts/generar_datos.mjs`](scripts/generar_datos.mjs) con una simulación mensual de altas y bajas. Se usaron datos simulados porque los datasets públicos de RH (como el de IBM) son una foto de un solo día y no permiten medir la plantilla ni la rotación a lo largo del tiempo.

<!-- Capturas: cuando estén listas en docs/img/, quita este comentario.
![Resumen](docs/img/01-resumen.png)
![Rotación](docs/img/02-rotacion.png)
![Onboarding](docs/img/03-onboarding.png)
![Desempeño](docs/img/04-desempeno.png)
-->

## Preguntas de negocio que responde

1. ¿Cuántas personas tenemos y cómo ha cambiado la plantilla mes a mes?
2. ¿Dónde está la rotación más alta (sede y área) y por qué se va la gente?
3. ¿El salario respecto a la banda (compa-ratio) influye en las renuncias?
4. ¿Funcionó el rediseño del onboarding de julio de 2025?
5. ¿Cuánta gente captura sus objetivos de desempeño y cómo se distribuyen las calificaciones?

## Hallazgos

Cifras calculadas con [`sql/analisis.sql`](sql/analisis.sql); los resultados completos están en [`docs/resultados_sql.txt`](docs/resultados_sql.txt).

- **Monterrey es el foco rojo:** tiene una rotación anualizada de 25% a 31% en todos los años, contra 12% a 23% en las otras sedes (la única excepción es Ciudad de México en 2024, por la reestructura). En Operaciones de Monterrey el compa-ratio promedio es de **0.93** y el **41%** de las personas ha renunciado, contra el 29% en el resto de la empresa.
- **El salario pesa:** el 42% de quienes ganan por debajo de su banda (compa-ratio < 0.92) renunció, contra el 29% de quienes están en banda. "Mejor oferta salarial" es el motivo número uno de renuncia (**38%**).
- **El nuevo onboarding funcionó:** el alta en sistemas pasó de **8.9 a 3.0 días**, la inducción de **25 a 12 días**, la encuesta de **3.3 a 4.1** de 5 y la renuncia en los primeros 6 meses bajó de **18.6% a 8.0%**.
- **Reestructura visible en los datos:** la rotación de Ciudad de México subió a 26% en 2024 por la reestructura del área Comercial en marzo, que fue involuntaria. La rotación voluntaria se mantuvo en 13%.
- **Campaña de desempeño:** la captura de objetivos pasó del **38%** (2023) y el 47% (2024) al **86%** en 2025.

**Recomendación:** revisar las bandas salariales de Operaciones en Monterrey antes que cualquier otra acción de retención, y mantener el nuevo proceso de onboarding en todas las sedes.

## Modelo de datos

Esquema en estrella con una tabla calendario y dos relaciones de fecha (ingreso activa, baja inactiva):

```mermaid
erDiagram
    Calendario ||--o{ Empleados : "fecha_ingreso (activa)"
    Calendario ||--o{ Empleados : "fecha_baja (inactiva)"
    Sedes ||--o{ Empleados : id_sede
    Puestos ||--o{ Empleados : id_puesto
    Empleados ||--o{ Onboarding : id_empleado
    Empleados ||--o{ Desempeno : id_empleado
```

| Tabla | Filas | Contenido |
|---|---|---|
| Empleados | 1,866 | Una fila por persona: puesto, sede, contrato, salario, fecha de ingreso y, si aplica, fecha, tipo y motivo de baja |
| Puestos | 40 | 8 áreas × 5 niveles, con banda salarial (mín. y máx.) |
| Sedes | 4 | Veracruz y Monterrey (plantas), Querétaro (centro de distribución), Ciudad de México (corporativo) |
| Onboarding | 916 | Ingresos desde 2023: días de alta en sistemas, días de inducción, estado y encuesta |
| Desempeno | 2,816 | Evaluación anual 2023–2025: objetivos capturados y calificación de 1 a 5 |
| Seguridad | 5 | Correo → sede, para la RLS dinámica |

## Lo técnico

- **DAX** ([`powerbi/modelo.dax`](powerbi/modelo.dax)):
  - headcount a una fecha con `REMOVEFILTERS`;
  - bajas con `USERELATIONSHIP` sobre la relación inactiva;
  - headcount promedio con `AVERAGEX` sobre los cierres de mes;
  - rotación anualizada para comparar periodos de distinta duración;
  - comparación contra el año anterior con `DATEADD`;
  - análisis de cohortes (renuncia en los primeros 6 meses);
  - medida de texto con `TOPN`.
- **Columnas calculadas:** edad, antigüedad, rangos, compa-ratio con `RELATED`.
- **RLS dinámica:** con `USERPRINCIPALNAME()` y una tabla de seguridad; cada responsable de RH ve solo su sede y la dirección ve todas.
- **SQL:** [`sql/analisis.sql`](sql/analisis.sql) usa CTE recursiva para generar los cierres de mes, funciones de ventana y análisis de cohortes. Se ejecuta en SQLite y sirve para validar las cifras del dashboard.
- **Versión web** ([`index.html`](index.html), [`web/`](web/)): JavaScript sin librerías y gráficas SVG hechas a mano. Calcula en el navegador las mismas medidas del modelo DAX (headcount a una fecha, rotación anualizada, cohortes) y da las mismas cifras que el SQL.
- **Tema** corporativo propio: [`powerbi/tema.json`](powerbi/tema.json).
- **Paso a paso** para armar el reporte: [`docs/GUIA_POWERBI.md`](docs/GUIA_POWERBI.md).

## Cómo reproducirlo

Requiere [Node.js](https://nodejs.org) 22.5 o superior (no necesita instalar paquetes).

```bash
node scripts/generar_datos.mjs                              # crea los CSV en data/ (misma semilla = mismos datos)
node scripts/ejecutar_sql.mjs > docs/resultados_sql.txt     # ejecuta el análisis SQL
```

Después abre `powerbi/people-analytics.pbip` en Power BI Desktop. Antes, cambia el parámetro `RutaDatos` (Transformar datos > Administrar parámetros) a la ruta de tu carpeta `data/` y presiona *Actualizar*. También puedes armarlo desde cero con la guía.

Los ajustes visuales del reporte se aplican con `node scripts/ajustar_reporte.mjs` (cierra Power BI antes de ejecutarlo).

## Estructura

```
data/       CSV del modelo
index.html  versión web del dashboard (GitHub Pages)
web/        código de la versión web
scripts/    generador de datos y ejecutor de SQL
sql/        consultas de análisis y validación
powerbi/    proyecto de Power BI (.pbip), DAX del modelo y tema
docs/       guía de armado, resultados de SQL y capturas
```

## Autor

**Yahir Lagunes Ceballos** · Analista de Datos | Power BI · DAX · SQL · Python · Power Platform
[LinkedIn](https://www.linkedin.com/in/yahir-lagunes-ceballos/) · [GitHub](https://github.com/yahirLC)
