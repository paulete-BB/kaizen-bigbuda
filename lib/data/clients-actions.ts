"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sql } from "@/lib/db";
import { requireWriter } from "@/lib/auth/server";
import { addMeses } from "@/lib/dates";
import { instanciarOnboarding } from "@/lib/data/onboarding";
import { instanciarOffboarding } from "@/lib/data/offboarding";
import { syncLogEntryToClickUp } from "@/lib/clickup/client";
import { itemsBloqueantesSalida } from "@/lib/offboarding-items";

/** Ver el comentario de la misma función en `cliente-actions.ts` — inserta
 * `pendiente_sync` de inmediato y agenda el intento de ClickUp con
 * `after()` para no colgar la acción (era el hang real reportado al
 * ejecutar el checklist de cierre). */
async function registrarBitacora(opts: { clientId: string; titulo: string; tipo: string; contenido: string; creadoPor: string }) {
  const [{ id: logId }] = await sql<{ id: string }[]>`
    insert into log_entries (client_id, titulo, tipo, contenido, sync_status, creado_por)
    values (${opts.clientId}, ${opts.titulo}, ${opts.tipo}, ${opts.contenido}, 'pendiente_sync', ${opts.creadoPor})
    returning id
  `;
  after(async () => {
    const sync = await syncLogEntryToClickUp({
      clientId: opts.clientId,
      fecha: new Date().toISOString().slice(0, 10),
      titulo: opts.titulo,
      tipo: opts.tipo,
      contenido: opts.contenido,
    });
    if (sync.ok) {
      await sql`update log_entries set sync_status = 'ok', clickup_page_id = ${sync.clickupPageId ?? null} where id = ${logId}`;
    }
  });
}

const TIPOS_SERVICIO = ["seo_aeo_geo", "meta_ads", "google_ads"] as const;

export interface CrearClienteResultado {
  ok: boolean;
  error?: string;
}

/**
 * Alta de cliente (§3.1): crea el cliente, sus servicios iniciales y el
 * checklist de onboarding de cada uno — pedido explícito del usuario:
 * "todos los clientes al darles de alta se debe crear el checklist de
 * onboarding automáticamente". Antes se instanciaba recién al abrir la
 * ficha por primera vez; ahora ya existe y es visible desde el momento
 * del alta, sin depender de que alguien entre a la ficha. No programa
 * ninguna optimización todavía — eso sigue disparándolo
 * `activarPrimeraOptimizacionSiCorresponde` (lib/data/onboarding-actions.ts)
 * una vez que los ítems bloqueantes del onboarding estén completos (o un
 * admin lo fuerce): sigue existiendo esa traba a propósito, para no
 * agendar trabajo real antes de tener accesos/contrato listos (§3.8).
 */
export async function crearCliente(formData: FormData): Promise<CrearClienteResultado> {
  await requireWriter();

  const nombre = String(formData.get("nombre") ?? "").trim();
  const empresa = String(formData.get("empresa") ?? "").trim();
  const contactoNombre = String(formData.get("contactoNombre") ?? "").trim();
  const contactoEmail = String(formData.get("contactoEmail") ?? "").trim();
  const contactoTelefono = String(formData.get("contactoTelefono") ?? "").trim();
  const sitioWeb = String(formData.get("sitioWeb") ?? "").trim();
  const industria = String(formData.get("industria") ?? "").trim();

  if (!nombre || !empresa || !contactoNombre || !contactoEmail) {
    return { ok: false, error: "Nombre, empresa, contacto y email son obligatorios." };
  }

  const serviciosSeleccionados = TIPOS_SERVICIO.filter((t) => formData.get(`servicio_${t}`) === "on");
  if (serviciosSeleccionados.length === 0) {
    return { ok: false, error: "Selecciona al menos un servicio para activar." };
  }

  const [cliente] = await sql<{ id: string }[]>`
    insert into clients (nombre, empresa, contacto_nombre, contacto_email, contacto_telefono, sitio_web, industria, estado)
    values (${nombre}, ${empresa}, ${contactoNombre}, ${contactoEmail}, ${contactoTelefono || null}, ${sitioWeb || null}, ${industria || null}, 'activo')
    returning id
  `;

  const hoy = new Date().toISOString().slice(0, 10);
  for (const tipo of serviciosSeleccionados) {
    const fechaInicio = String(formData.get(`fechaInicio_${tipo}`) ?? "") || hoy;
    const periodoMeses = Number(formData.get(`periodoMeses_${tipo}`) ?? 0) || null;
    const responsableId = String(formData.get(`responsable_${tipo}`) ?? "") || null;
    const esAds = tipo !== "seo_aeo_geo";
    const presupuesto = esAds ? Number(formData.get(`presupuesto_${tipo}`) ?? 0) || null : null;
    const moneda = esAds ? String(formData.get(`moneda_${tipo}`) ?? "CLP") : null;
    const fechaTermino = periodoMeses ? addMeses(fechaInicio, periodoMeses) : null;

    await sql`
      insert into services (client_id, tipo, fecha_inicio, periodo_meses, fecha_termino, presupuesto_mensual, moneda, responsable_id)
      values (${cliente.id}, ${tipo}, ${fechaInicio}, ${periodoMeses}, ${fechaTermino}, ${presupuesto}, ${moneda}, ${responsableId})
    `;
  }

  // Necesita las filas de `services` ya insertadas arriba: instanciarOnboarding
  // decide qué plantillas aplican leyendo los servicios activos del cliente.
  await instanciarOnboarding(cliente.id);

  revalidatePath("/clientes");
  redirect(`/clientes/${cliente.id}`);
}

