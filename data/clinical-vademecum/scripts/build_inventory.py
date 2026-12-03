#!/usr/bin/env python3
"""
Build the complete master inventory from the extracted Goodman & Gilman 14e PDF TOC.
Classifies all 76 chapters + 2 appendices into Guardia-first priority waves.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
import fitz

PDF_PATH = Path(
    "/root/.gemini/antigravity-cli/brain/57083f4e-1de1-4c36-b1c0-46ff59970959"
    "/scratch/goodman_source/Goodman & Gilman Las Bases Farmacologicas de la Terapeutica 14a Edicion.pdf"
)
DATA_DIR = Path("/root/Autamedica-src/.vademecum-worktree/data/clinical-vademecum")

# Guardia-first prioritization waves:
# - wave_0_appendices: Cross-reference PK tables & high-AUCR clinical interactions
# - wave_1_guardia_critical: Highest ER/urgent-care/telemedicine prescribing volume & acute iatrogenic risk
# - wave_2_specialty_clinical: Clinical pharmacotherapy by specialty/organ system
# - wave_3_foundational_pk_pd: General pharmacology, signaling, transporters, environmental/oncology basics
WAVE_1_CHAPTERS = {
    14: ["guardia_cardiovascular_urgencias", "adrenérgicos_vasopresores_betabloqueantes"],
    18: ["salud_mental_guardia", "depresión_ansiedad_riesgo_serotoninérgico"],
    19: ["salud_mental_guardia", "psicosis_manía_litio_qt"],
    20: ["neurología_guardia", "epilepsia_anticonvulsivantes_inductores"],
    22: ["guardia_urgencias", "hipnóticos_sedantes_benzodiacepinas"],
    23: ["dolor_guardia", "opioides_depresión_respiratoria_naloxona"],
    25: ["procedimientos_guardia", "anestésicos_locales_toxicidad_sistémica"],
    29: ["cardiorenal_guardia", "diuréticos_electrolitos_triple_whammy"],
    30: ["cardiovascular_guardia", "ieca_ara2_hiperkalemia_embarazo"],
    31: ["cardiovascular_guardia", "cardiopatía_isquémica_nitratos_antianginosos"],
    32: ["cardiovascular_guardia", "hipertensión_crisis_hipertensivas"],
    33: ["cardiovascular_guardia", "insuficiencia_cardiaca"],
    34: ["cardiovascular_guardia", "antiarrítmicos_prolongación_qt_amiodarona"],
    36: ["hematología_guardia", "anticoagulantes_antiagregantes_sangrado"],
    42: ["dolor_fiebre_inflamación_guardia", "aines_paracetamol_gota_colchicina"],
    43: ["alergia_urgencias", "antihistamínicos_anafilaxia_bradicinina"],
    44: ["respiratorio_guardia", "asma_epoc_broncodilatadores_corticoides_inhalados"],
    50: ["endocrino_guardia", "corticoides_sistémicos_insuficiencia_suprarrenal"],
    51: ["metabolismo_guardia", "insulinas_antidiabéticos_hipoglucemia_cetoacidosis"],
    53: ["gastroenterología_guardia", "ibp_antiácidos_gastroprotección_hda"],
    54: ["gastroenterología_guardia", "antieméticos_procinéticos_antidiarreicos_qt"],
    57: ["infectología_guardia", "fluoroquinolonas_tmpsmx_metronidazol"],
    58: ["infectología_guardia", "betalactámicos_alergia_cruzada_vancomicina"],
    59: ["infectología_guardia", "aminoglucósidos_nefrotoxicidad_antisépticos_itu"],
    60: ["infectología_guardia", "macrólidos_tetraciclinas_clindamicina_linezolid"],
}

WAVE_3_CHAPTERS = {
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 16, 17, 38, 41, 46, 56, 69
}


def classify_wave(ch_num: int | None, is_appendix: bool) -> tuple[str, list[str]]:
    if is_appendix:
        return "wave_0_appendices", ["referencia_cruzada_pk_interacciones"]
    assert ch_num is not None
    if ch_num in WAVE_1_CHAPTERS:
        return "wave_1_guardia_critical", WAVE_1_CHAPTERS[ch_num]
    if ch_num in WAVE_3_CHAPTERS:
        return "wave_3_foundational_pk_pd", ["fundamentos_y_toxicología_o_onco_general"]
    return "wave_2_specialty_clinical", ["farmacoterapia_clínica_especialidad"]


def main() -> None:
    if not PDF_PATH.exists():
        raise FileNotFoundError(f"PDF not found: {PDF_PATH}")

    doc = fitz.open(str(PDF_PATH))
    toc = doc.get_toc()
    raw_entries = [
        (title.strip(), page)
        for _lvl, title, page in toc
        if page > 0 and (title.startswith("CAPÍTULO") or title.startswith("APÉNDICE"))
    ]

    chapters = []
    for idx, (title, start_page) in enumerate(raw_entries):
        end_page = raw_entries[idx + 1][1] - 1 if idx + 1 < len(raw_entries) else doc.page_count
        is_appendix = title.startswith("APÉNDICE")
        ch_num = None
        if not is_appendix:
            prefix = title.split("_", 1)[0].replace("CAPÍTULO", "").strip()
            ch_num = int(prefix)
            cid = f"CH-{ch_num:02d}"
        else:
            roman = title.split("_", 1)[0].replace("APÉNDICE", "").strip()
            app_num = 1 if roman == "I" else 2
            cid = f"APP-{app_num:02d}"

        wave, domains = classify_wave(ch_num, is_appendix)
        clean_title = title.replace("_", ":", 1).replace("_", ", ")

        chapters.append(
            {
                "id": cid,
                "chapter_number": ch_num,
                "is_appendix": is_appendix,
                "title": clean_title,
                "pdf_page_start": start_page,
                "pdf_page_end": end_page,
                "page_count": end_page - start_page + 1,
                "guardia_wave": wave,
                "guardia_domains": domains,
                "status": "pending",
                "drugs_extracted": 0,
                "interactions_count": 0,
                "context_rules_count": 0,
                "adverse_rx_count": 0,
                "alternatives_count": 0,
                "validation_notes": None,
                "bibliographic_ref": (
                    f"Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
                    f"{clean_title}, pp. PDF {start_page}–{end_page}."
                ),
            }
        )

    total_pages = sum(c["page_count"] for c in chapters)
    inventory = {
        "schema_version": "2.0-guardia",
        "source_document": {
            "title": doc.metadata.get("title") or "Goodman & Gilman 14ª Edición",
            "pdf_filename": PDF_PATH.name,
            "total_pdf_pages": doc.page_count,
            "indexed_chapter_pages": total_pages,
            "total_units": len(chapters),
            "chapters_count": sum(1 for c in chapters if not c["is_appendix"]),
            "appendices_count": sum(1 for c in chapters if c["is_appendix"]),
        },
        "coverage": {
            "completed_units": 0,
            "pending_units": len(chapters),
            "completed_pages": 0,
            "unit_coverage_pct": 0.0,
            "page_coverage_pct": 0.0,
            "wave_1_completed": 0,
            "wave_1_total": sum(1 for c in chapters if c["guardia_wave"] == "wave_1_guardia_critical"),
        },
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "units": chapters,
    }

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    out_json = DATA_DIR / "master_inventory.json"
    out_json.write_text(json.dumps(inventory, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {out_json} with {len(chapters)} units ({total_pages} indexed pages).")


if __name__ == "__main__":
    main()
