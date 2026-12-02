# Cobertura del Capítulo 1 — Goodman & Gilman, 14.ª Edición

**Estado:** `EXTRACTED_REVIEW_REQUIRED` | **Modo:** `LIGHTWEIGHT_CLINICAL_UTILITY` | **Revisión clínica:** `0` | **Producción:** `false`

## 1. Delimitación Física Verificada

| Campo                                     | Valor verificado                                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Título real del capítulo                  | Descubrimiento de fármacos: de las plantas medicinales al diseño de fármacos asistido por computadora |
| Páginas físicas PDF (1-based)             | **2 a 36** (35 páginas totales)                                                                       |
| Numeración interna impresa                | `Page 1 / 35` a `Page 35 / 35` (offset físico = `+1`)                                                 |
| Inicio del Capítulo 2 (_Farmacocinética_) | Página física **37** (`Page 1 / 39`)                                                                  |
| Extracción local de verificación          | `chapters\chapter-01\source-extract-ch01.local.txt`                                                   |

## 2. Resumen de Extracción Clínica (Alta Señal)

- **Bloque A (Criterio de evidencia y límites regulatorios):** 7 afirmaciones (`GG14-CH01-CLM-001` a `007`).
- **Bloque B (Modalidades terapéuticas e impacto práctico):** 5 afirmaciones (`GG14-CH01-CLM-008` a `012`).
- **Bloque C (Señales de seguridad y límites de traslación):** 4 afirmaciones (`GG14-CH01-CLM-013` a `016`).
- **Bloque D (Puente estructural e interacciones):** 4 hooks diferidos (`GG14-CH01-HOOK-001` a `004`) y **1 interacción explícita de reversión química** (`GG14-CH01-INT-001`: `sugammadex` -> `rocuronio`, pág. física 7).
- **Evidencias registradas:** 17 registros únicos distribuidos en **16 páginas físicas distintas** (págs. 5, 6, 7, 8, 9, 18, 19, 20, 21, 22, 23, 24, 26, 27, 28, 29).

## 3. Secciones Descartadas por Baja Utilidad en Guardia

| Páginas físicas PDF | Contenido del capítulo                                                                                                                                 | Motivo de descarte                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| 2–3                 | Portadilla, introducción histórica de 1941 y lista de abreviaturas                                                                                     | Contexto editorial sin reglas clínicas                                  |
| 3–4                 | Experiencias iniciales con plantas medicinales e historia de tintes (Ehrlich, Domagk)                                                                  | Relato histórico sin aplicabilidad directa en guardia                   |
| 10–18               | Química farmacológica, HTS, SAR, FBDD, DEL, organoides, similitud química, docking, simulaciones moleculares e IA en descubrimiento                    | Metodología de I+D preclínico y química computacional                   |
| 24–28 (parcial)     | Economía de precios de medicamentos, Ley Bayh-Dole, publicidad farmacéutica, injusticia global (salvo genéricos, biosimilares y responsabilidad legal) | Política económica/industrial sin impacto en decisión terapéutica aguda |
| 30–36               | Agradecimientos y Bibliografía completa                                                                                                                | Referencias bibliográficas                                              |

## 4. Reglas Clínicas Diferidas a Capítulos Posteriores

El Capítulo 1 no desarrolla ecuaciones farmacocinéticas, tablas de interacciones CYP/UGT ni protocolos de ajuste renal/hepático. Dichas reglas quedan vinculadas mediante `deferred_clinical_rules_hooks` a:

- **Capítulo 2 (págs. 37–75):** Farmacocinética (absorción, distribución, metabolismo, eliminación, biodisponibilidad, $t_{1/2}$, $CL$, $V_d$, ajuste de dosis).
- **Capítulo 3 (págs. 76–137):** Farmacodinamia (agonismo/antagonismo, margen terapéutico, tolerancia).
- **Capítulos 4–5 (págs. 138–212):** Transportadores de membrana y metabolismo enzimático (motor de interacciones PK).
- **Capítulos 7–9 (págs. 234–303):** Farmacogenética, farmacovigilancia poscomercialización y toxicología clínica.
- **Interacciones CYP/transportadores en Cap. 1:** `0` (no se inventaron pares no documentados en el texto).
