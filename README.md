# Priorizador de Mantenimiento Correctivo - SLA & Criticidad

Aplicación web estática (Versión 2.0) diseñada para el **coordinador de mantenimiento correctivo de una empresa de seguridad electrónica** (CCTV, Intrusión, Control de Acceso y Detección de Incendio).

## Problema que resuelve

En la operación diaria de mantenimiento correctivo, los tickets llegan desde múltiples frentes con distintos niveles de criticidad, ventanas de SLA y zonas geográficas —y con frecuencia incluyen datos incompletos, valores fuera de catálogo o registros duplicados—.

Esta herramienta estandariza la toma de decisiones de despacho en segundos:
- Valida y limpia el lote del día sin detener la operación por filas defectuosas.
- Aísla los registros inválidos o duplicados con su motivo exacto de observación.
- Genera una **Cola Priorizada de Atención** con jerarquía objetiva y auditable.
- Permite filtrar rápidamente por zona y estado SLA para asignar cuadrillas técnicas y exportar el plan de despacho a CSV.

---

## Instrucciones rápidas de uso (Guía para el evaluador)

No requiere instalación, compilación ni servidor backend. Puede abrirse directamente desde `index.html` en cualquier navegador moderno o desplegarse de forma estática en GitHub Pages o Vercel.

1. **Prueba inmediata en 1 clic**:
   - Pulse **«Cargar datos de ejemplo»** para cargar el lote embebido de 15 solicitudes corporativas (12 válidas y 3 inválidas intencionales).
   - Pulse **«Priorizar Cola del Día»** para visualizar los 5 indicadores KPI, la tabla priorizada (`#1` a `#12`) y la tabla de solicitudes observadas.
2. **Carga mediante archivo CSV**:
   - Pulse **«Subir archivo CSV»** y seleccione `solicitudes_ejemplo.csv` (o cualquier archivo CSV UTF-8 con las 6 columnas exactas: `id_ticket,cliente,sistema,criticidad,horas_restantes_sla,zona`).
   - Luego pulse **«Priorizar Cola del Día»**.
3. **Ingreso manual y prueba de duplicados**:
   - Use el formulario **«Agregar solicitud manual»** para añadir tickets individuales al lote actual antes de priorizar.
   - Para verificar el control de duplicados, agregue un registro con un `id_ticket` existente (por ejemplo `mc-2026-007`) y pulse **«Priorizar Cola del Día»**.
4. **Filtros rápidos de despacho**:
   - Encima de la **Cola Priorizada de Atención**, combine los selectores de **Zona** (*Lima Norte*, *Lima Centro*, *Lima Sur*, *Callao*) y **Estado SLA** (*Vencido*, *En Riesgo*, *En Plazo*).
   - El contador muestra los registros visibles (`Mostrando X de Y solicitudes`) y cada fila conserva su **`# Prioridad` global original** para no alterar la jerarquía del día.
5. **Exportación operativa**:
   - Pulse **«Exportar cola priorizada (CSV)»** para descargar un archivo UTF-8 con únicamente las solicitudes válidas priorizadas (respetando el filtro activo), incluyendo las columnas `# Prioridad` y `Estado SLA`.
6. **Reinicio de vista**:
   - Pulse **«Limpiar todo»** para vaciar el lote, restablecer filtros y probar las alertas de validación del estado vacío.

---

## Reglas de negocio

### 1. Estructura de datos (CSV de 6 columnas)
`id_ticket,cliente,sistema,criticidad,horas_restantes_sla,zona`

- **Sistemas**: `CCTV`, `Intrusión`, `Control de Acceso`, `Detección de Incendio`.
- **Criticidad permitida**: `Alta`, `Media`, `Baja` (insensible a mayúsculas/minúsculas; se normaliza el formato).
- **Horas restantes SLA**: número entero o decimal finito (negativo si el SLA ya venció, ej. `-3.5`; positivo si mantiene margen, ej. `2.0` o `14.5`).
- **Zonas**: `Lima Norte`, `Lima Centro`, `Lima Sur`, `Callao`.

### 2. Clasificación de Estado SLA
| Estado SLA | Condición sobre `horas_restantes_sla` | Indicador |
| :--- | :--- | :--- |
| **Vencido** | `< 0` | Rojo |
| **En Riesgo** | `0 <= horas <= 4` | Ámbar |
| **En Plazo** | `> 4` | Verde |

### 3. Jerarquía estricta de ordenamiento (`# Prioridad`)
Las solicitudes válidas se ordenan aplicando estrictamente estos tres criterios en secuencia:
1. **Estado SLA**: `Vencido` → `En Riesgo` → `En Plazo`.
2. **Criticidad**: `Alta` → `Media` → `Baja`.
3. **Menor `horas_restantes_sla`** (orden ascendente: `-5.0` antes que `-1.0`; `0.5` antes que `3.5`).

### 4. Validación y aislamiento de registros observados / duplicados
Un registro se clasifica como **Inválido / Observado** (sin interrumpir el procesamiento del resto ni descartarse en silencio) si cumple cualquiera de estas condiciones:
- `id_ticket`, `cliente`, `sistema` o `zona` está vacío.
- `criticidad` no pertenece a `[Alta, Media, Baja]`.
- `horas_restantes_sla` está vacío o no es un número finito válido.
- **Control de duplicados (V2.0)**: si un `id_ticket` válido aparece más de una vez en el lote (ignorando mayúsculas/minúsculas y espacios laterales), se conserva únicamente la primera aparición en la **Cola Priorizada de Atención** y toda repetición se envía a **Solicitudes Inválidas / Observadas** con el motivo exacto: `id_ticket duplicado en el lote`.

---

## Estructura del proyecto

- `index.html`: Estructura semántica de la interfaz de control.
- `styles.css`: Hoja de estilos corporativa B2B y semáforos operativos.
- `app.js`: Parser CSV UTF-8, motor de validación, control de duplicados, priorización, filtros de despacho y exportación CSV.
- `solicitudes_ejemplo.csv`: Archivo de prueba con 15 tickets corporativos ficticios/anonimizados (12 válidos y 3 inválidos intencionales).
- `README.md`: Documentación del proyecto y guía de evaluación.
- `.gitignore`: Reglas estándar para excluir archivos locales del sistema y variables de entorno.

---

## Nota de seguridad y privacidad

Esta aplicación es **100% client-side**, desarrollada exclusivamente con **HTML5, CSS3 y JavaScript Vanilla puro**, sin frameworks que requieran compilación ni dependencias externas:
- No contiene claves de API, tokens ni contraseñas.
- No realiza peticiones de red ni envía datos a servidores externos.
- Toda la lectura de archivos CSV, validación, priorización y exportación se ejecuta localmente en el navegador del usuario.
