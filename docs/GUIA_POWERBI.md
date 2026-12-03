# Guía para armar el dashboard en Power BI Desktop

Tiempo estimado: 4 a 6 horas. Todo el DAX está en [`powerbi/modelo.dax`](../powerbi/modelo.dax); aquí se explica dónde va cada cosa y cómo acomodar el reporte.

## 0. Preparación

1. Instala **Power BI Desktop** desde Microsoft Store (gratis).
2. Abre Power BI Desktop y ve a **Archivo > Opciones > Configuración regional**: idioma del modelo *Español (México)*.
3. Lienzo: **Vista > Tamaño de página > 16:9**.

## 1. Cargar los datos (Power Query)

1. **Obtener datos > Texto/CSV** y carga los seis archivos de `data/`. Origen del archivo: *65001: Unicode (UTF-8)*.
2. En **Transformar datos** renombra las consultas: `Empleados`, `Puestos`, `Sedes`, `Onboarding`, `Desempeno`, `Seguridad`.
3. Revisa los tipos de datos (Power Query a veces los adivina mal):

| Tabla | Columna | Tipo |
|---|---|---|
| Empleados | fecha_nacimiento, fecha_ingreso, fecha_baja | Fecha |
| Empleados | salario_mensual | Número entero |
| Puestos | salario_min, salario_max | Número entero |
| Onboarding | dias_alta_sistemas, dias_induccion, calificacion_encuesta | Número entero |
| Desempeno | anio, calificacion | Número entero |
| Todas | id_* y textos | Texto |

4. *Opcional, pero se ve profesional:* crea un parámetro `RutaDatos` (**Administrar parámetros**) con la carpeta de `data/` y úsalo en el paso *Origen* de cada consulta. Así el reporte funciona en otra computadora solo cambiando el parámetro.
5. **Cerrar y aplicar**.

## 2. Tabla calendario

1. **Modelado > Nueva tabla** y pega el bloque `Calendario` de `modelo.dax`.
2. **Herramientas de tabla > Marcar como tabla de fechas** y elige la columna `Fecha`.
3. Selecciona `Nombre mes` > **Ordenar por columna > Mes**.

## 3. Relaciones (vista Modelo)

Todas de uno a varios, con dirección de filtro **única**:

| Desde (1) | Hacia (*) | Estado |
|---|---|---|
| Puestos[id_puesto] | Empleados[id_puesto] | Activa |
| Sedes[id_sede] | Empleados[id_sede] | Activa |
| Calendario[Fecha] | Empleados[fecha_ingreso] | **Activa** |
| Calendario[Fecha] | Empleados[fecha_baja] | **Inactiva** (la activa la medida `Bajas` con `USERELATIONSHIP`) |
| Empleados[id_empleado] | Onboarding[id_empleado] | Activa |
| Empleados[id_empleado] | Desempeno[id_empleado] | Activa |

`Seguridad` se queda **sin relaciones** (la usa la regla de RLS). Oculta en la vista de informe las columnas `id_*` y la tabla `Seguridad`.

## 4. Columnas calculadas y medidas

1. En la tabla **Empleados**, crea cada columna calculada de la sección 2 de `modelo.dax` (**Nueva columna**, una por una y en ese orden, porque unas usan a otras).
2. Ordena `Rango de antigüedad` y `Rango compa-ratio` por sí mismas: ya empiezan con número para que salgan en orden.
3. **Inicio > Escribir datos**, nombra la tabla `Medidas` y cárgala vacía. Crea ahí todas las medidas de la sección 3. Luego borra la columna que trae por defecto.
4. Formato:
   - Medidas con `%` en el nombre: **Porcentaje, 1 decimal**.
   - `Headcount`, `Altas`, `Bajas` y demás conteos: **Número entero con separador de miles**.
   - `Compa-ratio promedio`: **Decimal, 2 decimales**. `Antigüedad promedio (años)` y los días: **1 decimal**.
5. En la vista Modelo, pon cada medida en su **carpeta de visualización** (Plantilla, Rotación, Onboarding, Desempeño), como están agrupadas en el archivo.

## 5. Tema

**Vista > Temas > Buscar temas** y elige `powerbi/tema.json`.

## 6. Páginas del reporte

En todas las páginas: un título arriba a la izquierda y, en una franja superior, segmentaciones de **Calendario[Año]**, **Sedes[sede]** y **Puestos[area]** (estilo lista desplegable). Agrega un filtro de página `Calendario[Año] >= 2023`: antes de 2023 solo hay fechas de ingreso de la plantilla inicial. Para que las segmentaciones se compartan entre páginas, usa **Vista > Sincronizar segmentaciones**.

### Página 1 · Resumen

| Visual | Campos |
|---|---|
| 6 tarjetas | Headcount · Altas · Bajas · Rotación anualizada % · Rotación voluntaria anualizada % · Antigüedad promedio (años) |
| Gráfico de líneas | Eje: Calendario[Inicio de mes] · Valor: Headcount |
| Columnas agrupadas | Eje: Calendario[Inicio de mes] · Valores: Altas, Bajas |
| Barras | Eje: Sedes[sede] · Valor: Rotación anualizada % (ordenado de mayor a menor) |
| Tarjeta | Sede con mayor rotación (título: "Foco de atención") |

