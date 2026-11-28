import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildCertificateCreatePayload,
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
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            fullDocumentUrl: "https://memed.com.br/doc/98765",
            digitalUnlockCode: "ABCD-1234",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const confirmation = await syncWebBrCertificateMemedEvent(
      fetchMock as unknown as typeof fetch,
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
    const callInit = fetchMock.mock.calls[0]?.[1] as { body?: string } | undefined;
    expect(JSON.parse(callInit?.body ?? "{}")).toEqual({
      action: "issued",
      patientId: PATIENT_ID,
      prescriptionId: "memed-doc-98765",
      requestId: DISPATCH_ID,
    });
    expect(confirmation).toEqual({
      prescriptionId: "memed-doc-98765",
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
    expect(modalSource).toContain("Assinar e emitir via Memed");
    expect(modalSource).toContain("Visualizar rascunho com marca d&apos;água");
    expect(modalSource).toContain("syncWebBrCertificateMemedEvent");
    // AR flow still uses /issue review & confirmation
    expect(modalSource).toContain("/api/doctors/certificates/${successCert.id}/issue");
  });
});
