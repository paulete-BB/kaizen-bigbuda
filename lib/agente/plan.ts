import type { ItemPlan } from "@/lib/agente/tipos";

/** Lo que queda abierto del plan, en el texto que se guarda como "próximos pasos" y que lee la próxima optimización. */
export function proximosPasosDesdePlan(plan: ItemPlan[]): string {
  const abiertos = plan.filter((it) => it.estado === "pendiente");
  if (abiertos.length === 0) return "";
  return abiertos
    .map((it) => {
      const etiqueta = it.tipo === "esperar_datos" ? "En espera de datos" : it.tipo === "revisar" ? "Revisar" : "Pendiente";
      const desde = it.revisarEn ? ` (desde ${it.revisarEn})` : "";
      return `- ${etiqueta}${desde}: ${it.titulo}`;
    })
    .join("\n");
}

export interface PlanClasificado {
  /** Se puede (y se debe) hacer ya: acciones sin fecha de espera y ítems cuya fecha de revisión ya llegó. */
  accionables: ItemPlan[];
  /** En espera con fecha futura: no tocar todavía. */
  enEspera: ItemPlan[];
}

/** Separa lo accionable hoy de lo que está esperando una fecha futura. Solo mira los ítems pendientes. */
export function clasificarPlan(plan: ItemPlan[], hoyIso: string): PlanClasificado {
  const abiertos = plan.filter((i) => i.estado === "pendiente");
  const enEspera = abiertos.filter((i) => i.revisarEn && i.revisarEn > hoyIso);
  const accionables = abiertos.filter((i) => !(i.revisarEn && i.revisarEn > hoyIso));
  return { accionables, enEspera };
}
