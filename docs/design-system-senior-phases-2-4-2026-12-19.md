# Design System Senior — Fases 2, 3, 4 + Motion Clínico & Figma Code Connect (Web + Tokens Compartilhados)

- **Fecha:** 2026-12-19
- **Owner:** Equipo Frontend / Eduardo Marques
- **TTL:** 90 días (revisar 2027-03-19)
- **Branch:** `feat/design-system-senior-phases-2-4`
- **PR:** `#1154`
- **Base verificada:** `main...origin/main` (worktree limpio en `slot=default`)

---

## 1. Alcance por fase

### Fase 1 (base existente verificada en `main`)
- Paleta base blanco + texto negro + acento celeste (`--au-accent`, `--au-accent-text`) en `apps/web/src/styles/globals.css`, `apps/web/src/styles/auth.css` (`#1142`), `apps/web/src/styles/onboarding.css` (`#1144`) y `packages/ui/src/tokens/`.
- Fundamento Android en `apps/android/docs/UI_REDESIGN_PHASE0_INVENTORY.md` y `AutamedicaTokens.kt`.

### Fase 2 — Tokens semánticos, componentes reutilizables, estados y paridad ES/PT (`bd67811e`)
- **Tokens semánticos verificados WCAG 2.1 AA:**
  - `packages/ui/src/tokens/colors.ts`, `packages/ui/src/tokens/index.ts`, `packages/ui/src/index.ts`: exportación de `semanticTokens` (`light` + `dark` clínico para videoconsulta).
  - `apps/web/src/styles/globals.css`: variables semánticas `--au-text-muted`, `--au-border-strong`, `--au-border-interactive`, `--au-focus-ring`, `--au-touch-min`, pares de estado (`success`, `warning`, `danger`, `info`, `disabled`) y alcance oscuro `[data-au-theme="dark"]`.
- **Paridad i18n ES/PT + formatos locales:**
  - `apps/web/src/i18n/formatters.ts`: `formatPlural` (`Intl.PluralRules` con `zero`/`one`/`other`), `formatLocalDate` (`es-AR`/`pt-BR`) y `formatLocalCurrency` (`ARS`/`BRL`).
  - `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/pt.ts`: bloque completo `ui.states`, `ui.forms` y `ui.designSystem` con 100% paridad de claves.
- **Componentes reutilizables y estados obligatorios:**
  - Nuevo `apps/web/src/components/ui/StateFeedback.tsx` cubriendo `loading`, `empty`, `error` con reintento, `success`, `offline` y `forbidden`.
  - Actualización retrocompatible con accesibilidad AA y soporte ES/PT en `ButtonAM.tsx`, `InputAM.tsx`, `ErrorState.tsx`, `EmptyState.tsx`, `LoadingState.tsx`, `Skeleton.tsx` y `apps/web/src/components/ui/index.ts`.

### Fase 3 — Prototipos navegables y workbench integrado (`27a78715`)
- `apps/web/src/components/ui/design-system/FlowPrototypes.tsx`: 4 prototipos navegables por teclado (`ArrowLeft`/`ArrowRight`/`Home`/`End`):
  1. **Acceso y roles:** selector `radiogroup` (Paciente, Médico, Farmacia, Empresa) + validación accesible de correo.
  2. **Turno paciente:** pluralización dinámica (`0`/`1`/`N`), moneda local (`ARS`/`BRL`), fecha regional, selector de horario y confirmación.
  3. **Guardia y receta:** validación de medicamento + posología y confirmación de emisión electrónica.
  4. **Videoconsulta oscura:** superficie clínica `[data-au-theme="dark"]`, toggles de micrófono/cámara, botón de corte destacado y simulación de caída de red (`offline`).
- `apps/web/src/components/ui/design-system/DesignSystemWorkbench.tsx`: workbench completo con selector en vivo `ES`/`PT`, cambio `light`/`dark`, previsualización `desktop`/`mobile (375px)`, swatches copiables con anuncio `aria-live`, sandbox de validación DNI/CPF y matriz interactiva de los 8 estados obligatorios.
- Exportado desde el barrel público `apps/web/src/components/ui/index.ts` (contrato `platform-core-public`).

