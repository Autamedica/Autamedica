# SEO binacional AutaMedica — implementación y operación

## Arquitectura
| País | Público | URL |
|---|---|---|
| Argentina | Profesionales | https://www.autamedica.com/ar/medicos/receta-electronica |
| Argentina | Pacientes | https://www.autamedica.com/ar/pacientes/receta-digital |
| Brasil | Profissionais | https://www.autamedica.com/br/medicos/prescricao-eletronica |
| Brasil | Pacientes | https://www.autamedica.com/br/pacientes/receita-digital |

Las páginas originales /receta-electronica y /receta-digital se conservan para no romper enlaces existentes. Las nuevas páginas son entradas regionales y enlazan entre sí mediante hreflang.

## Clúster editorial
Se publican diez páginas informativas, cinco por país. Cada artículo incluye canonical, hreflang, Article JSON-LD, fecha editorial, fuentes oficiales y enlaces a su landing relacionada. El contenido evita afirmar cobertura regulatoria del producto sin evidencia verificable.

## Google Play
El paquete de metadatos localizado está en google-play-listing-2026-11.md. Requiere un usuario autorizado en Play Console para cargarlo, comprobar el APK real, validar políticas y publicar. Este PR no modifica la ficha remota ni el APK Android.

## Enlaces externos
El marco operativo de Visibilidad nivel 5/6 (Ref `#1403`), con el mapa verificable de fuentes y su denominador (`18` entradas), el kit de enlaces limpios (perfiles médicos, vademécum, API/datos citables y widget embebible), los textos institucionales con armonía ENEM y la ruta de corrección de fichas contradictorias como Receto (pendiente de autorización de Eduardo), se documenta en [autoridad-externa-enlaces-institucionales.md](autoridad-externa-enlaces-institucionales.md) y su registro sincronizado [autoridad-externa-registro-enlaces.csv](autoridad-externa-registro-enlaces.csv), complementando [partner-link-acquisition.md](partner-link-acquisition.md). No se crean backlinks por código ni se realizan envíos externos sin autorización explícita. Cada oportunidad debe registrarse y solo contarse como conseguida después de verificar el enlace público.

## Medición
- Perfiles e interacciones en Search Console (#1404) · [Guía para Eduardo](search-console-perfiles-interacciones.md) · [Plantilla semanal](reporte-semanal-search-console.md)
- Google Search Console: inspeccionar las cuatro landings y los diez artículos, comprobar indexación, canonicals, alternates y sitemap.
- Search Console: crear segmentos de rendimiento por /ar/ y /br/, consultas, dispositivo y país.
- GA4: diferenciar eventos de alta médica, alta de paciente y flujo de prescripción solo si ya están implementados y consentidos.
- Google Play Console: medir impresiones, visitas a ficha, tasa de instalación y conversión por idioma/país.
- Core Web Vitals: seguir el checklist de core-web-vitals.md.

## Restricciones de claims regulatorios
- Argentina: describir Ley 27.553, ReNaPDiS y CUIR como requisitos del marco nacional; no afirmar que una integración o plataforma concreta está aprobada sin evidencia documental vigente.
- Brasil: diferenciar firma avanzada de firma cualificada ICP-Brasil según la categoría del medicamento. No afirmar que todo requiere ICP-Brasil ni que todo tipo de receta es emitido por AutaMedica.
- No prometer emisión sin evaluación clínica ni dispensación garantizada en todas las farmacias.

## Validación antes de merge
- pnpm --filter @autamedica/web check
- pnpm --filter @autamedica/web build
- Pruebas de los cambios SEO y revisión visual responsive.
- Verificar ausencia de cambios en apps/android/, versionCode, Farmalink, Memed governance switches y migraciones.
