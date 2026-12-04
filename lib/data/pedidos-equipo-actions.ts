"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sql } from "@/lib/db";
import { requireWriter } from "@/lib/auth/server";
import { urlApp } from "@/lib/app-url";
import { publicarEnCanalIAs } from "@/lib/clickup/chat";
import { syncLogEntryToClickUp } from "@/lib/clickup/client";
import { addDaysIso, hoySantiago, toIso } from "@/lib/dates";
import { obtenerResumenGSC } from "@/lib/google/gsc";
import { obtenerTraficoOrganicoGA4 } from "@/lib/google/ga4";
import { probarConexionGoogleAds } from "@/lib/google/ads";
import { obtenerResumenMeta, parseExcluirCampanas } from "@/lib/meta/client";
import { redactarMensajePedido, TIPO_PEDIDO_LABEL, TIPOS_PEDIDO, type TipoPedido } from "@/lib/pedidos-equipo-tipos";

export interface AccionPedidoResultado {
  ok: boolean;
  error?: string;
  nota?: string;
}

function esTipo(v: string): v is TipoPedido {
  return (TIPOS_PEDIDO as readonly string[]).includes(v);
}

async function bitacora(clientId: string, titulo: string, contenido: string, creadoPor: string) {
  const [{ id: logId }] = await sql<{ id: string }[]>`
    insert into log_entries (client_id, titulo, tipo, contenido, sync_status, creado_por)
    values (${clientId}, ${titulo}, 'Pedido a otro equipo', ${contenido}, 'pendiente_sync', ${creadoPor})
    returning id
  `;
  after(async () => {
    const sync = await syncLogEntryToClickUp({ clientId, fecha: new Date().toISOString().slice(0, 10), titulo, tipo: "Pedido a otro equipo", contenido });
    if (sync.ok) await sql`update log_entries set sync_status = 'ok', clickup_page_id = ${sync.clickupPageId ?? null} where id = ${logId}`;
  });
}