### Fase 4 — Storybook, tests automatizados y documentación (`dcb88b19`)
- `apps/web/.storybook/preview.ts`: controles globales de toolbar para `locale` (`es`/`pt`) y `auTheme` (`light`/`dark`) con decorador tipado sin JSX.
- Stories integradas en `apps/web/src/stories/ui/`: `StateFeedback.stories.tsx`, `FormValidationAM.stories.tsx`, `DesignSystemWorkbench.stories.tsx`.
- Suite Vitest (`happy-dom`) en `apps/web/src/lib/__tests__/design-system-senior.test.ts`.

---

## 2. Capa de Motion Clínico (`e5ec936b`)

- **Decisión de dependencia:** reutilización de **`framer-motion` (`^12.23.12`)** ya instalado en `apps/web/package.json` y declarado como `peerDependency` opcional en `packages/ui/package.json`, evitando alterar `pnpm-lock.yaml` ni romper `--frozen-lockfile`.
- **Tokens compartidos framework-agnostic:**
  - `packages/ui/src/tokens/motion.ts` (re-exportado en `@autamedica/ui`): `motionDuration` (`0ms`–`450ms`), `motionEasing` (`standard`, `editorial`, `exit`, `linear`), `motionSpring`, `motionDistance`, `reducedMotionTransition` (`duration: 0`).
  - `apps/web/src/styles/globals.css`: variables `--au-duration-*` y `--au-ease-*` en `:root`, colapsadas a `0ms` bajo `@media (prefers-reduced-motion: reduce)`.
- **Primitivas WCAG reduced-motion:**
  - `apps/web/src/components/ui/motion/MotionPrimitives.tsx`: `MotionProvider` (`MotionConfig reducedMotion="user" | "always"`), `MotionStatePanel` (transición de entrada sin `AnimatePresence mode="wait"` para no retrasar el montaje de `tabpanel` ni bloquear teclado/foco), `MotionFeedbackContainer`, `getMotionTransition`, `createStatePanelVariants` y `useEffectiveReducedMotion`.
  - Integrado en `StateFeedback.tsx`, `FlowPrototypes.tsx` y `DesignSystemWorkbench.tsx` (incluye toggle **Reduced Motion** en la barra fija, sección `#motion` con replay y paridad ES/PT completa).
  - Storybook: `apps/web/src/stories/ui/MotionSystem.stories.tsx` (ES/PT estándar + reduced motion) y story `WorkbenchReducedMotionPT`.

---

## 3. Figma Code Connect listo para vincular (sin URLs/node IDs inventados)

Tras auditar `11/11` fuentes documentales y de configuración del repositorio, no existen URLs ni node IDs reales de Figma en el repo (`0/11`). Se entrega la estructura completa lista para publicación con placeholder único documentado y cero impacto sobre `pnpm-lock.yaml`:

- **`figma.config.json`** (raíz del repo): parser `react`, `include: ["apps/web/src/components/ui/figma/**/*.figma.tsx"]`, `importPaths` (`@/components/ui/*`) y `documentUrlSubstitutions` con clave única por componente.
- **`apps/web/src/types/figma-code-connect.d.ts`**: declaración tipada de `@figma/code-connect` sin `any` para que `tsc`, `astro check` y `eslint` validen los archivos `*.figma.tsx` antes de instalar `@figma/code-connect` en el lockfile.
- **5 archivos declarativos en `apps/web/src/components/ui/figma/`:**

| Componente | Archivo Code Connect | Clave de sustitución | Placeholder único documentado |
|---|---|---|---|
| `ButtonAM` | `apps/web/src/components/ui/figma/ButtonAM.figma.tsx` | `<FIGMA_BUTTON_AM>` | `REPLACE_WITH_FIGMA_FILE_URL?node-id=REPLACE_NODE_ID_BUTTON_AM` |
| `InputAM` | `apps/web/src/components/ui/figma/InputAM.figma.tsx` | `<FIGMA_INPUT_AM>` | `REPLACE_WITH_FIGMA_FILE_URL?node-id=REPLACE_NODE_ID_INPUT_AM` |
| `StateFeedback` | `apps/web/src/components/ui/figma/StateFeedback.figma.tsx` | `<FIGMA_STATE_FEEDBACK>` | `REPLACE_WITH_FIGMA_FILE_URL?node-id=REPLACE_NODE_ID_STATE_FEEDBACK` |
| `Skeleton` / `SkeletonCard` / `SkeletonDashboard` | `apps/web/src/components/ui/figma/Skeleton.figma.tsx` | `<FIGMA_SKELETON>` | `REPLACE_WITH_FIGMA_FILE_URL?node-id=REPLACE_NODE_ID_SKELETON` |
| `DesignSystemWorkbench` / `FlowPrototypes` | `apps/web/src/components/ui/figma/DesignSystemWorkbench.figma.tsx` | `<FIGMA_WORKBENCH>` | `REPLACE_WITH_FIGMA_FILE_URL?node-id=REPLACE_NODE_ID_WORKBENCH` |

