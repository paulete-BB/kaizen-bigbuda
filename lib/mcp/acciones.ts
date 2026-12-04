import { after } from "next/server";
import { sql } from "@/lib/db";
import { urlApp } from "@/lib/app-url";
import { publicarEnCanalIAs, publicarEnDmPaulete } from "@/lib/clickup/chat";
import { syncLogEntryToClickUp } from "@/lib/clickup/client";
import { fmtSantiago, ventanaDeRevision } from "@/lib/horario-habil";
import { redactarMensajePedido, TIPO_PEDIDO_LABEL, TIPOS_PEDIDO, type TipoPedido } from "@/lib/pedidos-equipo-tipos";

/** Acciones de escritura del conector MCP (sin sesión de usuario: se atribuyen a Paulete). */

async function usuarioPaulete(): Promise<string | null> {
  const [u] = await sql<{ id: string }[]>`select id from users where email = 'paulete@bigbuda.com'`;
  return u?.id ?? null;
}

async function bitacora(clientId: string, titulo: string, tipo: string, contenido: string, creadoPor: string | null) {
  const [{ id: logId }] = await sql<{ id: string }[]>`
    insert into log_entries (client_id, titulo, tipo, contenido, sync_status, creado_por)
    values (${clientId}, ${titulo}, ${tipo}, ${contenido}, 'pendiente_sync', ${creadoPor})
    returning id
  `;
  after(async () => {
    const sync = await syncLogEntryToClickUp({ clientId, fecha: new Date().toISOString().slice(0, 10), titulo, tipo, contenido });
    if (sync.ok) await sql`update log_entries set sync_status = 'ok', clickup_page_id = ${sync.clickupPageId ?? null} where id = ${logId}`;
  });
}

const UUID = /^[0-9a-f-]{36}$/i;

export async function crearPedidoEquipoMcp(a: { cliente_id?: string; tipo?: string; detalle?: string }) {
  const tipo = String(a.tipo ?? "");
  if (!UUID.test(a.cliente_id ?? "")) throw new Error("cliente_id inválido.");
  if (!(TIPOS_PEDIDO as readonly string[]).includes(tipo)) throw new Error(`tipo inválido. Opciones: ${TIPOS_PEDIDO.join(", ")}.`);
  const detalle = String(a.detalle ?? "").trim();
  if (tipo === "otro" && !detalle) throw new Error("Para tipo 'otro' hay que contar qué se necesita en `detalle`.");
  const [c] = await sql<{ nombre: string }[]>`select nombre from clients where id = ${a.cliente_id!}`;
  if (!c) throw new Error("Cliente no encontrado.");
  const base = urlApp();
  const mensaje = redactarMensajePedido({ clienteNombre: c.nombre, tipo: tipo as TipoPedido, detalle, fichaUrl: base ? `${base}/clientes/${a.cliente_id}` : null });
  const [p] = await sql<{ id: string }[]>`
    insert into pedidos_equipo (client_id, tipo, detalle, mensaje, creado_por)
    values (${a.cliente_id!}, ${tipo}, ${detalle}, ${mensaje}, ${await usuarioPaulete()}) returning id`;
  return { pedido_id: p.id, estado: "borrador", mensaje, nota: "Es un borrador: no se publicó nada. Muéstraselo a Paulete y, solo si lo aprueba, usa publicar_pedido_equipo." };
}