/** Crea el borrador del pedido con el mensaje ya redactado en el formato del canal; no se publica nada hasta que la persona lo apruebe. */
export async function crearPedidoEquipo(formData: FormData): Promise<AccionPedidoResultado> {
  const session = await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  const tipo = String(formData.get("tipo") ?? "");
  const detalle = String(formData.get("detalle") ?? "").trim();
  if (!clientId || !esTipo(tipo)) return { ok: false, error: "Elige el tipo de pedido." };
  if (tipo === "otro" && !detalle) return { ok: false, error: "Cuenta qué necesitas." };
  try {
    const [c] = await sql<{ nombre: string }[]>`select nombre from clients where id = ${clientId}`;
    if (!c) return { ok: false, error: "No encontré el cliente." };
    const base = urlApp();
    const mensaje = redactarMensajePedido({ clienteNombre: c.nombre, tipo, detalle, fichaUrl: base ? `${base}/clientes/${clientId}` : null });
    await sql`insert into pedidos_equipo (client_id, tipo, detalle, mensaje, creado_por) values (${clientId}, ${tipo}, ${detalle}, ${mensaje}, ${session.userId})`;
  } catch {
    return { ok: false, error: "No se pudo crear el pedido (¿falta aplicar la migración 0025?)." };
  }
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

/** Publica el mensaje (ya aprobado y posiblemente editado por la persona) en #ias-interaccion y deja el pedido "esperando". */
export async function enviarPedidoEquipo(formData: FormData): Promise<AccionPedidoResultado> {
  const session = await requireWriter();
  const id = String(formData.get("id") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const mensaje = String(formData.get("mensaje") ?? "").trim();
  if (!id || !mensaje) return { ok: false, error: "El mensaje está vacío." };
  const [p] = await sql<{ tipo: TipoPedido; estado: string }[]>`select tipo, estado from pedidos_equipo where id = ${id} and client_id = ${clientId}`;
  if (!p) return { ok: false, error: "No encontré el pedido." };
  if (p.estado !== "borrador") return { ok: false, error: "Este pedido ya se envió." };

  const res = await publicarEnCanalIAs(mensaje);
  if (!res.ok) return { ok: false, error: `No se pudo publicar en ClickUp: ${res.error}` };

  await sql`
    update pedidos_equipo set estado = 'esperando', mensaje = ${mensaje}, enviado_en = now(), clickup_message_id = ${res.messageId}
    where id = ${id}
  `;
  await bitacora(clientId, `Pedido a otro equipo · ${TIPO_PEDIDO_LABEL[p.tipo]}`, "Pedido publicado en el canal de las IAs del equipo. Queda esperando respuesta.", session.userId);
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

export async function marcarPedidoRecibido(formData: FormData): Promise<AccionPedidoResultado> {
  await requireWriter();
  const id = String(formData.get("id") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  await sql`update pedidos_equipo set estado = 'recibido', recibido_en = now() where id = ${id} and client_id = ${clientId} and estado = 'esperando'`;
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

export async function cancelarPedidoEquipo(formData: FormData): Promise<AccionPedidoResultado> {
  await requireWriter();
  const id = String(formData.get("id") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  await sql`update pedidos_equipo set estado = 'cancelado' where id = ${id} and client_id = ${clientId}`;
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

/** Verifica en las integraciones que lo pedido ya funciona (Search Console, GA4, Meta, Google Ads). Los pedidos sin verificación automática (WordPress, cambios de página) se cierran a mano. */
export async function verificarPedidoEquipo(formData: FormData): Promise<AccionPedidoResultado> {
  const session = await requireWriter();
  const id = String(formData.get("id") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const [p] = await sql<{ tipo: TipoPedido }[]>`select tipo from pedidos_equipo where id = ${id} and client_id = ${clientId}`;
  if (!p) return { ok: false, error: "No encontré el pedido." };
  const [c] = await sql<
    { nombre: string; gsc_property: string | null; ga4_property_id: string | null; meta_ad_account_id: string | null; meta_token_key: string | null; google_ads_customer_id: string | null; meta_excluir_campanas: string | null }[]
  >`select nombre, gsc_property, ga4_property_id, meta_ad_account_id, meta_token_key, google_ads_customer_id, meta_excluir_campanas from clients where id = ${clientId}`;
  if (!c) return { ok: false, error: "No encontré el cliente." };

  const hasta = toIso(hoySantiago());
  const desde = addDaysIso(hasta, -7);
  const resultados: string[] = [];
  const faltan: string[] = [];
  try {
    if (p.tipo === "codigos_analytics") {
      if (!c.ga4_property_id && !c.gsc_property) return { ok: false, error: "Primero carga el GA4 Property ID y/o la propiedad de Search Console en Integraciones." };
      if (c.ga4_property_id) {
        try {
          const g = await obtenerTraficoOrganicoGA4(c.ga4_property_id, desde, hasta);
          resultados.push(`GA4 responde (${g.sesiones} visitas orgánicas en 7 días)`);
        } catch (e) {
          faltan.push(`GA4: ${e instanceof Error ? e.message : "sin respuesta"}`);
        }
      }
      if (c.gsc_property) {
        try {
          await obtenerResumenGSC(c.gsc_property, addDaysIso(hasta, -14), addDaysIso(hasta, -3));
          resultados.push("Search Console responde");
        } catch (e) {
          faltan.push(`Search Console: ${e instanceof Error ? e.message : "sin respuesta"}`);
        }
      }
    } else if (p.tipo === "conexion_ads") {
      if (!c.meta_ad_account_id && !c.google_ads_customer_id) return { ok: false, error: "Primero carga el Ad Account de Meta y/o el ID de Google Ads en Integraciones." };
      if (c.meta_ad_account_id) {
        try {
          await obtenerResumenMeta({ adAccountId: c.meta_ad_account_id, metaTokenKey: c.meta_token_key, excluirCampanas: parseExcluirCampanas(c.meta_excluir_campanas) }, desde, hasta);
          resultados.push("Meta responde");
        } catch (e) {
          faltan.push(`Meta: ${e instanceof Error ? e.message : "sin respuesta"}`);
        }
      }
      if (c.google_ads_customer_id) {
        try {
          await probarConexionGoogleAds(c.google_ads_customer_id);
          resultados.push("Google Ads responde");
        } catch (e) {
          faltan.push(`Google Ads: ${e instanceof Error ? e.message : "sin respuesta"}`);
        }
      }
    } else {
      return { ok: false, error: "Este tipo de pedido no se puede verificar solo: ciérralo a mano." };
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo verificar." };
  }

  if (faltan.length > 0) {
    const nota = `Todavía no: ${faltan.join(" · ")}${resultados.length ? ` (ok: ${resultados.join(", ")})` : ""}`;
    await sql`update pedidos_equipo set verificacion_nota = ${nota} where id = ${id}`;
    revalidatePath(`/clientes/${clientId}`);
    return { ok: false, error: nota };
  }
  const nota = `Verificado: ${resultados.join(", ")}.`;
  await sql`update pedidos_equipo set estado = 'verificado', verificado_en = now(), verificacion_nota = ${nota} where id = ${id}`;
  await bitacora(clientId, `Pedido verificado · ${TIPO_PEDIDO_LABEL[p.tipo]}`, nota, session.userId);
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true, nota };
}

/** Cierre manual para pedidos que no se verifican solos (acceso a WordPress, cambios de página). */
export async function cerrarPedidoEquipo(formData: FormData): Promise<AccionPedidoResultado> {
  const session = await requireWriter();
  const id = String(formData.get("id") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const [p] = await sql<{ tipo: TipoPedido }[]>`select tipo from pedidos_equipo where id = ${id} and client_id = ${clientId}`;
  if (!p) return { ok: false, error: "No encontré el pedido." };
  await sql`update pedidos_equipo set estado = 'verificado', verificado_en = now(), verificacion_nota = 'Cerrado a mano.' where id = ${id}`;
  await bitacora(clientId, `Pedido cerrado · ${TIPO_PEDIDO_LABEL[p.tipo]}`, "Cerrado a mano.", session.userId);
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}