export async function extenderServicio(formData: FormData) {
  const session = await requireWriter();
  const serviceId = String(formData.get("serviceId") ?? "");
  const nuevaFecha = String(formData.get("nuevaFecha") ?? "");
  const notas = String(formData.get("notas") ?? "").trim();
  if (!serviceId || !nuevaFecha) return;

  await sql`
    insert into service_renewals (service_id, nueva_fecha_termino, notas, creado_por)
    values (${serviceId}, ${nuevaFecha}, ${notas || null}, ${session.userId})
  `;
  await sql`update services set fecha_termino = ${nuevaFecha} where id = ${serviceId}`;
  revalidatePath("/clientes");
}

export async function agregarDescuento(formData: FormData) {
  await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  const descripcion = String(formData.get("descripcion") ?? "").trim();
  const valor = Number(formData.get("valor") ?? 0);
  const fechaTermino = String(formData.get("fechaTermino") ?? "");
  const esProrroga = formData.get("esProrroga") === "on";
  if (!clientId || !descripcion || !fechaTermino) return;

  if (esProrroga) {
    const [ultimo] = await sql<{ id: string }[]>`
      select id from discounts where client_id = ${clientId} order by creado_en desc limit 1
    `;
    if (ultimo) {
      await sql`update discounts set fecha_termino = ${fechaTermino} where id = ${ultimo.id}`;
      revalidatePath("/clientes");
      return;
    }
  }

  await sql`
    insert into discounts (client_id, descripcion, tipo, valor, fecha_termino)
    values (${clientId}, ${descripcion}, 'pct', ${valor}, ${fechaTermino})
  `;
  revalidatePath("/clientes");
}

export interface RegistrarSalidaResultado {
  ok: boolean;
  error?: string;
}

/**
 * Cierre de cliente (§3.12): marca `finalizado` e instancia el checklist de
 * offboarding (informe final, accesos por revocar según los servicios que
 * tenía, bitácora archivada) — visible desde la ficha en
 * `OffboardingPanel`. Los ítems bloqueantes (informe final entregado,
 * cliente notificado, campañas pausadas si el cliente tenía Meta/Google
 * Ads) se confirman en el mismo drawer "Salida de cliente" —
 * `AjusteDrawer.tsx` no deja enviar el formulario sin marcarlos, y acá se
 * vuelven a exigir server-side (mismo criterio de no confiar solo en la UI
 * ya usado en el resto de acciones destructivas). El resto de los ítems
 * (bitácora archivada, accesos por revocar) nace `pendiente` para
 * completarse después desde la ficha.
 */
export async function registrarSalidaCliente(formData: FormData): Promise<RegistrarSalidaResultado> {
  const session = await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  if (!clientId) return { ok: false, error: "Cliente inválido." };
  if (session.rol !== "admin") {
    return { ok: false, error: "Solo un administrador puede finalizar un cliente." };
  }

  const serviciosCliente = await sql<{ tipo: string }[]>`select tipo from services where client_id = ${clientId}`;
  const bloqueantes = itemsBloqueantesSalida(serviciosCliente.map((s) => s.tipo));
  if (bloqueantes.length && formData.get("bloqueantesConfirmados") !== "on") {
    return { ok: false, error: "Confirma los ítems bloqueantes del checklist de cierre antes de registrar la salida." };
  }

  await sql`update clients set estado = 'finalizado' where id = ${clientId}`;
  // Un cliente dado de baja no debe dejar servicios activos ni optimizaciones por hacer (el historial realizado no se toca).
  await sql`update services set pausado = true where client_id = ${clientId}`;
  await sql`update optimizations set estado = 'cancelada' where client_id = ${clientId} and estado in ('programada', 'atrasada', 'bloqueada')`;
  await instanciarOffboarding(clientId, { marcarBloqueantesCompletados: true });
  await registrarBitacora({
    clientId,
    titulo: "Cliente dado de baja",
    tipo: "Offboarding",
    contenido:
      bloqueantes.length > 0
        ? `Cliente pasó a estado finalizado. Confirmado al salir: ${bloqueantes.join(", ")}.`
        : "Cliente pasó a estado finalizado. Se instanció el checklist de cierre.",
    creadoPor: session.userId,
  });
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

/**
 * §3.12 — "si el cliente vuelve, se puede reactivar conservando el
 * historial". Solo cambia el estado; no reabre servicios pausados ni
 * reinstancia onboarding (el equipo decide caso a caso qué retomar), y no
 * restaura el contacto si ya se eliminó a solicitud (§3.12/Ley 21.719) —
 * eso se re-ingresa a mano desde "Editar cliente" si el cliente confirma
 * sus datos de nuevo.
 */
export async function reactivarCliente(formData: FormData): Promise<RegistrarSalidaResultado> {
  const session = await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  if (!clientId) return { ok: false, error: "Cliente inválido." };
  if (session.rol !== "admin") {
    return { ok: false, error: "Solo un administrador puede reactivar un cliente." };
  }
  await sql`update clients set estado = 'activo' where id = ${clientId}`;
  await registrarBitacora({
    clientId,
    titulo: "Cliente reactivado",
    tipo: "Offboarding",
    contenido: "Cliente vuelve a estado activo. Historial conservado.",
    creadoPor: session.userId,
  });
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}
