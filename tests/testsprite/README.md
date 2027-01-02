# TestSprite QA — smoke público y suite staging segura (#1565)

Suite declarativa en [`suite.json`](./suite.json), ejecutada manualmente desde
GitHub Actions (`.github/workflows/testsprite-qa.yml`). Nunca corre en cada PR:
los créditos de TestSprite solo se gastan cuando el fundador despacha el
workflow a mano.

## Modos

| Modo | Target | Alcance | Login |
| --- | --- | --- | --- |
| `public-smoke` | `https://www.autamedica.com` (fijo en código) | `SMOKE-001`, `QA-001`, `QA-002` — solo lectura | Nunca. Sin credenciales. |
| `staging` | `STAGING_WEB_URL` (secreto) o input `staging_web_url` | `QA-001`…`QA-004` | Solo cuentas QA descartables del proyecto staging aislado. |

Guardas duras de staging (workflow + runner):

- Ref y actor: solo dispatches desde `main` por el actor fundador
  `ecucondorSA`, con frase de confirmación
  `I_APPROVE_TESTSPRITE_STAGING_QA` y entorno de GitHub `staging`.
- Se rechazan hosts de producción (`*.autamedica.com`) y la ref de Supabase
  de producción (`qxjjrpksmwwrmubhvjew`).
- Si `STAGING_PUBLIC_SUPABASE_URL` está presente, debe ser exactamente el
  proyecto staging aislado `https://qqevyncgnanpmvauehys.supabase.co`.
- `QA-004` (receta) se detiene antes de crear/emitir/dispensar: verifica que
  el área de recetas cargue para el médico QA. El flujo mutante completo de
  receta sigue cubierto por el E2E gateado existente, no por TestSprite.

## Secretos (solo nombres; valores nunca en el repo ni en chat)

| Nombre | Estado | Uso |
| --- | --- | --- |
| `TESTSPRITE_API_KEY` | **No existe todavía — bloqueo concreto** | Key de TestSprite. Debe crearla el fundador como secreto privado de GitHub Actions con el valor del dashboard de TestSprite. Este cambio no crea secretos ni inventa valores: sin ese secreto el workflow falla rápido nombrándolo y gasta 0 créditos. |
| `DOCTOR_DEMO_EMAIL` / `DOCTOR_DEMO_PASSWORD` | Existen (repo) | Cuenta médico QA descartable para `QA-003`/`QA-004`. Debe existir en el Supabase staging aislado (`qq…`), nunca una cuenta de paciente real ni solo-prod. |
| `STAGING_WEB_URL` | Referenciado por workflows existentes | URL web de staging para el modo `staging`. |
| `STAGING_PUBLIC_SUPABASE_URL` | Referenciado por workflows existentes | Verificación de aislamiento del proyecto staging. |

## Créditos por run

Cada corrida deja `report.md` + `results.json` como artefacto del workflow y
en el step summary: modo, host destino, casos, commit, hora y las líneas de
créditos **reportadas por la salida de la herramienta** en esa corrida. Si la
herramienta no reporta créditos, el reporte lo dice explícitamente; ningún
saldo se inventa. Referencia histórica de la issue: el smoke manual
`SMOKE-001` pasó 1/1 consumiendo ~6.8 créditos (148.8 → 142).

## Ejecución del runner

`scripts/qa/testsprite/run-suite.mjs` habla con el servidor MCP de TestSprite
(`@testsprite/testsprite-mcp`) por stdio/JSON-RPC, descubre la herramienta de
testcase desde `tools/list` y, si no hay una única e inequívoca, se detiene
sin gastar créditos listando lo descubierto. Las credenciales viajan solo por
entorno, nunca como argumentos ni al reporte (con redacción defensiva).
