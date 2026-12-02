#!/usr/bin/env python3
"""
Execute verified extraction and incremental merge for Goodman & Gilman 14e,
Appendix II: Interacciones farmacológicas (pp. 2977-2983).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from app02_data import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    FAMILIES,
    INGREDIENTS,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from merge_chapter import apply_chapter_bundle  # noqa: E402

VALIDATION_NOTES = (
    "Extracción completa verificada de Apéndice II (pp. 2977-2983, Ragueneau-Majlessi et al.): "
    "46 interacciones farmacocinéticas de magnitud crítica (AUCR ≥5 o ≤0.20) consolidadas de los "
    "Cuadros AII-1 y AII-2 sin duplicados semánticos (Atorvastatina+Rifampicina y Gemfibrozilo+Repaglinida "
    "unificados), 3 familias clasificadoras PK validadas (inhibidores CYP3A4, inhibidores P-gp e "
    "inductores fuertes CYP), 2 reglas globales de umbral AUCR y stubs de cruce hacia capítulos primarios."
)


def main() -> int:
    audit = apply_chapter_bundle(
        chapter_id="APP-02",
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
