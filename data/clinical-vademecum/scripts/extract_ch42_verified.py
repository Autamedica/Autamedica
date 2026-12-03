#!/usr/bin/env python3
"""
Execute verified extraction and incremental merge for Goodman & Gilman 14e,
Chapter 42: Farmacoterapia de la inflamación, fiebre, dolor y gota (pp. 1537-1593).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from ch42_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch42_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402
from merge_chapter import apply_chapter_bundle  # noqa: E402

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 42 (pp. 1537-1593): 33 principios activos con "
    "monografía completa (salicilatos, paracetamol, acéticos, fenamatos, propiónicos, oxicams, "
    "coxibs y antigotosos/uricosúricos/uricasas), 11 familias primarias (+10 stubs de cruce), "
    "19 stubs de fármacos interactuantes diferidos a sus capítulos primarios, 74 interacciones "
    "PK/PD/mixtas con capa de guardia <5s, 42 reglas de contexto renal/hepático/pediátrico/"
    "embarazo/alergia/comorbilidad, 20 reacciones adversas relevantes y 13 alternativas "
    "terapéuticas justificadas con evidencia explícita sin inferencias no sustentadas."
)


def main() -> int:
    audit = apply_chapter_bundle(
        chapter_id="CH-42",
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
