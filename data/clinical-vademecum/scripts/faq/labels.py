"""openFDA label pinned per drug (set_id, effective date, product) used as FAQ source."""
LABELS = {
    "DRG-ENALAPRIL": ("898b36d6-320f-4d6c-9734-0be8363dc3d7", "2026-04-10", "Enalapril Maleate tablets"),
    "DRG-LOSARTAN": ("372ba4ad-26ca-4675-8475-4b664fbecba9", "2026-11-24", "Losartan Potassium tablets"),
    "DRG-VALSARTAN": ("7cb9f284-8175-4679-b846-145dc604e2c0", "2026-06-12", "Valsartan tablets"),
    "DRG-AMLODIPINO": ("17e6d552-7528-4597-9498-104cb04f32e7", "2017-10-25", "Amlodipine besylate tablets"),
    "DRG-HIDROCLOROTIAZIDA": ("1dc47186-3ecf-456f-b6d6-ba0f75c2504b", "2026-11-02", "Hydrochlorothiazide tablets"),
}

# Group 2 (FDA labels verified 2026-12-09, single-ingredient oral immediate-release tablets).
LABELS.update({
    "DRG-FUROSEMIDA": ("12719d48-49b8-422d-a7ae-9e3a29adbb50", "2026-11-24", "Furosemide tablets"),
    "DRG-ATENOLOL": ("4555261d-a997-4aa5-aba8-81aac7033787", "2026-11-10", "Atenolol tablets"),
    "DRG-METFORMINA": ("32d6c5f4-0116-4e38-b179-e1967ae63e66", "2026-11-30", "Metformin Hydrochloride tablets (immediate release)"),
    "DRG-GLIBENCLAMIDA": ("524eec41-37ee-419a-b7a1-d23e888ae6ab", "2026-06-12", "Glyburide tablets"),
    "DRG-DAPAGLIFLOZINA": ("308f6ae6-fab2-4052-bb63-563ac524565b", "2026-11-16", "Dapagliflozin tablets"),
})
