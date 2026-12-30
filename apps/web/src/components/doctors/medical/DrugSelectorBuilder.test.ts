// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DrugSelectorBuilder, formatPvpReferencia } from "./DrugSelectorBuilder";
import type { DrugChipItem } from "./drug-selector-fuzzy";
import { FarmalinkAuditPreview } from "./FarmalinkAuditPreview";

vi.mock("@autamedica/ui", () => ({ motionDistance: { subtle: 0 } }));
vi.mock("framer-motion", () => ({
  motion: { div: ({ children }: { children: ReactNode }) => createElement("div", null, children) },
}));
vi.mock("@/components/ui/motion/MotionPrimitives", () => ({
  useEffectiveReducedMotion: () => true,
  getMotionTransition: () => ({}),
  MotionStatePanel: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/ErrorBoundary", () => ({ withErrorBoundary: (component: unknown) => component }));

describe("selector de medicamentos #1122", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onChange = vi.fn();

  beforeEach(() => {
    onChange.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  async function renderSelector(
    contraindications: string[] = [],
    items: DrugChipItem[] = [],
  ) {
    await act(async () => root.render(createElement(DrugSelectorBuilder, {
      items, onChange, contraindications,
    })));
  }

  const arItemsWithPvp = [
    {
      codProducto: "00246",
      principioActivo: "PREDNISOLONA",
      marca: "DELTISONA",
      presentacion: "COMP X 20",
      laboratorio: "SANOFI",
      catalogVersion: "2026.12-AR",
      pvpReferencia: 12450.5,
    },
    {
      codProducto: "00999",
      principioActivo: "PREDNISOLONA",
      marca: null,
      presentacion: "GOTAS X 15 ML",
      laboratorio: null,
      catalogVersion: "2026.12-AR",
      pvpReferencia: null,
    },
    {
      codProducto: "01000",
      principioActivo: "PREDNISOLONA",
      marca: null,
      presentacion: "COMP X 10",
      laboratorio: null,
      catalogVersion: "2026.12-AR",
      pvpReferencia: 0,
    },
  ];

  function stubArPresentationsFetch() {
    const network = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: arItemsWithPvp } }),
    }));
    vi.stubGlobal("fetch", network);
    return network;
  }

  async function typeQuery(text: string) {
    const input = container.querySelector("input");
    if (!input) throw new Error("Falta la búsqueda de medicamentos");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return input;
  }

  async function enter(input: HTMLInputElement) {
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" }));
    });
  }

  function button(label: string) {
    return Array.from(container.querySelectorAll("button")).find((item) => item.textContent?.includes(label));
  }

  it.each(["Enter", "Agregar"])("guarda el genérico después de buscar la marca con %s", async (action) => {
    await renderSelector();
    const input = await typeQuery("Tafirol");
    if (action === "Enter") await enter(input);
    else await act(async () => button("Agregar")?.click());
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ name: "Paracetamol", dosage: "" })]);
    expect(input.value).toBe("");
  });

  it("una errata o prefijo requiere selección explícita", async () => {
    await renderSelector();
    for (const text of ["lo", "Tafriol"]) {
      await enter(await typeQuery(text));
      expect(button("Agregar")).toBeUndefined();
      expect(onChange).not.toHaveBeenCalled();
    }
    expect(button("Paracetamol")?.textContent).toContain("Tafirol");
    await act(async () => button("Paracetamol")?.click());
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ name: "Paracetamol", dosage: "" })]);
  });

  it("retira el resultado al cambiar de paciente sin permitir reingresarlo por teclado", async () => {
    await renderSelector();
    const input = await typeQuery("Actron");
    expect(button("Ibuprofeno")).toBeDefined();
    await renderSelector(["Ibuprofeno"]);
    await enter(input);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("alergias");
    expect(button("Agregar")).toBeUndefined();
    expect(button("Ibuprofeno")).toBeUndefined();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("formatea PVP referencia solo cuando es un precio positivo", () => {
    expect(formatPvpReferencia(12450.5)).toContain("PVP referencia");
    expect(formatPvpReferencia(12450.5)).toContain("12.450,50");
    expect(formatPvpReferencia(12450.5)).toContain("precio de lista sin cobertura");
    for (const invalid of [null, undefined, 0, -10, Number.NaN]) {
      expect(formatPvpReferencia(invalid)).toBeNull();
    }
  });

  it("muestra PVP referencia en el dropdown AR solo en la presentación con precio positivo", async () => {
    stubArPresentationsFetch();
    await renderSelector();
    await typeQuery("prednisolona");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    const dropdown = container.querySelector('[data-testid="farmalink-ar-presentations-dropdown"]');
    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).toContain("PVP referencia");
    expect(dropdown?.textContent).toContain("12.450,50");
    expect(dropdown?.textContent).toContain("precio de lista sin cobertura");
    expect(dropdown?.textContent?.match(/PVP referencia/g)).toHaveLength(1);
  });

  it("muestra PVP referencia en el picker AR del medicamento activo solo con precio positivo", async () => {
    stubArPresentationsFetch();
    await renderSelector([], [{
      id: "chip-1",
      name: "Prednisolona",
      dosage: "",
      frequency: "",
      duration: "",
      instructions: "",
    }]);
    await act(async () => button("Buscar presentación AR")?.click());
    const panel = container.querySelector('[data-testid="farmalink-ar-presentation-panel"]');
    expect(panel).not.toBeNull();
    expect(panel?.textContent).toContain("PVP referencia");
    expect(panel?.textContent).toContain("12.450,50");
    expect(panel?.textContent).toContain("precio de lista sin cobertura");
    expect(panel?.textContent?.match(/PVP referencia/g)).toHaveLength(1);
  });

  it("la auditoría consulta datos simulados sin emitir, exportar ni acceder a la red", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    await act(async () => root.render(createElement(FarmalinkAuditPreview)));
    const preview = container.querySelector("dl")?.textContent;
    expect(preview).toContain("Paciente de Prueba");
    expect(preview).toContain("CUIR QA-1122");
    expect(preview).toContain("Sin validez para dispensa");
    await typeQuery("Tafriol");
    expect(container.querySelector("li")?.textContent).toContain("Paracetamol");
    expect(container.querySelector("li")?.textContent).toContain("Tafirol");
    await act(async () => button("Actron")?.click());
    expect(container.querySelector("li")).toBeNull();
    expect(container.textContent).toContain("excluido por alergia");
    expect(container.querySelector("dl")?.textContent).toBe(preview);
    expect(container.querySelector("form, [download], [type=submit]")).toBeNull();
    expect(Array.from(container.querySelectorAll("a"), (link) => link.getAttribute("href"))).toEqual(["/auth/logout"]);
    expect(network).not.toHaveBeenCalled();
  });
});