export async function publicarPedidoEquipoMcp(a: { pedido_id?: string; mensaje?: string; confirmado_por_paulete?: boolean }) {
  if (a.confirmado_por_paulete !== true) throw new Error("Falta la aprobación de Paulete: pídele que apruebe el mensaje y vuelve a llamar con confirmado_por_paulete=true.");
  if (!UUID.test(a.pedido_id ?? "")) throw new Error("pedido_id inválido.");
  const [p] = await sql<{ tipo: TipoPedido; estado: string; client_id: string; mensaje: string }[]>`select tipo, estado, client_id, mensaje from pedidos_equipo where id = ${a.pedido_id!}`;
  if (!p) throw new Error("Pedido no encontrado.");
  if (p.estado !== "borrador") throw new Error("Este pedido ya se envió o fue cancelado.");
  const mensaje = (a.mensaje ?? p.mensaje).trim();
  if (!mensaje) throw new Error("El mensaje está vacío.");
  await exigirHorarioHabil();
  const res = await publicarEnCanalIAs(mensaje);
  if (!res.ok) throw new Error(`No se pudo publicar en ClickUp: ${res.error}`);
  await sql`update pedidos_equipo set estado = 'esperando', mensaje = ${mensaje}, enviado_en = now(), clickup_message_id = ${res.messageId} where id = ${a.pedido_id!}`;
  await bitacora(p.client_id, `Pedido a otro equipo · ${TIPO_PEDIDO_LABEL[p.tipo]}`, "Pedido a otro equipo", "Pedido publicado en el canal de las IAs del equipo. Queda esperando respuesta.", await usuarioPaulete());
  return { pedido_id: a.pedido_id, estado: "esperando", publicado: true };
}

export async function anotarBitacoraMcp(a: { cliente_id?: string; titulo?: string; contenido?: string }) {
  if (!UUID.test(a.cliente_id ?? "")) throw new Error("cliente_id inválido.");
  const titulo = String(a.titulo ?? "").trim();
  const contenido = String(a.contenido ?? "").trim();
  if (!titulo || !contenido) throw new Error("Faltan titulo y contenido.");
  if (titulo.length > 120 || contenido.length > 3000) throw new Error("Texto demasiado largo (título 120, contenido 3000).");
  const [c] = await sql<{ id: string }[]>`select id from clients where id = ${a.cliente_id!}`;
  if (!c) throw new Error("Cliente no encontrado.");
  await bitacora(a.cliente_id!, titulo, "Nota", contenido, await usuarioPaulete());
  return { anotado: true, nota: "Queda en la bitácora interna y se sincroniza a ClickUp en segundo plano." };
}

export async function recordatorioDmMcp(a: { texto?: string }) {
  const texto = String(a.texto ?? "").trim();
  if (!texto) throw new Error("Falta el texto.");
  if (texto.length > 2000) throw new Error("Texto demasiado largo (máx. 2000).");
  const res = await publicarEnDmPaulete(`**Recordatorio de Kaizen** · ${texto}`);
  if (!res.ok) throw new Error(`No se pudo enviar el DM: ${res.error}`);
  return { enviado: true };
}

export async function ventanaRevisionMcp() {
  const feriados = (await sql<{ fecha: string }[]>`select fecha::text as fecha from holidays`).map((h) => h.fecha);
  const v = ventanaDeRevision(new Date(), feriados);
  return {
    dentro_de_horario_habil: v.dentroDeHorario,
    horario: "lunes a viernes (sin feriados) de 9:00 a 19:00, hora de Chile",
    motivo_fuera_de_horario: v.motivo,
    ahora: fmtSantiago(new Date()),
    leer_desde: v.desde.toISOString(),
    leer_desde_hora_chile: fmtSantiago(v.desde),
    proxima_apertura: fmtSantiago(v.apertura),
    instruccion: v.dentroDeHorario
      ? "Estás en horario hábil: revisa y responde todo lo ocurrido desde `leer_desde` (el último cierre hábil), incluidos fines de semana y noches."
      : "Fuera de horario hábil: no revises ni respondas. En la próxima apertura, lee todo desde `leer_desde`.",
  };
}

/** Publicar en el canal del equipo solo en horario hábil (el equipo no debe recibir mensajes de IA de noche ni en fin de semana). */
export async function exigirHorarioHabil() {
  const feriados = (await sql<{ fecha: string }[]>`select fecha::text as fecha from holidays`).map((h) => h.fecha);
  const v = ventanaDeRevision(new Date(), feriados);
  if (!v.dentroDeHorario) throw new Error(`Fuera de horario hábil (${v.motivo}). El pedido queda como borrador: publícalo en la próxima apertura (${fmtSantiago(v.apertura)}).`);
}
