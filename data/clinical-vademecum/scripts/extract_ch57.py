#!/usr/bin/env python3
"""
Execute verified extraction and incremental merge for Goodman & Gilman 14e,
Chapter 57: Fármacos que alteran el DNA: sulfonamidas, quinolonas y
nitroimidazoles (pp. 2127-2142, Conan MacDougall).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRIPTS_DIR.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
from ch57_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch57_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

# Override hardcoded worktree path in merge_chapter so execution works in any isolated worktree.
merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = DATA_DIR / "tables"
merge_chapter.CHAPTERS_DIR = DATA_DIR / "chapters"
merge_chapter.INVENTORY_JSON = DATA_DIR / "master_inventory.json"

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 57 (pp. 2127-2142, Conan MacDougall): "
    "17 principios activos con monografía validada (completando DRG-COTRIMOXAZOL, "
    "DRG-CIPROFLOXACINA y DRG-METRONIDAZOL desde stubs + 14 nuevos cubriendo sulfonamidas, "
    "trimetoprima y quinolonas/fluoroquinolonas; 9 con dosis adulto explícita en Goodman 14e "
    "y 8 sin dosis numérica adulto dejadas en NULL para respeto estricto del guard de dosis), "
    "3 familias nuevas de Cap. 57 (FAM-SULFONAMIDAS, FAM-FLUOROQUINOLONAS, FAM-NITROIMIDAZOLES) "
    "+ 1 familia stub (FAM-CATIONES-ANTIACIDOS en CH-53) + 3 stubs de cruce (tinidazol CH-67, "
    "doxiciclina CH-60, azitromicina CH-60); 29 interacciones verificadas sin duplicar pares de "
    "APP-02 ni Cap. 36 (incluyendo cruces con CH-30 IECA/ARA2, CH-36 warfarina, CH-42 AINEs y "
    "CH-50 corticoesteroides), 21 reglas de contexto, 16 RAM y 10 alternativas terapéuticas justificadas."
)


def main() -> int:
    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-57",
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
