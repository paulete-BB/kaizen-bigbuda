import { describe, expect, it } from "vitest";
import { calcularRitmo } from "./pacing";

describe("calcularRitmo", () => {
  it("gasto 0 con presupuesto cargado: 0% del ritmo (subgasto real, no un dato perdido)", () => {
    expect(calcularRitmo({ gasto: 0, presupuesto: 300000, dia: 14, anio: 2026, mes: 12 })?.ritmoPct).toBe(0);
  });
  it("a mitad de mes con la mitad gastada: al ritmo", () => {
    const r = calcularRitmo({ gasto: 150000, presupuesto: 300000, dia: 15, anio: 2026, mes: 6 })!;
    expect(r.ritmoPct).toBe(100);
    expect(r.proyeccionCierre).toBe(300000);
  });
  it("sobregasto: 60% gastado al 30% del mes", () => {
    expect(calcularRitmo({ gasto: 180000, presupuesto: 300000, dia: 9, anio: 2026, mes: 6 })?.ritmoPct).toBe(200);
  });
  it("sin presupuesto no hay ritmo", () => {
    expect(calcularRitmo({ gasto: 10, presupuesto: 0, dia: 5, anio: 2026, mes: 6 })).toBeNull();
  });
});
