"""
Verified pharmacological families (3) and primary active ingredients (12 new;
13 total with pre-existing published DRG-N-ACETILCISTEINA untouched) extracted
from Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.,
Chapter 76: Toxicología ambiental (Allison K. Ehrlich, pp. PDF 2822-2880;
Cuadro de resumen de fármacos pp. 2873-2875; cross-references to Cap. 9
pp. 297-299 and Cap. 45 p. 1701).

Dosing source breakdown (12 new active ingredients — dose gate intact):
- 3 with direct numeric adult dosing from Goodman & Gilman 14e (`Goodman 14e`):
  DRG-PENICILAMINA, DRG-TRIENTINA, DRG-DEFEROXAMINA.
- 3 with Goodman-NULL filled strictly from openFDA monotherapy labels (`FDA label`,
  with verified set_id and effective date):
  DRG-EDETATO-CALCIO-DISODICO, DRG-DEFERASIROX, DRG-DEFERIPRONA.
- 1 with Goodman-NULL and HTTP 404 in openFDA filled strictly from DailyMed SPL
  (`DailyMed`, with verified set_id and published date):
  DRG-DIMERCAPROL.
- 5 explicitly blocked in NULL (`guardia_adult_dosing = None`, `dosing_source = None`):
  DRG-SUCCIMERO (pediatric-only FDA indication/regimen; off-label in adults without
  approved adult dosing regimen in Goodman or Chemet Sec. 2),
  DRG-DMPS (approved in Germany / US compounding; no dose in Goodman, 404 openFDA/0 DailyMed),
  DRG-EDETATO-DISODICO (withdrawn/hypocalcemic tetany warning only; no therapeutic dose),
  DRG-N-ACETILPENICILAMINA (unapproved derivative; no dose in Goodman, 404 openFDA/0 DailyMed),
  DRG-OLTIPRAZ (phase II investigational chemopreventive; no approved indication/label).
"""

from __future__ import annotations

REF_CH76 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 76 (Allison K. Ehrlich)"
)

