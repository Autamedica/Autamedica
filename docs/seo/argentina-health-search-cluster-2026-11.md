# Cluster de salud en Argentina — noviembre de 2026

## Alcance

Se incorporan diez artículos informativos y un índice regional en `/ar/blog`. El contenido está escrito para lectores de Argentina (`es-AR`) y usa fuentes sanitarias argentinas cuando están disponibles. No se duplican los artículos de salud ya existentes en el blog general ni se mezclan las reglas clínicas o regulatorias de Brasil.

## Priorización editorial

- Una nota de El Cronista del 29/05/2026, basada en Google Trends, identificó consultas argentinas sobre gripe A, «próstata inflamada» y gastritis. Google Trends expresa interés relativo y no entrega un volumen absoluto de búsquedas.
- Una señal de tendencias de salud consultada en noviembre de 2026 incluyó glucemia y viruela símica (Mpox). Se usa como indicio editorial, no como cifra de demanda ni previsión de tráfico.
- El Boletín Epidemiológico Nacional publicado el 24/11/2026 informó datos de Mpox consolidados hasta la semana epidemiológica 39: 22 casos confirmados y 125 notificados en Argentina durante 2026. Es una cifra temporal de vigilancia; no debe describirse como brote generalizado.
- Ya existen artículos en `/blog` sobre dengue, diabetes tipo 2, presión arterial y vacunación antigripal. El índice regional los enlaza para evitar duplicación.

## URLs

1. `/ar/blog/gripe-a-sintomas-cuando-consultar`
2. `/ar/blog/glucemia-alta-hiperglucemia-sintomas`
3. `/ar/blog/prostata-sintomas-cuando-consultar`
4. `/ar/blog/gastritis-sintomas-causas-senales-alerta`
5. `/ar/blog/mpox-viruela-simica-sintomas-prevencion-argentina`
6. `/ar/blog/acv-sintomas-como-actuar`
7. `/ar/blog/enfermedad-renal-cronica-deteccion-riesgo`
8. `/ar/blog/infeccion-urinaria-sintomas-cuando-consultar`
9. `/ar/blog/conjuntivitis-sintomas-cuidados`
10. `/ar/blog/apendicitis-sintomas-dolor-abdominal`
11. Índice: `/ar/blog`

## Seguridad clínica

- El contenido es educativo; no diagnostica, receta ni indica dosis.
- ACV, apendicitis, sangrado digestivo y dificultad respiratoria se dirigen a atención presencial urgente. No se presenta teleconsulta como sustituto de una emergencia.
- «Próstata inflamada» se trata como expresión coloquial; se diferencian hiperplasia benigna, prostatitis y cáncer. Un PSA elevado no se presenta como diagnóstico de cáncer.
- Mpox se aborda sin estigmatizar grupos y con cifras fechadas.
- La enfermedad renal crónica se describe como potencialmente asintomática en etapas iniciales; se explican pruebas de detección en vez de atribuirle síntomas inespecíficos.
- No se declara revisión por un profesional clínico nominal porque no existe constancia de esa revisión.

## Implementación SEO y seguimiento

- Canonical e idioma regional `es-AR` para las páginas argentinas.
- Datos estructurados `Article` por artículo y `CollectionPage` + `ItemList` en el índice.
- Enlaces de Navbar y Footer en español conducen a `/ar/blog`; portugués permanece en `/br/blog`.
- Sitemap actualizado con el índice y las diez URLs.
- Tras el despliegue, validar indexación, canonical, idioma, datos estructurados y sitemap en Google Search Console; medir impresiones, clics, CTR y consultas durante 28 y 90 días.

## Fuentes

- El Cronista — tendencias de búsquedas de salud en Argentina (29/05/2026): https://www.cronista.com/informacion-gral/que-buscan-los-argentinos-cuando-le-preguntan-a-google-por-su-salud-estos-son-los-sintomas-mas-googleados/
- WhatsthePulse — tendencias de salud Argentina (consulta de noviembre de 2026): https://www.whatsthepulse.com/trending/ar/category/health
- Ministerio de Salud — Boletín Epidemiológico Nacional, semana 45 (24/11/2026): https://www.argentina.gob.ar/noticias/actualizacion-del-boletin-epidemiologico-nacional-de-la-semana-ndeg-45
- Ministerio de Salud — influenza: https://www.argentina.gob.ar/salud/vacunas/antigripal
- Ministerio de Salud — diabetes: https://www.argentina.gob.ar/node/28115
- Ministerio de Salud — Mpox: https://www.argentina.gob.ar/node/328274
- Ministerio de Salud — ACV: https://www.argentina.gob.ar/salud/programa-nacional-para-el-diagnostico-y-tratamiento-del-accidente-cerebrovascular-pronac-acv-0
- Ministerio de Salud — enfermedad renal: https://www.argentina.gob.ar/salud/glosario/enfermedad-renal
- Consejo Argentino de Oftalmología — conjuntivitis: https://www.oftalmologos.org.ar/pacientes/lista-de-patologias/conjuntivitis
- MedlinePlus — infección urinaria: https://medlineplus.gov/spanish/ency/article/000521.htm
- MedlinePlus — apendicitis: https://medlineplus.gov/spanish/appendicitis.html
