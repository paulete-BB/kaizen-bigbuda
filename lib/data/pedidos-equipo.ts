import { sql } from "@/lib/db";
import type { EstadoPedido, TipoPedido } from "@/lib/pedidos-equipo-tipos";

export interface PedidoEquipo {
  id: string;
  tipo: TipoPedido;
  detalle: string;
  mensaje: string;
  estado: EstadoPedido;
  enviadoEn: string | null;
  recibidoEn: string | null;
  verificadoEn: string | null;
  verificacionNota: string | null;
  creadoEn: string;
}

/** Pedidos del cliente, los abiertos primero. Si la tabla todavía no existe en la base (migración 0025 sin aplicar) devuelve `null` en vez de romper la ficha. */
export async function listarPedidosEquipo(clientId: string): Promise<PedidoEquipo[] | null> {
  try {
    const rows = await sql<
      {
        id: string;
        tipo: TipoPedido;
        detalle: string;
        mensaje: string;
        estado: EstadoPedido;
        enviado_en: string | null;
        recibido_en: string | null;
        verificado_en: string | null;
        verificacion_nota: string | null;
        creado_en: string;
      }[]
    >`
      select id, tipo, detalle, mensaje, estado,
             enviado_en::date::text as enviado_en, recibido_en::date::text as recibido_en, verificado_en::date::text as verificado_en,
             verificacion_nota, creado_en::date::text as creado_en
      from pedidos_equipo
      where client_id = ${clientId} and estado <> 'cancelado'
      order by (estado in ('verificado')) , creado_en desc
      limit 30
    `;
    return rows.map((r) => ({
      id: r.id,
      tipo: r.tipo,
      detalle: r.detalle,
      mensaje: r.mensaje,
      estado: r.estado,
      enviadoEn: r.enviado_en,
      recibidoEn: r.recibido_en,
      verificadoEn: r.verificado_en,
      verificacionNota: r.verificacion_nota,
      creadoEn: r.creado_en,
    }));
  } catch {
    return null;
  }
}
