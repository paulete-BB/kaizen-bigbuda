import { describe, expect, it } from "vitest";
import { clasificarPlan, proximosPasosDesdePlan } from "./plan";
import type { ItemPlan } from "./tipos";

const it_ = (p: Partial<ItemPlan>): ItemPlan => ({ id: "a", prioridad: "media", tipo: "accion", titulo: "x", detalle: "", estado: "pendiente", ...p });

describe("clasificarPlan", () => {
  it("separa lo accionable de lo que espera una fecha futura", () => {
    const plan = [it_({ id: "1" }), it_({ id: "2", tipo: "esperar_datos", revisarEn: "2026-12-20" }), it_({ id: "3", tipo: "revisar", revisarEn: "2026-12-10" }), it_({ id: "4", estado: "hecha" })];
    const r = clasificarPlan(plan, "2026-12-14");
    expect(r.accionables.map((i) => i.id)).toEqual(["1", "3"]);
    expect(r.enEspera.map((i) => i.id)).toEqual(["2"]);
  });
  it("lo resuelto deja de aparecer en los próximos pasos", () => {
    expect(proximosPasosDesdePlan([it_({ titulo: "A", estado: "hecha" })])).toBe("");
    expect(proximosPasosDesdePlan([it_({ titulo: "B" })])).toBe("- Pendiente: B");
  });
});
