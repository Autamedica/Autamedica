# Reporte semanal de visibilidad en Google

**Sin inventario conciliado y dos semanas completas, el cambio de visibilidad queda NO DEMOSTRADO.** La falta de filas puede ocultar páginas sin señal. Por eso, el primer paso es identificar qué parte del catálogo se pudo medir.

Plantilla del 2026-12-29 · Responsable del corte [nombre] · Fecha [AAAA-MM-DD] · Vigencia (TTL) 7 días · [Guía de captura](search-console-perfiles-interacciones.md)

Copiar en privado. Sustituir la apertura por el hallazgo principal cuando haya evidencia. Usar **ND** para **NO DEMOSTRADO**, **NA** para lo que no aplica con motivo documentado y cero solo si la fuente lo muestra explícitamente. Las referencias de evidencia son etiquetas internas fechadas, sin enlaces de acceso ni datos personales.

| Datos del corte | Registro |
| --- | --- |
| Propiedad y verificación | ND |
| Acceso a rendimiento e inspección | ND |
| Semana previa A y semana actual B, fechas inclusivas PT | ND |
| Web, todos los países y dispositivos, última actualización y datos definitivos | ND |
| Fecha del inventario, fuentes y última lectura del sitemap | ND |
| Interacciones publicadas únicas, sin duplicar traducciones | ND |

## ¿Cuánto del inventario se pudo observar?

Repetir cada grupo para A y B con el inventario de su propio corte. Si falta el histórico, marcarlo ND. Contar una vez cada URL canónica esperada, aunque falte del sitemap, no tenga impresiones o quede pendiente de inspección.

| Semana y grupo | Esperadas N | En sitemap | Faltan | Sobran | Con métricas | Sin fila | Sin revisar | Indexadas | No indexadas | Índice pendiente |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [A/B] Perfil AR | ND | ND | ND | ND | ND | ND | ND | ND | ND | ND |
| [A/B] Perfil BR | ND | ND | ND | ND | ND | ND | ND | ND | ND | ND |
| [A/B] Interacción ES | ND | ND | ND | ND | ND | ND | ND | ND | ND | ND |
| [A/B] Interacción PT-BR | ND | ND | ND | ND | ND | ND | ND | ND | ND | ND |
| [A/B] Total de páginas | ND | ND | ND | ND | ND | ND | ND | ND | ND | ND |

Para cada grupo, **N = en sitemap + faltan = con métricas + sin fila + sin revisar = indexadas + no indexadas + índice pendiente**. Las sobrantes quedan aparte. Informar indexadas/N y pendientes/N para distinguir una pérdida confirmada de una inspección incompleta. Si N es desconocido o cero, dejar las tasas en ND o NA según corresponda.

**Cambios de inventario.** Altas [rutas y motivo]. Bajas [rutas y motivo]. Cambios de slug [referencias de pares]. Diferencias pendientes [fuente y responsable].

## ¿Qué páginas y consultas explican el cambio?

Usar una fila de **página** por semana y URL. Debajo, repetir una fila de **consulta** por término seguro de esa misma URL. Identificar las anteriores con una referencia del par y mantenerlas fuera de los totales de páginas actuales. Indicar si el detalle de consultas está completo respecto de lo visible, recortado, omitido por privacidad o sin filas.

| Semana | Grupo | Ruta o referencia | Nivel | Consulta segura o estado | Clics | Impresiones | CTR % | Posición media | Evidencia |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| [A/B] | [grupo] | [ruta] | Página | ND | ND | ND | ND | ND | ND |
| [A/B] | [grupo] | [ruta] | Consulta | ND | ND | ND | ND | ND | ND |

Comparar las mismas URL en A y B. Repetir por grupo y por página afectada. En cada métrica escribir **A → B (variación)**. Si la base comparable es parcial, limitar la conclusión a esas páginas.

| Grupo o ruta | URL comparables / N de B | Clics | Impresiones | CTR | Posición media |
| --- | --- | --- | --- | --- | --- |
| [alcance] | ND | ND | ND | ND | ND |

- Sumar clics e impresiones solo de filas de página comparables. La variación absoluta es `B − A` y la relativa es `100 × (B − A) / A` si A es positiva. Con base cero informar solo la diferencia absoluta.
- Calcular el CTR del grupo como `100 × Σ clics / Σ impresiones`. Para la posición media del grupo usar `Σ (posición × impresiones) / Σ impresiones` con las mismas páginas. Señalar el redondeo de la fuente. Sin impresiones, ambas métricas quedan NA. Con datos faltantes, quedan ND para el conjunto incompleto.
- Expresar la diferencia de CTR en puntos porcentuales y la de posición en puestos. Un valor de posición mayor indica retroceso.

## ¿Qué URL eligió Google?

Registrar las inspecciones de las interacciones y de cada perfil. Usar la misma referencia para la limpia y su anterior. Si no se conoce la anterior, conservar la fila pendiente hasta acreditar su ausencia o identificarla.

| Fecha | Grupo y par | Ruta o referencia | Versión | Estado y motivo | Canónica declarada | Canónica de Google | Último rastreo | Destino acreditado y evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [fecha] | [grupo/par] | [ruta] | Limpia o ficha | ND | ND | ND | ND | ND |
| [fecha] | [grupo/par] | [referencia] | Anterior | ND | ND | ND | ND | ND |

| País | Perfiles N | Consolidados | En conflicto | Pendientes | Ausencia de URL anterior confirmada | Anteriores aún indexadas / anteriores conocidas |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| AR | ND | ND | ND | ND | ND | ND |
| BR | ND | ND | ND | ND | ND | ND |

Las cuatro categorías centrales suman N. Si un perfil tuvo varias URL anteriores, inspeccionarlas todas y contar el perfil una vez. Priorizar cualquier conflicto confirmado, después los pendientes. Solo dar por consolidado el perfil cuando todas las parejas conocidas cumplan el criterio de la guía.

## ¿Qué conviene revisar primero?

| Alerta o falta de evidencia | Grupo o ruta | A → B y base | Consecuencia observada | Hipótesis y evidencia pendiente | Acción y responsable | Próximo control |
| --- | --- | --- | --- | --- | --- | --- |
| ND | ND | ND | ND | ND | ND | [fecha] |

**Cierre para Eduardo.** En [grupo], [hallazgo] afecta a [cantidad sobre total]. Como [hecho comprobado], [consecuencia medible]. Para comprobar si [hipótesis] explica el cambio, [responsable] revisará [URL y señal] antes del [fecha] y contrastará [métrica y base] en el próximo corte.
