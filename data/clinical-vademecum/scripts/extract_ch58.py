#!/usr/bin/env python3
"""
Execute verified extraction and incremental merge for Goodman & Gilman 14e,
Chapter 58: Fármacos que alteran la envoltura celular: antibacterianos
β-lactámicos, glucopéptidos y lipopéptidos (pp. 2143-2178, Conan MacDougall).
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
from ch58_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch58_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

# Override hardcoded worktree path in merge_chapter so execution works in any isolated worktree.
merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = DATA_DIR / "tables"
merge_chapter.CHAPTERS_DIR = DATA_DIR / "chapters"
merge_chapter.INVENTORY_JSON = DATA_DIR / "master_inventory.json"

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 58 (pp. 2143-2178, Conan MacDougall): "
    "45 principios activos con monografía validada (completando DRG-AMPICILINA y DRG-PENICILINA-G "
    "desde stubs + 43 nuevos cubriendo penicilinas, cefalosporinas, carbapenémicos, aztreonam, "
    "glucopéptidos/lipoglucopéptidos, daptomicina y bacitracina; 23 con dosis adulto explícita en "
    "Goodman 14e y 22 sin dosis numérica adulto dejadas en NULL para respeto estricto del guard de dosis), "
    "actualizando FAM-BETALACTAMICOS + 6 familias de Cap. 58 + 1 familia stub (FAM-AMINOGLUCOSIDOS) y "
    "4 stubs de cruce (ácido valproico, gentamicina, clindamicina, dexametasona); "
    "27 interacciones verificadas sin duplicar pares de Cap. 42, 23 reglas de contexto (alergia/cadenas "
    "laterales, neonatos/bilirrubina, CrCl <30 daptomicina, nefropatía/convulsiones, neumonía/surfactante), "
    "17 RAM y 15 alternativas terapéuticas justificadas."
)


def main() -> int:
    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-58",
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
