import { useState } from "react";
import { FileText, LogOut, Search, ShieldCheck } from "lucide-react";
import { withErrorBoundary } from "@/components/ErrorBoundary";
import { drugSearchState, WEB_DRUG_CATALOG } from "./drug-selector-fuzzy";

// Deliberately isolated from the patient picker, prescribing hooks and APIs.
const QA_ALLERGIES = ["Ibuprofeno"];
const BRAND_COUNT = new Set(WEB_DRUG_CATALOG.flatMap(({ brandNames }) => brandNames ?? [])).size;
const QA_FIELDS = [
  ["Profesional", "Médica de Prueba · Medicina general · MN QA-01 · REFEPS QA-01 · Consultorio ficticio, CABA"],
  ["Paciente", "Paciente de Prueba · DNI QA-02 · 01/01/1990 · F · Domicilio ficticio, CABA"],
  ["Cobertura", "Cobertura de prueba · Plan QA · Afiliación QA-02"],
  ["Diagnóstico", "Caso simulado de dolor leve"],
  ["Medicamento", "Paracetamol · 500 mg por comprimido · 1 envase de 10 comprimidos"],
  ["Emisión y vigencia", "01/12/2026 al 30/12/2026"],
  ["Identificación", "CUIR QA-1122 · Código de barras simulado QA-1122"],
  ["Firma profesional", "Simulada · Sin validez para dispensa"],
] as const;

function AuditPreview() {
  const [query, setQuery] = useState("tafi");
  const { matches, blocked } = drugSearchState(query, WEB_DRUG_CATALOG, WEB_DRUG_CATALOG.length, QA_ALLERGIES);
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-sky-700">
            <ShieldCheck aria-hidden className="h-5 w-5" /> AutaMedica · Solo lectura
          </p>
          <h1 className="mt-2 text-2xl font-bold">Receta de prueba</h1>
        </div>
        <a className="inline-flex items-center gap-2 text-sm font-semibold text-sky-700" href="/auth/logout">
          <LogOut aria-hidden className="h-4 w-4" /> Cerrar sesión
        </a>
      </header>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <label htmlFor="qa-drug" className="flex items-center gap-2 font-semibold">
            <Search aria-hidden className="h-5 w-5 text-sky-600" /> Marca o principio activo
          </label>
          <p className="mt-2 text-sm text-slate-600">
            {WEB_DRUG_CATALOG.length} principios o combinaciones · {BRAND_COUNT} marcas
          </p>
          <input
            id="qa-drug"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={160}
            autoComplete="off"
            className="my-3 min-h-11 w-full rounded-xl border border-sky-200 px-3 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <div className="flex flex-wrap gap-2">
            {["lo", "amox", "Tafriol", "Actron"].map((term) => (
              <button type="button" key={term} className="min-h-10 rounded-full bg-sky-50 px-3 text-sm font-semibold text-sky-700 hover:bg-sky-100"
                onClick={() => setQuery(term)}>{term}</button>
            ))}
          </div>
          <p className="mt-4 text-sm text-slate-600">Alergia simulada a ibuprofeno</p>
          <div aria-live="polite" className="mt-3">
            {blocked ? <p className="text-sm font-semibold text-red-700">Resultado excluido por alergia.</p> :
              query.trim().length < 2 ? <p>Escribí al menos dos letras.</p> :
              matches.length === 0 ? <p>Sin coincidencias.</p> :
              <ul className="divide-y divide-sky-100">
                {matches.map(({ option, matchedBrand, quality }) => (
                  <li key={option.name} className="py-3">
                    <strong className="block">{option.name}</strong>
                    <span className="text-sm text-sky-700">
                      {matchedBrand ? "Marca · " + matchedBrand : "Principio activo"}
                      {quality === "fuzzy" && " · Coincidencia aproximada"}
                    </span>
                  </li>
                ))}
              </ul>}
          </div>
        </section>
        <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 font-semibold">
            <FileText aria-hidden className="h-5 w-5 text-sky-600" /> Receta QA-1122
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            {QA_FIELDS.map(([label, value]) => (
              <div key={label}>
                <dt className="font-semibold text-sky-700">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <p className="mt-5 text-sm text-slate-600">
        Esta vista permite consultar el catálogo y una receta ficticia. No incluye datos reales,
        emisión, exportación, administración, pagos ni configuración.
      </p>
    </main>
  );
}

export const FarmalinkAuditPreview = withErrorBoundary(AuditPreview, {
  surface: "farmalink-auditor", variant: "light", homeHref: "/auth/logout",
});
