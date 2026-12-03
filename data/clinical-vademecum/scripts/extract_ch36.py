#!/usr/bin/env python3
"""
Execute verified extraction and incremental merge for Goodman & Gilman 14e,
Chapter 36: Coagulación sanguínea y fármacos anticoagulantes, fibrinolíticos y
antiagregantes plaquetarios (pp. 1316-1354, Jeffrey I. Weitz).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from ch36_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch36_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402
from merge_chapter import apply_chapter_bundle  # noqa: E402

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 36 (pp. 1316-1354, Jeffrey I. Weitz): "
    "36 principios activos con monografía completa (actualizando warfarina, dabigatrán y clopidogrel "
    "desde stubs a monografías validadas), 12 familias de anticoagulantes/fibrinolíticos/antídotos/"
    "antiagregantes, 52 interacciones clínicas y PK (sin duplicar pares de Cap. 42 ni Apéndice II), "
    "20 reglas de contexto paciente (TIH, CrCl, embarazo, Cuadro 36-3, prótesis mecánicas/SAF, ABC apixabán), "
    "10 RAM críticas y 12 alternativas terapéuticas justificadas."
)


def main() -> int:
    audit = apply_chapter_bundle(
        chapter_id="CH-36",
        families=FAMILIES,
        ingredients=INGREDIENTS,
        interactions=INTERACTIONS,
        context_rules=CONTEXT_RULES,
        adverse_reactions=ADVERSE_REACTIONS,
        alternatives=THERAPEUTIC_ALTERNATIVES,
        validation_notes=VALIDATION_NOTES,
    )
    print(json.dumps(audit, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
