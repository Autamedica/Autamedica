# SEO técnico y Core Web Vitals — AutaMedica

## Estado y alcance
Este PR mejora la entrega inicial de fuentes tipográficas, añade páginas editoriales ligeras y documenta la medición que debe realizarse después del despliegue. No declara puntuaciones de Core Web Vitals sin medición de campo o Lighthouse reproducible.

## Umbrales de referencia de Google
Evaluar el percentil 75 de usuarios reales, separado por móvil y escritorio:

| Métrica | Umbral bueno |
|---|---:|
| LCP | <= 2,5 s |
| INP | < 200 ms |
| CLS | < 0,1 |

## Cambios incluidos
- La hoja de estilos de Google Fonts deja de bloquear el renderizado inicial; se conserva display=swap y se incluye fallback para navegadores sin JavaScript.
- Las nuevas páginas editoriales usan HTML semántico, texto renderizado en servidor y no requieren imágenes hero pesadas.
- Las páginas regionales tienen canonical propio y alternates hreflang simétricos.
- Sitemap y robots se alinean para exponer las URLs editoriales sin descubrir portales privados.

## Medición posterior al deploy
1. Ejecutar PageSpeed Insights para las cuatro landings regionales y la home, móvil y escritorio.
2. Verificar LCP, INP y CLS en CrUX/Search Console cuando exista muestra suficiente.
3. Revisar imágenes LCP, tamaños intrínsecos, fetchpriority, formatos WebP/AVIF y dimensiones adaptativas.
4. Inspeccionar scripts de terceros (Analytics, chat, vídeo, mapas) y diferir lo no esencial.
5. Revisar que cookies, formularios y banners no causen saltos de layout.
6. Repetir Lighthouse en producción con caché y red documentadas.

## Criterios de cierre de optimización
No declarar Core Web Vitals aprobados por una ejecución aislada de Lighthouse. Mantener evidencia de campo por URL/plantilla y país; corregir cada métrica que esté en estado needs improvement o poor.
