# Cómo medir perfiles e interacciones en Search Console

La visibilidad se mide sobre todas las páginas públicas esperadas. Si solo contamos las que Google muestra en Rendimiento, las páginas sin señal desaparecen del análisis y una pérdida de cobertura puede pasar inadvertida.

**Estado inicial · 2026-12-29 · #1404.** La verificación de la propiedad, el acceso, el inventario en producción, la indexación, el rendimiento y las alertas reales tienen estado **NO DEMOSTRADO**. Esta guía prepara una lectura manual. No configura servicios ni envía datos.

## Acceso de Eduardo

1. En [Search Console](https://search.google.com/search-console), abrir el selector de propiedades con la cuenta autorizada. Buscar el dominio `autamedica.com` o el prefijo exacto `https://www.autamedica.com/`. Mantener la misma propiedad entre cortes y registrar cuál se usó.
2. En **Ajustes → Verificación de la propiedad**, comprobar el estado si se dispone de permisos de propietario. Confirmar por separado que se pueden leer **Rendimiento** e **Inspección de URLs**. Si falta acceso, dejar constancia y detener la captura. Si ya existe la propiedad, su propietario puede habilitar la lectura desde **Ajustes → Usuarios y permisos**.
3. Únicamente si falta la propiedad y Eduardo autoriza una operación de DNS por separado, seguir la [verificación de dominio de Google](https://support.google.com/webmasters/answer/9008080?hl=es). Elegir **Añadir propiedad → Dominio**, introducir `autamedica.com`, elegir TXT y pasar el valor directamente al proveedor DNS en la raíz del dominio. Tras la propagación, pulsar **Verificar** y conservar el registro. Esta operación queda fuera de #1404.

El único archivo que se necesita copiar es la [plantilla semanal](reporte-semanal-search-console.md). Completarla en un espacio privado autorizado. Mantener fuera de Git, PR y capturas los valores de verificación, credenciales, exportaciones, UUID y consultas en bruto. Omitir toda consulta identificable, clínica o de contenido dudoso. Usar solo términos públicos inocuos revisados o una categoría de intención segura. No cruzar los resultados con datos de pacientes.

## Preparar el inventario antes de ver los clics

Con autorización de lectura, usar una copia fechada de `https://www.autamedica.com/sitemap.xml`. En **Sitemaps**, registrar la última lectura y estado si figura el archivo. No enviarlo. Conservar solo los `<loc>` únicos del host canónico de estas familias. Un enlace alternativo de idioma no añade otra fila.

| Grupo | Rutas que se cuentan | Control |
| --- | --- | --- |
| Perfil AR | `/ar/medicos/{slug}` | Excluir la landing `receta-electronica` |
| Perfil BR | `/br/medicos/{slug}` | Excluir la landing `prescricao-eletronica` |
| Interacción ES | `/vademecum/interacciones/{slug}` | Una ficha por interacción publicada |
| Interacción PT-BR | `/br/vademecum/interacoes/{slug}` | Solo traducciones curadas publicadas |

1. Cotejar los perfiles con el listado autorizado de perfiles públicos por país. Respetar los [slugs resueltos](../../apps/web/src/lib/doctors/public-profile-view.ts), incluidos los sufijos por homónimos. Apartar las URL antiguas con UUID. Para cada perfil buscar la ruta anterior exacta en un sitemap histórico o en el registro de migración. Nunca deducir la pareja por nombre.
2. Para ES, contrastar con el [catálogo público](../../apps/web/src/pages/api/v1/vademecum/interactions/index.ts) sin filtros. Empezar en `/api/v1/vademecum/interactions?limit=100&offset=0`, avanzar el offset por la cantidad recibida mientras `pagination.has_more` sea verdadero y cotejar las URL únicas de `items[].url` con `pagination.total` y `denominator.published_interactions_live`. Si una página vacía anuncia más resultados o los totales discrepan, detener el recuento y marcarlo incompleto. Para PT-BR usar el [mapa de traducciones](../../apps/web/src/lib/vademecum-pt-br.ts) de la versión publicada sobre esas fichas. Contar ES y PT-BR como páginas distintas y conservar aparte el total de interacciones únicas.
3. Registrar por grupo el total esperado **N**, las URL esperadas presentes y ausentes del [sitemap](../../apps/web/src/pages/sitemap.xml.ts) y las sobrantes por investigar. Mantener las ausentes en N. Comparar con el corte previo y justificar altas, bajas y cambios de slug. Si falta la fuente independiente, informar el recuento observado y marcar N como **NO DEMOSTRADO**. Un [fallo de lectura](../../apps/web/src/lib/vademecum-public.ts) puede dejar vacías las listas dinámicas. No sustituir el inventario por cero ni por el del corte anterior.

## Leer dos semanas comparables

1. En [Rendimiento → Resultados de búsqueda](https://support.google.com/webmasters/answer/7576553?hl=es) elegir **Web** y comparar los dos últimos períodos consecutivos de lunes a domingo con datos definitivos en hora del Pacífico. Anotar fechas inclusivas y última actualización. Mantener todos los países y dispositivos. AR y BR identifican la ruta del perfil.
2. Activar clics, impresiones, CTR y posición media. Para cada URL esperada aplicar **Añadir filtro → Página → URL exacta** con la dirección absoluta. Sin filtro de consulta, copiar los totales de página de cada semana. Repetir por separado para cada URL anterior conocida. Conservar una fila aunque no haya datos.
3. Con el filtro de página aún activo, abrir **Consultas** y registrar por semana las consultas publicables con sus cuatro métricas. Marcar cualquier recorte. Google [omite consultas anónimas y limita las filas](https://support.google.com/webmasters/answer/17010575?hl=es). Por eso los totales de página se toman antes de desglosar las consultas. No sumar consultas para reconstruirlos.
4. En [Inspección de URLs](https://support.google.com/webmasters/answer/9012289?hl=es), consultar la versión del índice de cada URL actual y cada anterior. Anotar fecha de inspección, último rastreo, estado, motivo y canónicas declarada y elegida por Google. No usar la prueba en directo ni solicitar indexación. La inspección describe el momento de lectura. Para comparar con la semana previa se requiere su registro fechado.

La [ruta de perfil](../../apps/web/src/pages/%5Bcountry%5D/medicos/%5BdoctorSlug%5D.astro) prevé un 301 al slug limpio cuando resuelve el perfil. Registrar la consolidación solo si la limpia está indexada y Google la elige, y la anterior figura excluida por redirección hacia esa limpia con destino acreditado o como duplicada de esa limpia. Si falta el destino o la pareja, dejarla pendiente. La ausencia de clics en la anterior no prueba la migración.

## Decidir qué investigar

Comparar cada página y cada grupo sobre las mismas URL actuales con datos definitivos en ambas semanas. Mostrar el tamaño de esa base frente a N. Separar las altas y bajas para que el cambio de inventario no distorsione el resultado.

| Señal manual | Regla de revisión semanal | Próxima acción |
| --- | --- | --- |
| Cobertura incompleta | Fuente ausente, inventario sin conciliar, pérdida de filas, cuota agotada o semana parcial | Identificar las URL pendientes y completar la captura antes de concluir sobre el grupo |
| Pérdida de visibilidad | Clics o impresiones bajan respecto de una base positiva | Ordenar por pérdida absoluta y revisar las consultas de las páginas más afectadas |
| Menor rendimiento | Baja el CTR en puntos porcentuales o aumenta el número de posición media | Comparar las mismas consultas y revisar título y fragmento de la URL afectada |
| Indexación | Una página antes indexada deja de estarlo, Google elige otra canónica o sigue indexada la anterior | Revisar el par de URL, la fecha de rastreo y el destino documentado |

Las reglas señalan cambios para revisar, sin disparar avisos externos. Si falta evidencia, abrir una incidencia de cobertura en el propio reporte y evitar atribuir una causa. Cerrar cada semana con la URL prioritaria, la decisión que debe tomar Eduardo y la fecha para comprobar el resultado.
