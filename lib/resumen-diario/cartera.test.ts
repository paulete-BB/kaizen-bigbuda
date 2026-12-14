import { describe, expect, it } from "vitest";
import type { FilaAds } from "@/lib/data/mi-dia";
import { armarMensajeResumenCartera } from "./cartera";

const base: FilaAds = {
  optimizationId: null, clienteId: "1", clienteNombre: "Tecny Stand", servicioTipo: "meta_ads", responsable: null,
  fechaProgramada: null, diasAtraso: 0, semaforo: "verde", motivos: [], ayer: null, pendientes: null,
  ultimaOptimizacion: null, agenteEstado: null, aprobacionesSinRespuesta: 0, conAprobacionPendiente: false,
  pendientesClasificados: { accionables: [], enEspera: [] }, conversiones7d: null, presupuesto: null,
};

describe("resumen diario de cartera", () => {
  it("arma encabezado, conteo y filas alineadas", () => {
    const filas: FilaAds[] = [
      { ...base, semaforo: "rojo", motivos: [{ texto: "Sin conversiones ayer", nivel: "rojo" }], ayer: { fecha: "2026-12-06", gasto: 12000, conversiones: 0, cpa: null } },
      { ...base, clienteNombre: "Comercial Loyola", servicioTipo: "google_ads" },
    ];
    const msg = armarMensajeResumenCartera(filas, "lunes 7 de diciembre");
    expect(msg).toContain("2 servicios: 1 en rojo, 0 en ámbar, 1 al día");
    expect(msg).toMatch(/🔴\s+Tecny Stand/);
    expect(msg).toContain("$12.000 · 0 conv · CPA —");
    expect(msg).toContain("Sin conversiones ayer");
    expect(msg).toContain("sin dato de ayer");
    expect(msg.match(/```/g)?.length).toBe(2);
  });
  it("sin servicios avisa", () => {
    expect(armarMensajeResumenCartera([], "hoy")).toContain("No hay servicios de Ads activos");
  });
});