FAMILIES: list[dict] = [
    {
        "id": "FAM-QUELANTES-METALES-PESADOS",
        "name_es": "Quelantes de metales pesados (plomo, arsénico, mercurio y oro)",
        "parent_family_id": None,
        "source_chapter_id": "CH-76",
        "source_pages": "2822-2823, 2844, 2848, 2852, 2855-2860, 2874",
        "category": "Toxicología clínica - Antídoto quelante de metales pesados",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Forman complejos de coordinación estables (generalmente anillos de 5 o 6 "
            "elementos mediante grupos carboxilato o sulfhidrilo) con cationes metálicos "
            "tóxicos (Pb2+, As3+, Hg2+, Au), impidiendo o revirtiendo su unión a ligandos "
            "biológicos esenciales y facilitando la excreción urinaria o biliar del quelato "
            "hidrosoluble (pp. 2855-2860)."
        ),
        "class_guardia_alerts": [
            (
                "La medida primaria en toda intoxicación por metales es eliminar la fuente "
                "de exposición; la quelación solo está recomendada en intoxicación aguda o "
                "carga crítica (p. ej. plombemia >45 mcg/dL en niños o >60 mcg/dL en adultos) "
                "y carece de beneficio clínico en exposiciones crónicas de bajo nivel (pp. 2839, 2844, 2856)."
            ),
            (
                "Los quelantes lipofílicos o mal seleccionados pueden movilizar metales hacia "
                "el SNC (dimercaprol en exposición crónica; CaNa2EDTA solo en encefalopatía "
                "plúmbica) o formar complejos nefrotóxicos (dimercaprol con hierro, cadmio o "
                "selenio) (pp. 2844, 2856, 2859)."
            ),
            (
                "NUNCA confundir edetato de calcio disódico (CaNa2EDTA) con edetato disódico "
                "(Na2EDTA), cuya infusión IV rápida provoca tetania hipocalcémica letal (p. 2859)."
            ),
        ],
        "cross_reactivity_notes": (
            "No existe reactividad cruzada química obligada entre policarboxilatos (CaNa2EDTA) "
            "y ditioles (dimercaprol, succímero, DMPS). Dimercaprol contiene vehículo de aceite "
            "de cacahuate (contraindicado en alergia al maní); succímero puede provocar "
            "erupciones mucocutáneas/urticaria que obligan a suspenderlo (pp. 2859-2860)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH76}, pp. 2855-2860, 2874.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-QUELANTES-COBRE",
        "name_es": "Quelantes de cobre (enfermedad de Wilson y quelación oral)",
        "parent_family_id": None,
        "source_chapter_id": "CH-76",
        "source_pages": "2861, 2874",
        "category": "Toxicología / Hepatología - Quelante oral de cobre",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Quelantes orales (penicilamina, trientina) que forman complejos hidrosolubles "
            "con el cobre acumulado en la enfermedad de Wilson (degeneración hepatolenticular) "
            "y promueven su eliminación urinaria; la penicilamina también quela mercurio, cinc "
            "y plomo y forma disulfuros solubles en cistinuria (p. 2861)."
        ),
        "class_guardia_alerts": [
            (
                "Administrar siempre con el estómago vacío (≥1 h antes o ≥2 h después de "
                "comidas) y separados de alimentos, antiácidos, hierro o suplementos minerales "
                "que bloquean su absorción gastrointestinal por quelación intraluminal (p. 2861)."
            ),
            (
                "La penicilamina exige monitorización estricta hemática, renal, cutánea y "
                "pulmonar por riesgo de agranulocitosis, anemia aplásica, síndrome nefrótico, "
                "síndrome de Goodpasture y lupus/miastenia inducidos; suplementar piridoxina "
                "25 mg/día (p. 2861)."
            ),
            (
                "La trientina es la alternativa oral en pacientes con enfermedad de Wilson "
                "intolerantes a penicilamina; vigilar deficiencia de hierro (separar hierro ≥2 h) "
                "(pp. 2861, 2874)."
            ),
        ],
        "cross_reactivity_notes": (
            "Penicilamina presenta reactividad cruzada alérgica con penicilina (reacciones "
            "urticariformes o maculopapulares con edema y fiebre hasta en 33% de pacientes); "
            "trientina no comparte estructura β-lactámica ni grupo sulfhidrilo y se emplea "
            "como alternativa en intolerantes a penicilamina (p. 2861)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH76}, pp. 2861, 2874.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-QUELANTES-HIERRO",
        "name_es": "Quelantes de hierro (intoxicación aguda y sobrecarga crónica)",
        "parent_family_id": None,
        "source_chapter_id": "CH-76",
        "source_pages": "2862, 2874-2875; Cap. 9 pp. 297-298; Cap. 45 p. 1701",
        "category": "Toxicología / Hematología - Quelante selectivo de hierro férrico",
        "clinical_domain": "hematology",
        "mechanism_of_action": (
            "Quelantes selectivos de hierro férrico (Fe3+) que retiran hierro libre, de "
            "ferritina y hemosiderina formando complejos hidrosolubles (deferoxamina parenteral, "
            "deferiprona oral) o neutros liposolubles con excreción biliar/fecal (deferasirox "
            "oral), sin remover hierro de hemoglobina ni citocromos (p. 2862)."
        ),
        "class_guardia_alerts": [
            (
                "La deferoxamina parenteral (IM en intoxicación aguda sin choque; IV ≤15 mg/kg/h "
                "solo si hay colapso cardiovascular; SC continua en sobrecarga crónica) sigue "
                "siendo primera línea; no se recomienda en hemocromatosis primaria (flebotomía "
                "de elección) (pp. 2862, 2874)."
            ),
            (
                "Los quelantes orales (deferasirox y deferiprona) NO reemplazan a deferoxamina "
                "en intoxicación aguda por hierro ni como primera línea general por alertas FDA "
                "graves: insuficiencia renal/hepática y hemorragia GI con deferasirox; "
                "agranulocitosis y neutropenia con deferiprona (pp. 2862, 2874-2875)."
            ),
            (
                "No combinar quelantes de hierro entre sí de forma rutinaria sin evidencia de "
                "seguridad; vigilar creatinina, transaminasas, recuento de neutrófilos y función "
                "visual/auditiva (p. 2862)."
            ),
        ],
        "cross_reactivity_notes": (
            "Estructuras químicas distintas (hidroxamato sideróforo en deferoxamina, triazol "
            "tridentado en deferasirox, hidroxipiridinona bidentada en deferiprona): sin "
            "reactividad cruzada alérgica de clase documentada, aunque todos requieren vigilancia "
            "de hipersensibilidad y toxicidad orgánica específica (p. 2862)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH76}, pp. 2862, 2874-2875; Cap. 45 p. 1701.",
        "validation_status": "validated",
    },
]

INGREDIENTS: list[dict] = [
    # -------------------------------------------------------------------------
    # 1) QUELANTES DE METALES PESADOS (5 nuevos: 1 FDA, 1 DailyMed, 3 blocked NULL)
    # -------------------------------------------------------------------------
    {
        "id": "DRG-EDETATO-CALCIO-DISODICO",
        "inn_es": "Edetato de calcio disódico (CaNa2EDTA)",
        "inn_en": "Edetate calcium disodium",
        "dcb_pt": "Edetato de cálcio dissódico",
        "synonyms": [
            "CaNa2EDTA",
            "Ácido etilendiaminotetraacético de calcio disódico",
            "Versenato de calcio disódico",
            "EDTA cálcico disódico",
            "Calcium disodium edetate",
            "Calcium disodium versenate",
        ],
        "family_id": "FAM-QUELANTES-METALES-PESADOS",
        "pk_classifier_families": [],
        "category": "Quelante parenteral de metales pesados (intoxicación aguda por plomo)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2822, 2855, 2857-2859, 2874; Cap. 9 p. 298",
        "monograph_status": "validated_monograph",
        "guardia_priority": "critical",
        "guardia_clinical_indications": [
            "Intoxicación aguda por plomo con concentraciones sanguíneas elevadas (adultos BLL >60 mcg/dL o síntomas agudos; niños BLL >45 mcg/dL) (pp. 2839, 2844, 2858)",
            "Encefalopatía aguda por plomo en combinación con dimercaprol (vía IM preferida si hay edema cerebral) (pp. 2858-2859, 2874)",
            "Aumento de excreción urinaria de cromo tras exposición aguda a dosis altas si se administra oportunamente (p. 2855)",
        ],
        "mechanism_of_action": (
            "Quelante poliaminocarboxílico hexadentado que forma complejos estables con iones "
            "metálicos divalentes y trivalentes cuya afinidad por EDTA supera la del calcio "
            "(especialmente plomo, cinc, hierro y manganeso). Al estar cargado a pH fisiológico "
            "no penetra significativamente en las células y moviliza plomo principalmente desde "
            "el compartimento extracelular/óseo hacia excreción urinaria; no es eficaz in vivo "
            "para mercurio ni arsénico (pp. 2857-2858)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "<5% por vía oral (requiere administración parenteral IV o IM) (p. 2858)",
        "pk_half_life": "20 a 60 min tras administración intravenosa (p. 2858)",
        "pk_protein_binding": "En sangre se encuentra exclusivamente en plasma; distribución en líquidos extracelulares (~5% en LCR) (p. 2858)",
        "metabolism_pathway": "Degradación metabólica mínima o muy lenta; se elimina prácticamente sin cambios (p. 2858).",
        "elimination_route": "Excreción renal exclusiva por filtración glomerular (~50% en 1 h, >95% en 24 h); no modificada por pH urinario ni diuresis (p. 2858; FDA label).",
        "guardia_adult_dosing": (
            "Intoxicación por plomo en adultos asintomáticos (plombemia >20 a <70 mcg/dL): "
            "1000 mg/m²/día por infusión IV lenta (diluido en 250 a 500 mL de dextrosa 5% o "
            "NaCl 0.9% durante 8 a 12 h) o vía IM durante 5 días, seguido de pausa de 2 a 4 días "
            "(habitualmente 2 ciclos). En BLL >70 mcg/dL o síntomas/encefalopatía: asociar con "
            "dimercaprol y usar vía IM en encefalopatía manifiesta. En nefropatía plúmbica: "
            "500 mg/m² c/24 h × 5 días (creatinina 2 a 3 mg/dL), c/48 h × 3 dosis (creatinina "
            "3 a 4 mg/dL) o 1 vez/semana (creatinina >4 mg/dL) [FDA label: Edetate Calcium "
            "Disodium Injection, set_id 710a2c8c-3620-4f6f-b8fc-fb19ab9e9f22, eff. 2025-02-13]."
        ),
        "dosing_source": "FDA label",
        "renal_adjustment_summary": (
            "Contraindicado en anuria o nefropatía activa; excreción exclusivamente glomerular "
            "y riesgo dosis-dependiente de degeneración tubular proximal. Asegurar diuresis "
            "adecuada antes y durante el tratamiento, suspender inmediatamente si cesa el flujo "
            "urinario y reducir a 500 mg/m² según creatinina en nefropatía plúmbica (pp. 2858-2859; FDA label)."
        ),
        "hepatic_adjustment_summary": (
            "Sin metabolismo hepático relevante, pero la etiqueta FDA contraindica su uso en "
            "hepatitis activa; monitorizar función hepática basal y durante el ciclo (p. 2858; FDA label)."
        ),
        "pregnancy_lactation_summary": (
            "Teratógeno en animales de laboratorio, posiblemente por agotamiento de cinc; en "
            "embarazadas usar únicamente cuando los beneficios superen de forma contundente los "
            "riesgos (p. 2859)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": (
            f"{REF_CH76}, pp. 2855, 2857-2859, 2874; Cap. 9 p. 298; "
            "FDA label Edetate Calcium Disodium (set_id 710a2c8c-3620-4f6f-b8fc-fb19ab9e9f22, eff. 2025-02-13)."
        ),
        "validation_status": "validated",
    },
    {
        "id": "DRG-DIMERCAPROL",
        "inn_es": "Dimercaprol (BAL)",
        "inn_en": "Dimercaprol",
        "dcb_pt": "Dimercaprol",
        "synonyms": [
            "BAL",
            "Anti-lewisita británica",
            "British anti-Lewisite",
            "2,3-dimercapto-1-propanol",
            "BAL in Oil",
        ],
        "family_id": "FAM-QUELANTES-METALES-PESADOS",
        "pk_classifier_families": [],
        "category": "Quelante ditiólico intramuscular de metales pesados",
        "primary_chapter_id": "CH-76",
        "source_pages": "2822, 2858-2860, 2874; Cap. 9 p. 298",
        "monograph_status": "validated_monograph",
        "guardia_priority": "critical",
        "guardia_clinical_indications": [
            "Intoxicación aguda por arsénico, oro y sales inorgánicas de mercurio (máxima eficacia si se inicia rápidamente tras la exposición) (pp. 2859, 2874)",
            "Intoxicación aguda grave por plomo y encefalopatía plúmbica en combinación con edetato de calcio disódico (CaNa2EDTA) (pp. 2858-2860, 2874)",
        ],
        "mechanism_of_action": (
            "Ditiol lipofílico cuyos dos grupos sulfhidrilo forman anillos quelados estables "
            "2:1 (BAL-metal) con arsénico, oro, mercurio y plomo, previniendo o revirtiendo la "
            "formación de mercáptidos con enzimas sulfhidrilo celulares esenciales (más eficaz "
            "para prevenir la inhibición enzimática que para reactivarla) (p. 2859)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "No aplica (administración exclusivamente intramuscular profunda en solución 100 mg/mL en aceite de cacahuate) (p. 2859)",
        "pk_half_life": "Corta; concentraciones plasmáticas máximas en 30 a 60 min y degradación/excreción completas en 4 h (p. 2859)",
        "pk_protein_binding": "No especificado en Goodman 14e ni en SPL DailyMed (naturaleza lipofílica que atraviesa barrera hematoencefálica; p. 2859)",
        "metabolism_pathway": "Oxidación química y degradación metabólica rápida in vivo (completas en ~4 h) (p. 2859).",
        "elimination_route": "Excreción renal (orina) y biliar del fármaco y sus quelatos; la orina alcalina evita la disociación ácida renal del complejo BAL-metal (pp. 2859-2860).",
        "guardia_adult_dosing": (
            "Vía EXCLUSIVAMENTE IM profunda (solución 100 mg/mL en aceite de cacahuate). "
            "Arsénico u oro leve: 2.5 mg/kg IM 4 veces/día × 2 días, 2 veces el día 3, luego "
            "1 vez/día × 10 días; grave: 3 mg/kg IM c/4 h × 2 días, 4 veces el día 3, luego "
            "2 veces/día × 10 días. Mercurio agudo: 5 mg/kg IM dosis inicial, luego 2.5 mg/kg "
            "IM 1 a 2 veces/día × 10 días. Encefalopatía plúmbica aguda: 4 mg/kg IM sola en la "
            "primera dosis y luego c/4 h combinada con CaNa2EDTA en sitio separado (3 mg/kg tras "
            "la primera dosis en cuadros menos graves) durante 2 a 7 días [DailyMed SPL: BAL "
            "(Dimercaprol) Injection, set_id bee9a137-160f-47e8-a551-ca461ae4f51e, pub. 2022-07-04]."
        ),
        "dosing_source": "DailyMed",
        "renal_adjustment_summary": (
            "Suspender o usar solo con extrema precaución si aparece insuficiencia renal aguda "
            "durante el tratamiento; alcalinizar la orina para evitar disociación tubular ácida "
            "del complejo dimercaprol-metal y nefrotoxicidad (pp. 2859-2860; DailyMed SPL)."
        ),
        "hepatic_adjustment_summary": (
            "Contraindicado en insuficiencia hepática, excepto cuando dicha insuficiencia sea "
            "consecuencia directa de envenenamiento por arsénico (ictericia postarsenical) (p. 2860)."
        ),
        "pregnancy_lactation_summary": (
            "Sin estudios controlados en embarazo o lactancia; administrar en embarazo solo si "
            "es claramente necesario ante riesgo vital por intoxicación aguda y ejercer precaución "
            "en lactancia (DailyMed SPL)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": (
            f"{REF_CH76}, pp. 2858-2860, 2874; Cap. 9 p. 298; "
            "DailyMed SPL BAL in Oil (set_id bee9a137-160f-47e8-a551-ca461ae4f51e, pub. 2022-07-04)."
        ),
        "validation_status": "validated",
    },
    {
        "id": "DRG-SUCCIMERO",
        "inn_es": "Succímero (DMSA)",
        "inn_en": "Succimer",
        "dcb_pt": "Succímero",
        "synonyms": [
            "DMSA",
            "Ácido 2,3-dimercaptosuccínico",
            "Ácido dimercaptosuccínico",
            "2,3-dimercaptosuccinic acid",
            "Chemet",
        ],
        "family_id": "FAM-QUELANTES-METALES-PESADOS",
        "pk_classifier_families": [],
        "category": "Quelante ditiólico oral hidrofílico de metales pesados",
        "primary_chapter_id": "CH-76",
        "source_pages": "2860, 2874; Cap. 9 p. 299",
        "monograph_status": "validated_monograph",
        "guardia_priority": "high",
        "guardia_clinical_indications": [
            "Tratamiento oral aprobado por FDA para niños (≥1 año) con plombemia >45 mcg/dL sin encefalopatía (pp. 2860, 2874; FDA label Chemet)",
            "Uso fuera de indicación autorizada (off-label) en adultos con intoxicación aguda por plomo, arsénico o mercurio sin encefalopatía (pp. 2860, 2874)",
        ],
        "mechanism_of_action": (
            "Análogo oral hidrofílico del dimercaprol con dos grupos ácido carboxílico que "
            "forman complejos hidrosolubles con plomo (y experimentalmente con arsénico y "
            "mercurio). Debido a su hidrofilia no entra a las células ni moviliza metales hacia "
            "el cerebro, y no quela de forma significativa metales esenciales como cinc, cobre o "
            "hierro (p. 2860)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "Biodisponible por vía oral; concentración plasmática máxima en 1 a 2 h (p. 2860; FDA label Chemet)",
        "pk_half_life": "Semivida aparente de eliminación en sangre ~2 días (material radiomarcado; FDA label Chemet Sec. 12.3)",
        "pk_protein_binding": "No especificado en Goodman 14e (se biotransforma en disulfuros mixtos con L-cisteína; p. 2860)",
        "metabolism_pathway": "Biotransformación (~90% de la dosis absorbida) a disulfuros mixtos de succímero-cisteína (p. 2860; FDA label Chemet).",
        "elimination_route": "Eliminación urinaria (principalmente como disulfuros mixtos con cisteína; ~10% inalterado) y biliar/fecal con posible circulación enterohepática (p. 2860; FDA label Chemet).",
        "guardia_adult_dosing": None,
        "dosing_source": None,
        "renal_adjustment_summary": (
            "Evaluar función renal (BUN, creatinina, proteinuria) antes y durante el tratamiento "
            "y mantener hidratación adecuada; el quelato se elimina en parte por vía renal (p. 2860; FDA label Chemet)."
        ),
        "hepatic_adjustment_summary": (
            "Se observan elevaciones transitorias de transaminasas hepáticas; determinar AST/ALT "
            "basal y monitorizar periódicamente durante el ciclo (p. 2860; FDA label Chemet)."
        ),
        "pregnancy_lactation_summary": (
            "Teratogenicidad y toxicidad materno-fetal en roedores a múltiplos de la dosis humana; "
            "usar en embarazo solo si el beneficio potencial justifica el riesgo fetal. En lactancia "
            "con BLL ≥40 mcg/dL suspender amamantamiento hasta BLL <40 mcg/dL (FDA label Chemet)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": (
            f"{REF_CH76}, pp. 2860, 2874; Cap. 9 p. 299; "
            "FDA label Chemet (set_id 62035612-9505-3a3f-1ac8-e2dbd711d24e, eff. 2025-07-10 — "
            "solo pauta pediátrica aprobada; dosis adulta mantenida NULL por dose gate)."
        ),
        "validation_status": "validated",
    },
    {
        "id": "DRG-DMPS",
        "inn_es": "Sulfonato sódico de 2,3-dimercaptopropano (DMPS)",
        "inn_en": "Sodium 2,3-dimercaptopropane-1-sulfonate",
        "dcb_pt": "Dimercaptopropanossulfonato de sódio",
        "synonyms": [
            "DMPS",
            "Unithiol",
            "Sodio 2,3-dimercaptopropano-1-sulfonato",
            "Dimaval",
        ],
        "family_id": "FAM-QUELANTES-METALES-PESADOS",
        "pk_classifier_families": [],
        "category": "Quelante ditiólico hidrofílico (aprobado en Alemania / formulación magistral en EE. UU.)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2823, 2860",
        "monograph_status": "validated_monograph",
        "guardia_priority": "low",
        "guardia_clinical_indications": [
            "Quelación de metales pesados (plomo, arsénico y especialmente mercurio) en países donde está aprobado (Alemania) o mediante farmacias magistrales especializadas (p. 2860)",
            "Evidencia preliminar limitada en intoxicación crónica por arsénico (requiere estudios clínicos más amplios) (p. 2860)",
        ],
        "mechanism_of_action": (
            "Compuesto dimercapto con carga negativa e hidrofílico (distribución extracelular "
            "similar al succímero) cuyos grupos sulfhidrilo quelan mercurio, arsénico y plomo "
            "promoviendo rápida excreción renal; a diferencia del succímero, moviliza también "
            "cinc y cobre (p. 2860)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "Disponible en presentaciones orales (Goodman 14e no tabula porcentaje exacto; p. 2860)",
        "pk_half_life": "Excreción rápida predominantemente renal (t1/2 no tabulada en Goodman 14e; p. 2860)",
        "pk_protein_binding": "No especificado en Goodman 14e (p. 2860)",
        "metabolism_pathway": "No detallado en Goodman 14e (compuesto ditiólico con carga negativa y rápida depuración; p. 2860).",
        "elimination_route": "Excreción renal rápida predominante (p. 2860).",
        "guardia_adult_dosing": None,
        "dosing_source": None,
        "renal_adjustment_summary": (
            "Al excretarse principalmente por vía renal, requiere función renal conservada y "
            "vigilancia de electrolitos/metales traza (cinc y cobre) (p. 2860)."
        ),
        "hepatic_adjustment_summary": (
            "Goodman 14e no especifica pauta ni ajuste en insuficiencia hepática; sin etiqueta "
            "aprobada en FDA/DailyMed (p. 2860)."
        ),
        "pregnancy_lactation_summary": (
            "Sin datos de seguridad clínica ni aprobación FDA en embarazo o lactancia; bloqueado "
            "sin posología adulta verificada (p. 2860)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH76}, pp. 2823, 2860.",
        "validation_status": "validated",
    },
    {
        "id": "DRG-EDETATO-DISODICO",
        "inn_es": "Edetato disódico (Na2EDTA)",
        "inn_en": "Edetate disodium",
        "dcb_pt": "Edetato dissódico",
        "synonyms": [
            "Na2EDTA",
            "EDTA disódico",
            "Disodium edetate",
            "Disodium EDTA",
        ],
        "family_id": "FAM-QUELANTES-METALES-PESADOS",
        "pk_classifier_families": [],
        "category": "Quelante de calcio sin sal cálcica (retirado por riesgo de hipocalcemia mortal — alerta de confusión con CaNa2EDTA)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2857-2859",
        "monograph_status": "validated_monograph",
        "guardia_priority": "low",
        "guardia_clinical_indications": [
            "NO indicado en intoxicación por plomo (la sal preferida es CaNa2EDTA); incluido exclusivamente como alerta de seguridad por riesgo de tetania hipocalcémica letal al confundirlo con CaNa2EDTA (pp. 2857-2859)",
        ],
        "mechanism_of_action": (
            "Sal disódica del ácido etilendiaminotetraacético carente de calcio que quela "
            "directamente el Ca2+ ionizado plasmático además de otros cationes divalentes y "
            "trivalentes, precipitando hipocalcemia aguda grave y tetania si se administra por "
            "vía intravenosa rápida (pp. 2857, 2859)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "<5% por vía oral (análogo al EDTA; p. 2858)",
        "pk_half_life": "20 a 60 min (similar a CaNa2EDTA en compartimento extracelular; pp. 2858-2859)",
        "pk_protein_binding": "Permanencia en plasma y líquido extracelular sin penetración celular significativa (p. 2858)",
        "metabolism_pathway": "Degradación metabólica muy lenta/mínima (p. 2858).",
        "elimination_route": "Excreción urinaria por filtración glomerular (p. 2858).",
        "guardia_adult_dosing": None,
        "dosing_source": None,
        "renal_adjustment_summary": (
            "Excreción glomerular con riesgo de nefrotoxicidad tubular proximal y retención del "
            "quelante; no debe utilizarse en lugar de CaNa2EDTA (pp. 2858-2859)."
        ),
        "hepatic_adjustment_summary": (
            "No aplica (producto sin dosis terapéutica activa y retirado del mercado por hipocalcemia; p. 2859)."
        ),
        "pregnancy_lactation_summary": (
            "Riesgo de hipocalcemia grave y teratogenicidad asociada a depleción de cationes "
            "esenciales (p. 2859)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH76}, pp. 2857-2859.",
        "validation_status": "validated",
    },
    # -------------------------------------------------------------------------
    # 2) QUELANTES DE COBRE (3 nuevos: 2 Goodman 14e, 1 blocked NULL)
    # -------------------------------------------------------------------------
    {
        "id": "DRG-PENICILAMINA",
        "inn_es": "Penicilamina",
        "inn_en": "Penicillamine",
        "dcb_pt": "Penicilamina",
        "synonyms": [
            "D-penicilamina",
            "D-penicillamine",
            "Cuprimine",
            "Depen",
        ],
        "family_id": "FAM-QUELANTES-COBRE",
        "pk_classifier_families": [],
        "category": "Quelante oral de cobre y metales pesados",
        "primary_chapter_id": "CH-76",
        "source_pages": "2861, 2874",
        "monograph_status": "validated_monograph",
        "guardia_priority": "high",
        "guardia_clinical_indications": [
            "Enfermedad de Wilson (sobrecarga de cobre por excreción biliar deficiente) (pp. 2861, 2874)",
            "Cistinuria y artritis reumatoide grave refractaria (uso actual inusual) (p. 2861)",
            "Quelación oral complementaria en dosis bajas tras tratamiento hospitalario con CaNa2EDTA o dimercaprol (no es primera línea en intoxicación aguda por plomo, mercurio o arsénico) (p. 2861)",
        ],
        "mechanism_of_action": (
            "Derivado dimetilado de cisteína que forma complejos solubles con cobre, mercurio, "
            "cinc y plomo favoreciendo su excreción urinaria; en cistinuria produce intercambio "
            "disulfuro con cistina generando disulfuro penicilamina-cisteína más soluble (p. 2861)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "40% a 70% por vía oral (reducida por alimentos, antiácidos y hierro; pico plasmático en 1 a 3 h) (p. 2861)",
        "pk_half_life": "Relativamente estable in vivo frente a cisteína; fase de eliminación lenta de 4 a 6 días tras suspender uso prolongado (p. 2861; FDA label)",
        "pk_protein_binding": ">80% unido a proteínas plasmáticas (albúmina y ceruloplasmina) (FDA label Penicillamine)",
        "metabolism_pathway": "Biotransformación hepática predominante; muy pequeña proporción se excreta sin cambios (p. 2861).",
        "elimination_route": "Excreción de metabolitos por orina y heces; vigilar excreción urinaria de cobre para ajustar dosis en Wilson (p. 2861).",
        "guardia_adult_dosing": (
            "Quelación de metales en adultos: 1 a 1.5 g/día VO divididos en 4 dosis con el "
            "estómago vacío (para evitar interferencia por metales de los alimentos). Enfermedad "
            "de Wilson en adultos: 1 a 2 g/día VO divididos en 4 dosis en ayunas, ajustando según "
            "excreción urinaria de cobre. Complementar siempre con piridoxina 25 mg/día VO (p. 2861)."
        ),
        "dosing_source": "Goodman 14e",
        "renal_adjustment_summary": (
            "Contraindicada en insuficiencia renal; produce proteinuria y hematuria reversibles "
            "que pueden progresar a síndrome nefrótico con glomerulopatía membranosa y raros "
            "casos letales de síndrome de Goodpasture (p. 2861)."
        ),
        "hepatic_adjustment_summary": (
            "Biotransformación hepática; monitorizar función hepática periódicamente según "
            "calendario de etiqueta por toxicidad hepática y hematológica (p. 2861)."
        ),
        "pregnancy_lactation_summary": (
            "Teratógena en animales de laboratorio y contraindicada en embarazo EXCEPTO en "
            "mujeres embarazadas con enfermedad de Wilson donde los beneficios superan los "
            "riesgos; evitar lactancia durante el tratamiento (p. 2861; FDA label)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH76}, pp. 2861, 2874.",
        "validation_status": "validated",
    },
    {
        "id": "DRG-TRIENTINA",
        "inn_es": "Trientina (dihidrocloruro de trietilentetramina)",
        "inn_en": "Trientine hydrochloride",
        "dcb_pt": "Dicloridrato de trientina",
        "synonyms": [
            "Dihidrocloruro de trietilentetramina",
            "Trietilentetramina",
            "Trientine",
            "Syprine",
        ],
        "family_id": "FAM-QUELANTES-COBRE",
        "pk_classifier_families": [],
        "category": "Quelante oral de cobre (alternativa en enfermedad de Wilson)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2861, 2874",
        "monograph_status": "validated_monograph",
        "guardia_priority": "medium",
        "guardia_clinical_indications": [
            "Tratamiento de la enfermedad de Wilson en pacientes intolerantes a la penicilamina (pp. 2861, 2874)",
        ],
        "mechanism_of_action": (
            "Poliamina quelante oral (trietilentetramina) sin grupo sulfhidrilo que forma un "
            "complejo estable con cobre y promueve su excreción urinaria; es menos potente que "
            "penicilamina pero evita la reactividad cruzada con penicilina y las toxicidades "
            "inmunohematológicas típicas de penicilamina (pp. 2861, 2874)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "Biodisponible por vía oral; debe administrarse en ayunas y separada de alimentos/minerales (p. 2861)",
        "pk_half_life": "No tabulada en Goodman 14e (p. 2861)",
        "pk_protein_binding": "No tabulada en Goodman 14e (p. 2861)",
        "metabolism_pathway": "No detallado en Goodman 14e (quelación de cobre circulante con excreción urinaria; p. 2861).",
        "elimination_route": "Excreción urinaria del complejo cobre-trientina; monitorizar cobre sérico libre y cupriuria de 24 h (p. 2861; FDA label).",
        "guardia_adult_dosing": (
            "Enfermedad de Wilson (intolerancia a penicilamina): dosis diaria máxima de 2 g/día "
            "VO en adultos (1.5 g/día en niños), dividida en 2 a 4 tomas administradas con el "
            "estómago vacío (al menos 1 h antes o 2 h después de comidas y separada ≥2 h de "
            "suplementos de hierro) (p. 2861)."
        ),
        "dosing_source": "Goodman 14e",
        "renal_adjustment_summary": (
            "Goodman 14e no establece ajuste cuantitativo; monitorizar cobre libre sérico, "
            "excreción urinaria de cobre y hemograma por riesgo de ferropenia (p. 2861)."
        ),
        "hepatic_adjustment_summary": (
            "Indicado en enfermedad de Wilson con compromiso hepático; vigilar enzimas hepáticas "
            "y respuesta clínica (no indicado en cirrosis biliar primaria) (p. 2861; FDA label)."
        ),
        "pregnancy_lactation_summary": (
            "Teratógena en ratas a dosis equivalentes a las humanas (asociada a descenso fetal "
            "de cobre); en embarazo con enfermedad de Wilson ponderar riesgo materno-fetal de "
            "suspender la quelación y vigilar ferropenia (FDA label Trientine)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH76}, pp. 2861, 2874.",
        "validation_status": "validated",
    },
    {
        "id": "DRG-N-ACETILPENICILAMINA",
        "inn_es": "N-acetilpenicilamina",
        "inn_en": "N-acetylpenicillamine",
        "dcb_pt": "N-acetilpenicilamina",
        "synonyms": [
            "N-acetyl-D-penicillamine",
            "NAP",
            "Acetilpenicilamina",
        ],
        "family_id": "FAM-QUELANTES-COBRE",
        "pk_classifier_families": [],
        "category": "Derivado acetilado experimental de penicilamina (quelación de mercurio)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2861",
        "monograph_status": "validated_monograph",
        "guardia_priority": "low",
        "guardia_clinical_indications": [
            "Derivado experimental/histórico más eficaz que penicilamina frente a toxicidad por mercurio por mayor resistencia metabólica (no comercializado ni aprobado por FDA; p. 2861)",
        ],
        "mechanism_of_action": (
            "Análogo N-acetilado de la penicilamina que conserva el grupo sulfhidrilo quelante "
            "con mayor resistencia a la degradación metabólica in vivo, mejorando la protección "
            "experimental contra la toxicidad por mercurio (p. 2861)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "No tabulada en Goodman 14e (p. 2861)",
        "pk_half_life": "No tabulada en Goodman 14e (mayor resistencia al metabolismo que penicilamina; p. 2861)",
        "pk_protein_binding": "No tabulada en Goodman 14e (p. 2861)",
        "metabolism_pathway": "Más resistente a la biotransformación hepática que penicilamina (p. 2861).",
        "elimination_route": "No tabulada en Goodman 14e; sin etiqueta activa FDA/DailyMed (p. 2861).",
        "guardia_adult_dosing": None,
        "dosing_source": None,
        "renal_adjustment_summary": (
            "Sin datos clínicos ni etiqueta regulatoria aprobada; no prescribir (p. 2861)."
        ),
        "hepatic_adjustment_summary": (
            "Sin datos clínicos ni etiqueta regulatoria aprobada (p. 2861)."
        ),
        "pregnancy_lactation_summary": (
            "Sin datos de seguridad en embarazo o lactancia; bloqueado sin dosis adulta (p. 2861)."
        ),
        "evidence_level": "pharmacological",
        "bibliographic_ref": f"{REF_CH76}, p. 2861.",
        "validation_status": "validated",
    },
    # -------------------------------------------------------------------------
    # 3) QUELANTES DE HIERRO (3 nuevos: 1 Goodman 14e, 2 FDA label)
    # -------------------------------------------------------------------------
    {
        "id": "DRG-DEFEROXAMINA",
        "inn_es": "Deferoxamina",
        "inn_en": "Deferoxamine mesylate",
        "dcb_pt": "Mesilato de desferroxamina",
        "synonyms": [
            "Desferroxamina",
            "Mesilato de deferoxamina",
            "Deferoxamine",
            "Desferal",
        ],
        "family_id": "FAM-QUELANTES-HIERRO",
        "pk_classifier_families": [],
        "category": "Quelante parenteral selectivo de hierro férrico (primera línea)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2862, 2874; Cap. 9 pp. 297-298; Cap. 45 p. 1701",
        "monograph_status": "validated_monograph",
        "guardia_priority": "critical",
        "guardia_clinical_indications": [
            "Intoxicación aguda por hierro (especialmente si sideremia supera la capacidad total de unión >3.5 mg/L o >63 mcmol/L; reduce mortalidad de 45% a ~1%) (p. 2862; Cap. 45 p. 1701)",
            "Sobrecarga crónica de hierro dependiente de transfusiones (p. ej. talasemia mayor) — primera línea por vía SC continua (pp. 2862, 2874)",
            "Uso fuera de indicación (off-label) para quelación de aluminio en pacientes en diálisis (p. 2862)",
        ],
        "mechanism_of_action": (
            "Sideróforo libre de metal aislado de Streptomyces pilosus con afinidad altísima "
            "por hierro férrico (Ka = 10^31 M^-1) y afinidad mínima por calcio (Ka = 10^2 M^-1). "
            "Retira hierro de hemosiderina, ferritina y en menor medida transferrina formando "
            "ferrioxamina hidrosoluble excretada en orina, sin extraer hierro de hemoglobina ni "
            "citocromos (p. 2862)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "Absorción oral escasa; requiere administración parenteral (IM, IV o SC) (p. 2862)",
        "pk_half_life": "Corta; metabolizada por enzimas plasmáticas con rápida excreción urinaria (p. 2862)",
        "pk_protein_binding": "No tabulada en Goodman 14e (p. 2862)",
        "metabolism_pathway": "Metabolizada por enzimas plasmáticas a productos no caracterizados (p. 2862).",
        "elimination_route": "Excreción urinaria fácil del fármaco original, metabolitos y quelato hidrosoluble (coloración rojiza de la orina); menor fracción biliar/fecal (p. 2862; FDA label Desferal).",
        "guardia_adult_dosing": (
            "Intoxicación aguda por hierro con choque o colapso cardiovascular: primeros 1000 mg "
            "IV en goteo continuo a 10 a 15 mg/kg/h (velocidad adicional ≤125 mg/h para evitar "
            "hipotensión). Intoxicación aguda sin choque: 50 mg/kg IM (máximo 1 g), seguidos si "
            "es necesario de 500 mg IM cada 4 a 12 h. Sobrecarga crónica de hierro (talasemia): "
            "infusión SC continua de 1 a 2 g/día en 8 a 24 h (alternativa IM 0.5 a 1 g/día o "
            "goteo IV continuo ≤15 mg/kg/h en no adherentes) (p. 2862)."
        ),
        "dosing_source": "Goodman 14e",
        "renal_adjustment_summary": (
            "Contraindicada en insuficiencia renal grave y anuria porque el fármaco y el quelato "
            "de hierro se excretan primariamente por vía renal (p. 2862; FDA label Desferal)."
        ),
        "hepatic_adjustment_summary": (
            "No requiere ajuste específico en Goodman 14e; no recomendada en hemocromatosis "
            "primaria (la flebotomía es de elección) (p. 2862)."
        ),
        "pregnancy_lactation_summary": (
            "Teratógena en estudios animales (malformaciones esqueléticas/oculares); usar en "
            "embarazo únicamente si está claramente indicada y evitar lactancia durante el "
            "tratamiento y hasta 1 semana tras la última dosis (p. 2862; FDA label Desferal)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH76}, pp. 2862, 2874; Cap. 9 pp. 297-298; Cap. 45 p. 1701.",
        "validation_status": "validated",
    },
    {
        "id": "DRG-DEFERASIROX",
        "inn_es": "Deferasirox",
        "inn_en": "Deferasirox",
        "dcb_pt": "Deferasirox",
        "synonyms": [
            "Exjade",
            "Jadenu",
            "Deferasirox comprimidos recubiertos",
            "Deferasirox dispersable",
        ],
        "family_id": "FAM-QUELANTES-HIERRO",
        "pk_classifier_families": [],
        "category": "Quelante oral tridentado de hierro (sobrecarga crónica transfusional y NTDT)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2862, 2874; Cap. 45 p. 1701",
        "monograph_status": "validated_monograph",
        "guardia_priority": "high",
        "guardia_clinical_indications": [
            "Sobrecarga crónica de hierro dependiente de transfusiones (≥2 años) (pp. 2862, 2874; Cap. 45 p. 1701)",
            "Sobrecarga crónica de hierro en síndromes de talasemia no dependientes de transfusiones (NTDT, ≥10 años) (pp. 2862, 2874)",
        ],
        "mechanism_of_action": (
            "Quelante oral tridentado selectivo para hierro férrico (Fe3+) en estequiometría 2:1 "
            "que forma un quelato neutro sin carga, favoreciendo su excreción predominantemente "
            "biliar/fecal y reduciendo con eficacia el hierro cardiaco; no se recomienda sobre "
            "deferoxamina como primera línea por alertas FDA de toxicidad renal, hepática y GI "
            "(pp. 2862, 2874; FDA label Jadenu)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "70% en comprimidos para suspensión oral (Exjade); biodisponibilidad 36% mayor en comprimidos recubiertos/gránulos (Jadenu); Tmax 1.5 a 4 h (FDA label Jadenu/Exjade Sec. 12.3)",
        "pk_half_life": "Reciclado enterohepático con acumulación 1.3 a 2.3x en dosis múltiples (FDA label Exjade Sec. 12.3)",
        "pk_protein_binding": "~99%, casi exclusivamente a albúmina sérica (FDA label Exjade Sec. 12.3)",
        "metabolism_pathway": "Glucuronidación hepática principal por UGT1A1 (y en menor grado UGT1A3) con reciclado enterohepático; metabolismo oxidativo CYP450 menor (~8%). Induce CYP3A4 e inhibe CYP2C8 y CYP1A2 (FDA label Jadenu Sec. 7 y 12.3).",
        "elimination_route": "Excreción predominantemente fecal/biliar del hierro quelado y conjugados glucurónidos (FDA label Jadenu/Exjade).",
        "guardia_adult_dosing": (
            "Comprimidos recubiertos/gránulos (Jadenu, mayor biodisponibilidad) con eGFR "
            ">60 mL/min/1.73 m²: sobrecarga transfusional inicial 14 mg/kg VO 1 vez/día (ajustar "
            "c/3 a 6 meses en pasos de 3.5 o 7 mg/kg según ferritina; máximo 28 mg/kg/día); "
            "talasemia no dependiente de transfusiones (NTDT) inicial 7 mg/kg VO 1 vez/día "
            "[FDA label: Jadenu, set_id fee89140-fff1-4443-9f42-24ac004fcda1, eff. 2026-12-17]. "
            "Comprimidos para suspensión oral (Exjade): sobrecarga transfusional inicial 20 mg/kg "
            "VO 1 vez/día (máximo 40 mg/kg/día); NTDT inicial 10 mg/kg VO 1 vez/día [FDA label: "
            "Exjade, set_id 3495a70c-870c-4968-940e-8baea152cf85, eff. 2026-12-17]. "
            "Interrumpir si ferritina <500 mcg/L."
        ),
        "dosing_source": "FDA label",
        "renal_adjustment_summary": (
            "CONTRAINDICADO si eGFR <40 mL/min/1.73 m²; alerta FDA de insuficiencia renal aguda "
            "(incluyendo necesidad de diálisis y muerte). Medir creatinina basal por duplicado, "
            "eGFR, proteinuria y electrolitos tubulares, y reducir/interrumpir ante deterioro "
            "renal (pp. 2862, 2874; FDA label Jadenu)."
        ),
        "hepatic_adjustment_summary": (
            "Alerta FDA de insuficiencia hepática potencialmente mortal; medir transaminasas y "
            "bilirrubina basales y periódicas, evitar en insuficiencia hepática grave (Child-Pugh "
            "C) y reducir dosis en Child-Pugh B (pp. 2862, 2874; FDA label Jadenu)."
        ),
        "pregnancy_lactation_summary": (
            "Toxicidad reproductiva/renal en crías de rata a dosis equivalentes o menores a la "
            "MRHD; usar en embarazo solo si el beneficio justifica el riesgo. Indicar anticoncepción "
            "NO hormonal (induce CYP3A4) y evitar lactancia (FDA label Jadenu Sec. 8)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": (
            f"{REF_CH76}, pp. 2862, 2874; Cap. 45 p. 1701; "
            "FDA label Jadenu (set_id fee89140-fff1-4443-9f42-24ac004fcda1, eff. 2026-12-17) y "
            "Exjade (set_id 3495a70c-870c-4968-940e-8baea152cf85, eff. 2026-12-17)."
        ),
        "validation_status": "validated",
    },
    {
        "id": "DRG-DEFERIPRONA",
        "inn_es": "Deferiprona",
        "inn_en": "Deferiprone",
        "dcb_pt": "Deferiprona",
        "synonyms": [
            "Ferriprox",
            "L1",
            "1,2-dimetil-3-hidroxipiridin-4-ona",
        ],
        "family_id": "FAM-QUELANTES-HIERRO",
        "pk_classifier_families": [],
        "category": "Quelante oral bidentado de hierro (sobrecarga crónica transfusional)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2862, 2875; Cap. 45 p. 1701",
        "monograph_status": "validated_monograph",
        "guardia_priority": "high",
        "guardia_clinical_indications": [
            "Sobrecarga crónica de hierro transfusional en síndromes de talasemia, drepanocitosis u otras anemias (pp. 2862, 2875; Cap. 45 p. 1701; FDA label Ferriprox)",
        ],
        "mechanism_of_action": (
            "Quelante oral bidentado selectivo de hierro férrico (Fe3+) que forma complejos "
            "neutros 3:1 (deferiprona:hierro) estables a pH fisiológico con buena penetración "
            "miocárdica para reducir hierro cardiaco; no se recomienda sobre deferoxamina como "
            "primera línea por alerta FDA de agranulocitosis y neutropenia grave (pp. 2862, 2875; "
            "FDA label Ferriprox)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "Absorción oral rápida (aparece en sangre en 5 a 10 min; Tmax 1 a 2 h) (p. 2862; FDA label Ferriprox Sec. 12.3)",
        "pk_half_life": "1.8 a 2 h (FDA label Ferriprox Sec. 12.3)",
        "pk_protein_binding": "No tabulada en Goodman 14e (V/F aparente ~97 L; FDA label Ferriprox)",
        "metabolism_pathway": "Metabolismo hepático principal por UGT1A6 a 3-O-glucurónido inactivo (sin capacidad quelante de hierro) (FDA label Ferriprox Sec. 12.3).",
        "elimination_route": "Excreción renal predominante (75% a 90% recuperado en orina en 24 h, principalmente como metabolito glucurónido) (FDA label Ferriprox Sec. 12.3).",
        "guardia_adult_dosing": (
            "Sobrecarga férrica transfusional en adultos (talasemia, drepanocitosis u otras "
            "anemias): dosis inicial 75 mg/kg/día VO (peso corporal real) dividida en 2 tomas "
            "c/12 h con alimentos (comprimidos 1000 mg liberación modificada BID) o en 3 tomas "
            "diarias (comprimidos 500 mg o 1000 mg TID); dosis máxima 99 mg/kg/día VO (redondear "
            "a 500 mg). Verificar formulación BID vs TID antes de prescribir [FDA label: "
            "FERRIPROX, set_id 946718ff-df43-1baa-74d1-e5bcfbe8ad86, eff. 2026-01-28]."
        ),
        "dosing_source": "FDA label",
        "renal_adjustment_summary": (
            "Sin diferencias farmacocinéticas clínicamente relevantes en insuficiencia renal "
            "leve a grave (eGFR 15 a 89 mL/min/1.73 m²); efecto en enfermedad renal terminal "
            "desconocido (FDA label Ferriprox Sec. 12.3)."
        ),
        "hepatic_adjustment_summary": (
            "Sin cambios significativos en Child-Pugh A o B; efecto desconocido en Child-Pugh C. "
            "Monitorizar ALT basal y mensualmente por riesgo de elevación de transaminasas "
            "(FDA label Ferriprox Sec. 2.1 y 12.3)."
        ),
        "pregnancy_lactation_summary": (
            "Teratógena y embrioletal en animales a 33% a 49% de la MRHD con reportes "
            "poscomercialización de malformaciones/abortos; evitar en embarazo, indicar "
            "anticoncepción efectiva y contraindicar lactancia (FDA label Ferriprox Sec. 8)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": (
            f"{REF_CH76}, pp. 2862, 2875; Cap. 45 p. 1701; "
            "FDA label FERRIPROX (set_id 946718ff-df43-1baa-74d1-e5bcfbe8ad86, eff. 2026-01-28)."
        ),
        "validation_status": "validated",
    },
    # -------------------------------------------------------------------------
    # 4) QUIMIOPROTECTOR EN INVESTIGACIÓN (1 nuevo: blocked NULL)
    # -------------------------------------------------------------------------
    {
        "id": "DRG-OLTIPRAZ",
        "inn_es": "Oltipraz",
        "inn_en": "Oltipraz",
        "dcb_pt": "Oltipraz",
        "synonyms": [
            "RP-35972",
            "4-metil-5-(2-pirazinil)-3H-1,2-ditiol-3-tiona",
        ],
        "family_id": None,
        "pk_classifier_families": [],
        "category": "Quimioprotector sintético en investigación (fase II frente a aflatoxina B1)",
        "primary_chapter_id": "CH-76",
        "source_pages": "2830-2831, 2833-2834",
        "monograph_status": "validated_monograph",
        "guardia_priority": "low",
        "guardia_clinical_indications": [
            "Fármaco antiesquistosómico estudiado en ensayos clínicos fase II para quimioprevención de carcinogénesis hepática inducida por aflatoxina B1 (sin aprobación clínica vigente; pp. 2830-2831, 2834)",
        ],
        "mechanism_of_action": (
            "Inhibe citocromos P450 (CYP1A2/3A4) implicados en la bioactivación de aflatoxina B1 "
            "a 8,9-epóxido e induce la expresión de genes regulados por el elemento de respuesta "
            "antioxidante (ARE), aumentando síntesis de glutatión (GSH), glutatión S-transferasas "
            "(GST) y NQO1 para incrementar la desintoxicación y excreción de conjugados "
            "aflatoxina-N-acetilcisteína (pp. 2831, 2833-2834)."
        ),
        "atc_code": None,
        "snomed_concept_id": None,
        "pk_oral_bioavailability": "Administración oral en ensayos fase II (biodisponibilidad exacta no tabulada en Goodman 14e; p. 2834)",
        "pk_half_life": "No tabulada en Goodman 14e (p. 2834)",
        "pk_protein_binding": "No tabulada en Goodman 14e (p. 2834)",
        "metabolism_pathway": "Modulador metabólico hepático (inhibición CYP e inducción de enzimas fase II vía ARE/Nrf2; pp. 2831, 2834).",
        "elimination_route": "No tabulada en Goodman 14e; sin registro sanitario activo FDA/DailyMed (pp. 2830-2831, 2834).",
        "guardia_adult_dosing": None,
        "dosing_source": None,
        "renal_adjustment_summary": (
            "Fármaco experimental en fase II sin indicación ni posología clínica aprobada "
            "(Goodman 14e p. 2830 explícita que no hay fármacos aprobados para quimioprevención "
            "de carcinogénesis ambiental)."
        ),
        "hepatic_adjustment_summary": (
            "Sin pauta clínica aprobada ni etiqueta regulatoria; bloqueado por dose gate (pp. 2830, 2834)."
        ),
        "pregnancy_lactation_summary": (
            "Sin datos clínicos de seguridad en embarazo o lactancia; bloqueado sin dosis adulta (p. 2830)."
        ),
        "evidence_level": "pharmacological",
        "bibliographic_ref": f"{REF_CH76}, Cuadro 76-2 p. 2831; pp. 2830, 2833-2834.",
        "validation_status": "validated",
    },
]
