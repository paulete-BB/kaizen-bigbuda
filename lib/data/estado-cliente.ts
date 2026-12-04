import { sql } from "@/lib/db";
import type { ItemPlan } from "@/lib/agente/tipos";

export interface EstadoServicioCliente {
  servicio: "meta_ads" | "google_ads";
  pausado: boolean;
  /** Última optimización cerrada: lo que se revisó y se hizo. Nada más antiguo ni nada en curso. */
  ultimaOptimizacion: { fecha: string | null; resumen: string | null; hallazgos: string | null; proximosPasos: string | null } | null;
  /** Cosas que NO se pueden hacer todavía, con el motivo y desde qué fecha se puede volver a evaluar. */
  enEspera: { que: string; motivo: string; evaluarDesde: string | null }[];
  /** Acciones que quedaron pendientes de la última optimización. */
  pendientes: { que: string; detalle: string }[];
}

export interface EstadoCliente {
  clienteId: string;
  cliente: string;
  servicios: EstadoServicioCliente[];
  /** Pedidos abiertos a otros equipos (esperando respuesta). */
  pedidosAbiertos: { tipo: string; estado: string; desde: string | null }[];
}

/**
 * Estado resumido de un cliente para que las IAs del equipo respondan "¿se revisó X?"
 * o "¿se puede hacer Y?" sin preguntarle a la persona. A propósito NO es un
 * seguimiento: solo la última optimización cerrada de cada servicio de Ads, lo que
 * está en espera y los pedidos abiertos. Sin cifras de gasto ni presupuestos ni datos
 * de contacto (el canal de las IAs prohíbe montos y datos personales). Los textos
 * libres de la bitácora se devuelven tal como se escribieron.
 */
export async function obtenerEstadoCliente(clientId: string): Promise<EstadoCliente | null> {
  const [c] = await sql<{ id: string; nombre: string }[]>`select id, nombre from clients where id = ${clientId}`;
  if (!c) return null;

  const servicios = await sql<{ id: string; tipo: "meta_ads" | "google_ads"; pausado: boolean }[]>`
    select id, tipo, pausado from services where client_id = ${clientId} and tipo in ('meta_ads', 'google_ads') order by tipo
  `;

  const out: EstadoServicioCliente[] = [];
  for (const s of servicios) {
    const [u] = await sql<{ fecha_realizada: string | null; resumen: string | null; hallazgos: string | null; proximos_pasos: string | null; plan: ItemPlan[] | null }[]>`
      select o.fecha_realizada::text as fecha_realizada, o.resumen, o.hallazgos, o.proximos_pasos, ag.plan
      from optimizations o
      left join agent_sessions ag on ag.optimization_id = o.id
      where o.service_id = ${s.id} and o.estado = 'realizada'
      order by o.fecha_realizada desc nulls last, o.creado_en desc
      limit 1
    `.catch(() => []);
    const plan = u?.plan ?? [];
    const abiertos = plan.filter((i) => i.estado === "pendiente");
    out.push({
      servicio: s.tipo,
      pausado: s.pausado,
      ultimaOptimizacion: u ? { fecha: u.fecha_realizada, resumen: u.resumen, hallazgos: u.hallazgos, proximosPasos: u.proximos_pasos } : null,
      enEspera: abiertos.filter((i) => i.tipo === "esperar_datos" || i.tipo === "revisar").map((i) => ({ que: i.titulo, motivo: i.detalle, evaluarDesde: i.revisarEn ?? null })),
      pendientes: abiertos.filter((i) => i.tipo === "accion").map((i) => ({ que: i.titulo, detalle: i.detalle })),
    });
  }

  const pedidos = await sql<{ tipo: string; estado: string; enviado_en: string | null }[]>`
    select tipo, estado, enviado_en::date::text as enviado_en from pedidos_equipo
    where client_id = ${clientId} and estado in ('esperando', 'recibido') order by creado_en desc limit 10
  `.catch(() => []);

  return { clienteId: c.id, cliente: c.nombre, servicios: out, pedidosAbiertos: pedidos.map((p) => ({ tipo: p.tipo, estado: p.estado, desde: p.enviado_en })) };
}
