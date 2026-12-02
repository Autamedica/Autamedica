#!/usr/bin/env python3
"""
Execute verified extraction and incremental merge for Goodman & Gilman 14e,
Chapter 30: Renina y angiotensina (pp. 1082-1123, Sriram & Insel).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from ch30_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch30_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402
from merge_chapter import apply_chapter_bundle  # noqa: E402

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 30 (pp. 1082-1123, Sriram & Insel): "
    "21 principios activos con monografía completa (11 IECA incluyendo enalaprilato IV, "
    "8 ARA2 actualizando valsartán desde stub, sacubitril-valsartán ARNi y aliskiren DRI; "
    "actualizando FAM-IECA y FAM-ARA2 desde stubs a familias validadas), 27 interacciones "
    "cardiovasculares críticas (bloqueo dual ONTARGET, ARNi+IECA angioedema, aliskiren+furosemida/P-gp, "
    "alteplasa/sitagliptina/everolimús+IECA angioedema, espironolactona/KCl hiperkalemia, litio/digoxina), "
    "10 reglas de contexto, 7 RAM y 6 alternativas terapéuticas justificadas."
)


def main() -> int:
    audit = apply_chapter_bundle(
        chapter_id="CH-30",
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
