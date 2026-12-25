export interface MedicalHistoryCondition {
    id: string;
    name: string;
    onset_date?: string;
    created_at: string;
    status: string;
    severity: string;
    notes?: string;
}

export interface MedicalAllergy {
    id: string;
    allergen: string;
    onset_date?: string;
    created_at: string;
    allergen_type: string;
    reaction_description?: string;
    severity: string;
}

export interface PatientMedication {
    id: string;
    name: string;
    start_date: string;
    dosage: string;
    frequency: string;
    status: string;
}

export interface MedicalProcedure {
    id: string;
    name: string;
    performed_date: string;
    indication?: string;
    outcome?: string;
}

export interface MedicalEncounter {
    id: string;
    created_at: string;
    reason: string;
    location?: string;
}

export interface Immunization {
    id: string;
    administered_date: string;
    vaccine: string;
    dose?: string;
}

export interface MedicalHistoryTimeline {
    patient_id?: string;
    sections: {
        conditions: MedicalHistoryCondition[];
        allergies: MedicalAllergy[];
        medications: PatientMedication[];
        procedures: MedicalProcedure[];
        encounters: MedicalEncounter[];
        immunizations: Immunization[];
    };
}

export interface MedicalHistorySummary {
    patient_id?: string;
    active_conditions_count: number;
    active_medications_count: number;
    known_allergies_count: number;
    last_encounter_date?: string;
    critical_allergies: string[];
    chronic_conditions: string[];
    current_medications: string[];
}

export interface PatientPrescription {
    id: string;
    medication_name: string;
    dosage: string;
    frequency: string;
    duration: string;
    instructions: string;
    diagnosis: string | null;
    doctor_name: string | null;
    prescriber_specialty: string | null;
    notes: string | null;
    status: string;
    prescribed_date: string;
    start_date: string;
    end_date: string | null;
    side_effects_warning: string | null;
    cuir: string | null;
    vendor_name: string | null;
    vendor_id: string | null;
    signature_method?: string | null;
    qr_code_content: string | null;
    signed_pdf_url: string | null;
    access_code: string | null;
    artifact_warning: string | null;
    is_digital_artifact_ready: boolean;
    requires_strict_validation: boolean;
    source: 'legacy' | 'prescriptions_core' | 'memed_br';
}