### Página 2 · Rotación

| Visual | Campos |
|---|---|
| Matriz | Filas: Sedes[sede] · Columnas: Puestos[area] · Valor: Rotación anualizada %, con **formato condicional > Color de fondo** (escala blanco a rojo) |
| Barras | Eje: Empleados[motivo_baja] · Valor: Bajas voluntarias |
| Columnas | Eje: Empleados[Rango compa-ratio] · Valor: Rotación voluntaria anualizada % |
| Columnas | Eje: Empleados[Rango de antigüedad] · Valor: Bajas voluntarias |
| Anillo | Leyenda: Empleados[tipo_baja] · Valor: Bajas |
| Líneas | Eje: Calendario[Año] · Leyenda: Sedes[sede] · Valor: Rotación voluntaria anualizada % |

Agrega un cuadro de texto con 2 o 3 hallazgos en una oración cada uno (ver la sección *Hallazgos* del README).

### Página 3 · Onboarding

| Visual | Campos |
|---|---|
| 5 tarjetas | Días promedio alta en sistemas · Días promedio de inducción · % Inducción completada en 30 días · Encuesta de onboarding (1-5) · % Renuncia temprana |
| Columnas agrupadas | Eje: Onboarding[proceso] · Valores: Días promedio alta en sistemas, Días promedio de inducción |
| Líneas | Eje: Calendario[Inicio de mes] · Valor: Días promedio de inducción. En el panel **Análisis** agrega una línea en jul-2025 o un cuadro de texto "Rediseño del proceso" |
| Columnas | Eje: Empleados[Proceso de onboarding] (filtra para quitar "Sin registro") · Valor: % Renuncia temprana |

### Página 4 · Desempeño

En esta página **no** uses la segmentación de Calendario: la relación con el calendario es por fecha de ingreso y filtraría a los evaluados por su antigüedad. Usa una segmentación de **Desempeno[anio]**. Si la segmentación de Año está sincronizada, desactívala aquí (**Sincronizar segmentaciones**).

| Visual | Campos |
|---|---|
| 3 tarjetas | Evaluados · % Objetivos capturados · Calificación promedio |
| Columnas | Eje: Desempeno[anio] · Valor: % Objetivos capturados |
| Columnas | Eje: Desempeno[etiqueta] (ordenada por calificacion) · Valor: Evaluados |
| Matriz | Filas: Puestos[area] · Columnas: Desempeno[anio] · Valor: % Objetivos capturados, con formato condicional |
| Barras | Eje: Sedes[sede] · Valor: % Alto desempeño (4-5) |

### Página 5 · Detalle (obtención de detalles)

1. Tabla con: id_empleado, Puestos[puesto], Puestos[area], Sedes[sede], fecha_ingreso, fecha_baja, tipo_baja, motivo_baja, Compa-ratio, Antigüedad (años).
2. En **Obtener detalles** pon `Sedes[sede]` y `Puestos[area]`.
3. Ahora, en la matriz de la página 2, clic derecho en una celda > **Obtener detalles > Detalle** muestra a las personas detrás del número.
4. Oculta la página (clic derecho > Ocultar) para que solo se llegue desde la obtención de detalles.

## 7. Seguridad a nivel de fila (RLS)

1. **Modelado > Administrar roles > Nuevo**: nombre `Por sede`, tabla `Sedes`, pega la expresión de la sección 4 de `modelo.dax`.
2. Prueba: **Modelado > Ver como > Otro usuario** = `rh.monterrey@alimentosdelgolfo.example` y activa el rol `Por sede`. Solo debe verse Monterrey.
3. Con `direccion.rh@alimentosdelgolfo.example` se ven todas las sedes.

## 8. Validar contra SQL

Las cifras deben coincidir con [`docs/resultados_sql.txt`](resultados_sql.txt), que sale de `sql/analisis.sql`:

| Comprobación en Power BI | Resultado esperado |
|---|---|
| Headcount con Año = 2026 (cierre 30-nov-2026) | 1,064 |
| Rotación anualizada %, Año = 2025, sede Monterrey | 25.1 % |
| Rotación anualizada %, Año = 2024, sede Ciudad de México | 26.2 % (incluye la reestructura de mar-2024) |
| % Renuncia temprana por Proceso de onboarding (sin filtro de año) | Anterior 18.6 % · Nuevo 8.0 % |
| % Objetivos capturados, anio = 2025 | 86.3 % |

Si algo no cuadra, revisa primero los tipos de dato de las fechas y que la relación con `fecha_baja` esté **inactiva**.

## 9. Entregar

1. Guarda el archivo como `powerbi/people-analytics.pbix`.
2. Toma una captura de cada página (sin segmentaciones abiertas) y guárdalas en `docs/img/` como `01-resumen.png`, `02-rotacion.png`, `03-onboarding.png` y `04-desempeno.png`.
3. **Archivo > Exportar > PDF** y guarda el archivo como `docs/people-analytics.pdf`.
4. **Publicar en la web:** necesita una cuenta de Power BI con correo de trabajo o escuela; con Gmail no se puede. Si consigues una (por ejemplo, la de la universidad), publica el reporte con **Archivo > Insertar informe > Publicar en la web** y pega el enlace en el README. Si no, las capturas, el PDF y el .pbix son suficientes.
