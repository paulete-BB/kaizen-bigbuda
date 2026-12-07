import type { FilaAds } from "@/lib/data/mi-dia";
import { SERVICIO_ADS_LABEL } from "@/lib/data/mi-dia";

/**
 * Resumen diario de la cartera de Ads para mandar por chat de ClickUp.
 * La tabla va dentro de un bloque de código con columnas alineadas a mano:
 * el chat de ClickUp no garantiza renderizar tablas markdown, un bloque
 * monoespaciado se ve igual en todas partes.
 */

const ICONO = { rojo: "🔴", ambar: "🟠", verde: "🟢" } as const;

function monto(n: number | null): string {
  return n == null ? "—" : "$" + n.toLocaleString("es-CL", { maximumFractionDigits: 2 });
}

function recortar(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

function pad(s: string, n: number): string {
  return s + " ".repeat(Math.max(0, n - [...s].length));
}

export function armarTablaCartera(filas: FilaAds[]): string {
  const filasTabla = filas.map((f) => ({
    estado: ICONO[f.semaforo],
    cliente: recortar(f.clienteNombre, 24),
    servicio: SERVICIO_ADS_LABEL[f.servicioTipo] ?? f.servicioTipo,
    ayer: f.ayer ? `${monto(f.ayer.gasto)} · ${f.ayer.conversiones ?? "—"} conv · CPA ${monto(f.ayer.cpa)}` : "sin dato de ayer",
    motivo: recortar(f.motivos.map((m) => m.texto).join("; ") || "al día", 60),
  }));
  const cab = { estado: "", cliente: "Cliente", servicio: "Servicio", ayer: "Ayer", motivo: "Motivo" };
  const todas = [cab, ...filasTabla];
  const ancho = (k: keyof typeof cab) => Math.max(...todas.map((r) => [...r[k]].length));
  const w = { cliente: ancho("cliente"), servicio: ancho("servicio"), ayer: ancho("ayer") };
  const linea = (r: typeof cab) => `${pad(r.estado, 2)} ${pad(r.cliente, w.cliente)} | ${pad(r.servicio, w.servicio)} | ${pad(r.ayer, w.ayer)} | ${r.motivo}`;
  return ["```", linea(cab), ...filasTabla.map(linea), "```"].join("\n");
}

export function armarMensajeResumenCartera(filas: FilaAds[], fechaLarga: string): string {
  const rojo = filas.filter((f) => f.semaforo === "rojo").length;
  const ambar = filas.filter((f) => f.semaforo === "ambar").length;
  const encabezado = `**Resumen diario de Kaizen · Cartera de Ads** · ${fechaLarga}`;
  if (filas.length === 0) return `${encabezado}\n\nNo hay servicios de Ads activos.`;
  const resumen = `${filas.length} servicios: ${rojo} en rojo, ${ambar} en ámbar, ${filas.length - rojo - ambar} al día. Los números de "ayer" salen de los snapshots que guarda Kaizen cada mañana.`;
  return `${encabezado}\n${resumen}\n\n${armarTablaCartera(filas)}`;
}
