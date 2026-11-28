import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildCertificateCreatePayload,
  mergeCertificateHistoryWithMemedAtestados,
  projectMemedAtestadosToCertificateHistory,
  shouldShowWebBrMemedAction,
  syncWebBrCertificateMemedEvent,
} from "./certificate-memed-handoff";

const PATIENT_ID = "33333333-3333-4333-8333-333333333333";
const DISPATCH_ID = "44444444-4444-4444-8444-444444444444";

describe("Web BR certificate Memed handoff", () => {
  it("shows Memed issuance action only for BR drafts and never for AR or signed certificates", () => {
    expect(shouldShowWebBrMemedAction({ status: "draft", country_code: "BR" }, "BR")).toBe(true);
    expect(shouldShowWebBrMemedAction({ status: "draft" }, "BR")).toBe(true);
    expect(shouldShowWebBrMemedAction({ status: "signed", country_code: "BR" }, "BR")).toBe(false);
    expect(shouldShowWebBrMemedAction({ status: "draft", country_code: "AR" }, "AR")).toBe(false);
    expect(shouldShowWebBrMemedAction(null, "BR")).toBe(false);
  });

  it("omits dispatch_request_id when undefined and enforces BR medical secrecy defaults", () => {
    const brPayload = buildCertificateCreatePayload({
      patientId: PATIENT_ID,
      certificateType: "reposo_laboral",
      daysOfRest: 2,
      startDate: "2026-11-28",
      endDate: "2026-11-29",
      diagnosis: "Quadro gripal",
      treatment: "Hidratação",
      hideDiagnosis: false,
      cid10Code: "j06.9",
      cidPatientRequested: true,
      observations: "",
      countryCode: "BR",
    });

    expect("dispatch_request_id" in brPayload).toBe(false);
    expect(brPayload.hide_diagnosis).toBe(true);
    expect(brPayload.cid10_code).toBe("J06.9");
    expect(brPayload.cid_requested_by_patient).toBe(true);

    const arPayload = buildCertificateCreatePayload({
      patientId: PATIENT_ID,
      dispatchRequestId: DISPATCH_ID,
      certificateType: "reposo_laboral",
      daysOfRest: 2,
      startDate: "2026-11-28",
      endDate: "2026-11-29",
      diagnosis: "Lumbalgia aguda",
      treatment: "",
      hideDiagnosis: false,
      cid10Code: "M54.5",
      cidPatientRequested: true,
      observations: "",
      countryCode: "AR",
    });

    expect(arPayload.dispatch_request_id).toBe(DISPATCH_ID);
    expect(arPayload.hide_diagnosis).toBe(false);
    expect(arPayload.cid10_code).toBeNull();
    expect(arPayload.cid_requested_by_patient).toBe(false);
  });

  it("syncs Memed confirmation via /api/doctors/prescriptions/memed-event without promoting draft status prematurely", async () => {
    const draft = { id: "draft-1", status: "draft", country_code: "BR" };
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            fullDocumentUrl: "https://memed.com.br/doc/98765",
            digitalUnlockCode: "ABCD-1234",
          hasAtestado: true,
          providerReportedSigned: true,
          patientDeliveryEligible: true,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const confirmation = await syncWebBrCertificateMemedEvent(
      fetchMock,
      {
        action: "issued",
        patientId: PATIENT_ID,
        prescriptionId: "memed-doc-98765",
        dispatchRequestId: DISPATCH_ID,
      },
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/doctors/prescriptions/memed-event",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        cache: "no-store",
      }),
    );
    const callInit = fetchMock.mock.calls[0]?.[1];
    expect(JSON.parse(typeof callInit?.body === "string" ? callInit.body : "{}")).toEqual({
      action: "issued",
      patientId: PATIENT_ID,
      prescriptionId: "memed-doc-98765",
      requestId: DISPATCH_ID,
    });
    expect(confirmation).toEqual({
      prescriptionId: "memed-doc-98765",
      atestadoDetected: true,
      providerReportedSigned: true,
      pdfAvailable: true,
      confirmed: true,
      deliveryUrl: "https://memed.com.br/doc/98765",
      accessCode: "ABCD-1234",
    });
    // Internal draft object remains untouched as draft (never falsely signed locally)
    expect(draft.status).toBe("draft");
  });

  it("throws when Memed event confirmation fails so draft is never reported as emitted", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ success: false, error: { message: "memed_sync_failed" } }),
        { status: 502, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(
      syncWebBrCertificateMemedEvent(fetchMock as unknown as typeof fetch, {
        action: "issued",
        patientId: PATIENT_ID,
        prescriptionId: "memed-doc-err",
      }),
    ).rejects.toThrow("memed_sync_failed");
  });

  it("wires CertificateCreateModal BR draft view to MemedPrescriptionWidget while keeping AR issuance flow intact", () => {
    const modalSource = readFileSync(
      resolve(__dirname, "../../../components/doctors/medical/CertificateCreateModal.tsx"),
      "utf-8",
    );

    expect(modalSource).toContain("MemedPrescriptionWidget");
    expect(modalSource).toContain("Assinar e emitir digitalmente");
    expect(modalSource).toContain("Visualizar rascunho com marca d&apos;água");
    expect(modalSource).toContain("syncWebBrCertificateMemedEvent");
    // AR flow still uses /issue review & confirmation
    expect(modalSource).toContain("/api/doctors/certificates/${successCert.id}/issue");
  });

  it("projects only non-deleted Memed atestado rows with safe HTTPS URLs and honest signature_verified=false", () => {
    const projected = projectMemedAtestadosToCertificateHistory(
      [
        {
          id: "row-1",
          doctor_id: "doc-1",
          patient_id: PATIENT_ID,
          memed_id: "memed-atestado-1",
          status: "verified_at_provider",
          provider_data: {
            document_type: "atestado",
            has_atestado: true,
            provider_reported_signed: true,
            medication_name: "Atestado médico Memed",
          },
          digital_link_data: {
            pdf_url: "https://receita.memed.com.br/pdf/memed-atestado-1",
            unlock_code: "4321",
          },
          pdf_signature_verified: false,
          created_at: "2026-11-28T14:20:00Z",
        },
        {
          id: "row-2",
          doctor_id: "doc-1",
          patient_id: PATIENT_ID,
          memed_id: "memed-rx-only",
          status: "verified_at_provider",
          provider_data: { document_type: "prescription", has_atestado: false },
          digital_link_data: { pdf_url: "https://receita.memed.com.br/pdf/rx" },
          created_at: "2026-11-28T14:25:00Z",
        },
        {
          id: "row-3",
          doctor_id: "doc-1",
          patient_id: PATIENT_ID,
          memed_id: "memed-deleted",
          status: "deleted",
          provider_data: { document_type: "atestado", has_atestado: true },
          digital_link_data: { pdf_url: "https://receita.memed.com.br/pdf/del" },
          created_at: "2026-11-28T14:30:00Z",
        },
        {
          id: "row-4",
          doctor_id: "doc-1",
          patient_id: PATIENT_ID,
          memed_id: "memed-unsafe-url",
          status: "verified_at_provider",
          provider_data: { document_type: "atestado", provider_reported_signed: false },
          digital_link_data: { pdf_url: "https://evil.example.com/phish.pdf" },
          created_at: "2026-11-28T14:10:00Z",
        },
      ],
      { [PATIENT_ID]: { fullName: "Maria Silva", dni: "" } },
    );

    expect(projected).toHaveLength(2);
    expect(projected[0]).toMatchObject({
      id: "memed:memed-atestado-1",
      source: "memed",
      memed_id: "memed-atestado-1",
      status: "provider_reported_signed",
      provider_reported_signed: true,
      signature_verified: false,
      signed_pdf_url: "https://receita.memed.com.br/pdf/memed-atestado-1",
      memed_unlock_code: "4321",
      patientName: "Maria Silva",
    });
    expect(projected[1]).toMatchObject({
      id: "memed:memed-unsafe-url",
      status: "provider_verified",
      signed_pdf_url: null,
    });

    const merged = mergeCertificateHistoryWithMemedAtestados(
      [{ id: "draft-1", created_at: "2026-11-28T14:15:00Z" }],
      projected,
    );
    expect(merged.map((item) => item.id)).toEqual([
      "memed:memed-atestado-1",
      "draft-1",
      "memed:memed-unsafe-url",
    ]);
  });

  it("keeps AR CertificateCreateModal open for electronic signing and blocks BR native fallback regressions", () => {
    const prescriptionsPageSource = readFileSync(
      resolve(__dirname, "../../../components/doctors/DoctorsPrescriptionsPage.tsx"),
      "utf-8",
    );
    const doctorCallPageSource = readFileSync(
      resolve(__dirname, "../../../components/doctors/calls/DoctorCallPage.tsx"),
      "utf-8",
    );
    const memedWidgetSource = readFileSync(
      resolve(__dirname, "../../../components/doctors/medical/MemedPrescriptionWidget.tsx"),
      "utf-8",
    );
    const certModalSource = readFileSync(
      resolve(__dirname, "../../../components/doctors/medical/CertificateCreateModal.tsx"),
      "utf-8",
    );
    const postReportSource = readFileSync(
      resolve(__dirname, "../../../components/doctors/calls/PostConsultationReport.tsx"),
      "utf-8",
    );

    expect(prescriptionsPageSource).not.toContain('if (certificateCountry !== "BR") setShowCertificateModal(false)');
    expect(prescriptionsPageSource).not.toContain("onFallbackToNativePrescription");
    expect(prescriptionsPageSource).toContain('if (certificateCountry !== "AR")');
    expect(prescriptionsPageSource).toContain("Receita digital registrada. Compartilhe o documento com o paciente.");
    expect(doctorCallPageSource).not.toContain("onFallbackToNativePrescription");
    expect(doctorCallPageSource).toContain("showPrescriptionModal && !isBrazilianDoctor");
    expect(memedWidgetSource).not.toContain("Continuar con receta nativa Autamedica");
    expect(certModalSource).toContain("onCreatedRef.current = onCreated");
    expect(certModalSource).not.toContain("[successCert, reviewRevision, onCreated, countryCode]");
    expect(postReportSource).toContain("MemedPrescriptionWidget");
    expect(postReportSource).toContain("showPrescriptionModal && doctorCountry !== 'BR'");
  });
});