### Cómo vincular con el archivo real de Figma (cuando exista)
1. Sustituir cada valor `REPLACE_WITH_FIGMA_FILE_URL?node-id=REPLACE_NODE_ID_*` en `figma.config.json` por la URL real del componente en Figma (`Copy link to selection`).
2. Instalar CLI en desarrollo (`pnpm add -D -w @figma/code-connect`) y autenticar con `FIGMA_ACCESS_TOKEN` en entorno local seguro (nunca commitear tokens).
3. Validar y publicar con `pnpm exec figma connect parse` y `pnpm exec figma connect publish`.

---

## 4. Contrato de accesibilidad implementado

- **Semántica HTML5:** landmarks `header`, `nav`, `main#ds-main`, `footer` y enlace `.skip-nav`.
- **Asociación de errores y ayuda:** `InputAM` enlaza `label[for]` + `aria-invalid="true"` + `aria-describedby` hacia `hint`, `error` (`role="alert"`, `aria-live="assertive"`) o `success` (`role="status"`, `aria-live="polite"`).
- **Disabled explicativo:** `ButtonAM` soporta `disabledReason` enlazado por `aria-describedby` y `loading` con `aria-busy="true"` y etiqueta localizada.
- **Teclado y foco:** tabs con roving `tabIndex`, flechas laterales, `Home`/`End` y anillos `focus-visible` con `--au-focus-ring`.
- **Objetivos táctiles y movimiento reducido:** botones e inputs interactivos con `min-h-[44px]`, `prefers-reduced-motion` en CSS y `MotionProvider`/`MotionStatePanel` resolviendo en `0ms`.

---

## 5. Bloqueo exacto de allowlist MCP (`.astro`) y paso pendiente

Al intentar integrar `apps/web/src/pages/design-system.astro` mediante `Termux Gemini Mcp`, la herramienta `replace_text` devolvió:

```text
status_code: INVALID_REQUEST
error_message: write extension not allowlisted
```

Para conectar la ruta estática `/design-system` al nuevo `DesignSystemWorkbench` (ya integrado y navegable en Storybook), aplicar fuera de la restricción `.astro`:

```astro
---
import '../styles/globals.css';
import { DesignSystemWorkbench } from '../components/ui/design-system/DesignSystemWorkbench';

export const prerender = true;
---
```

Y reemplazar `<style>...</style>` y `<body>...</body>` por:

```html
<body class="antialiased">
  <DesignSystemWorkbench client:load />
</body>
```

---

## 6. Verificación y checks (denominadores reales)

- **Ejecución local vía Termux MCP:** `0/5` comandos locales ejecutados (`lint`, `typecheck`, `tests`, `build`, capturas ES/PT) porque la allowlist de `Termux Gemini Mcp` no expone ejecución de shell.
- **Checks de CI consultados vía MCP:** `0/7` consultados directamente (la allowlist MCP no expone `gh pr checks`).
- **Validación autoritativa:** GitHub Actions en el PR `#1154` (`Build`, `Lint`, `Tests`, `QA Coverage Matrix`, `QA Layer 1 Critical Paths`, `SEO Contract`, `PR Governance`).
- **Comandos reproducibles en entorno local con pnpm:**
  - `pnpm build:packages:core`
  - `pnpm --filter @autamedica/web exec vitest run src/lib/__tests__/design-system-senior.test.ts`
  - `pnpm --filter @autamedica/web check`
  - `pnpm --filter @autamedica/web lint`
  - `pnpm --filter @autamedica/web storybook`
