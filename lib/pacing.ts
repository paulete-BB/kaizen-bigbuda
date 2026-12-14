/**
 * Ritmo de gasto del mes (pacing), sin dependencias de servidor.
 * `ritmoPct` = % del presupuesto gastado / % del mes transcurrido × 100: 100 = al ritmo, >100 sobregasto, <100 subgasto.
 * (Antes `guardarAvanceBloque` guardaba solo gasto/presupuesto, sin considerar el día del mes, y el resto de la app lo leía
 * como ritmo: un presupuesto cargado sin gasto salía "100% bajo el ritmo".)
 */

export interface RitmoGasto {
  /** Porcentaje del presupuesto ya gastado. */
  gastadoPct: number;
  /** Porcentaje del mes transcurrido (día actual / días del mes). */
  mesPct: number;
  ritmoPct: number;
  /** Gasto proyectado al cierre del mes si se mantiene el ritmo diario. */
  proyeccionCierre: number;
}

export function diasDelMes(anio: number, mes: number): number {
  return new Date(anio, mes, 0).getDate();
}

/** `dia` es el día del mes de hoy (1-31). Para un mes ya cerrado, pasar el último día. */
export function calcularRitmo(input: { gasto: number; presupuesto: number; dia: number; anio: number; mes: number }): RitmoGasto | null {
  const { gasto, presupuesto, anio, mes } = input;
  if (!(presupuesto > 0) || gasto < 0) return null;
  const total = diasDelMes(anio, mes);
  const dia = Math.min(Math.max(input.dia, 1), total);
  const gastadoPct = (gasto / presupuesto) * 100;
  const mesPct = (dia / total) * 100;
  return { gastadoPct, mesPct, ritmoPct: Math.round((gastadoPct / mesPct) * 100), proyeccionCierre: Math.round((gasto / dia) * total) };
}
