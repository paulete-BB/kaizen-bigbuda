"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sql } from "@/lib/db";
import { requireWriter } from "@/lib/auth/server";
import { syncLogEntryToClickUp } from "@/lib/clickup/client";
import { addMeses, fmtFecha } from "@/lib/dates";
import { normalizarCustomerId } from "@/lib/google/ads";
import type { ServicioTipo } from "./cliente-detalle";

const SERVICE_LABEL: Record<ServicioTipo, string> = {
  seo_aeo_geo: "SEO · AEO · GEO",
  meta_ads: "Meta Ads",
  google_ads: "Google Ads",
};

/**
 * Inserta el registro ya (siempre `pendiente_sync`) y agenda el intento de
 * sync a ClickUp con `after()` — antes esta función esperaba el resultado
 * de `syncLogEntryToClickUp` (hasta 4 reintentos con backoff, ~30-40s si
 * ClickUp está lento/caído) antes de volver, así que cualquier acción que
 * la llamara (marcar un ítem de checklist, guardar un descuento, etc.)
 * dejaba la UI colgada ese mismo tiempo. Con `after()` la acción vuelve
 * casi al instante; si el sync falla, la fila queda igual en
 * `pendiente_sync` para que la recoja el cron de reintento (§4.3) — mismo
 * resultado final, sin bloquear al usuario.
 */
async function registrarBitacora(opts: {
  clientId: string;
  titulo: string;
  tipo: string;
  contenido: string;
  creadoPor: string;
  optimizationId?: string;
}) {
  const [{ id: logId }] = await sql<{ id: string }[]>`
    insert into log_entries (client_id, optimization_id, titulo, tipo, contenido, sync_status, creado_por)
    values (${opts.clientId}, ${opts.optimizationId ?? null}, ${opts.titulo}, ${opts.tipo}, ${opts.contenido}, 'pendiente_sync', ${opts.creadoPor})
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

export async function actualizarVigenciaServicio(formData: FormData) {
  const session = await requireWriter();
  const serviceId = String(formData.get("serviceId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const nuevaFecha = String(formData.get("nuevaFecha") ?? "");
  const motivo = String(formData.get("motivo") ?? "Renovación acordada");
  const nombreServicio = String(formData.get("nombreServicio") ?? "el servicio");
  if (!serviceId || !clientId || !nuevaFecha) return;

  const [antes] = await sql<{ fecha_termino: string | null }[]>`select fecha_termino from services where id = ${serviceId}`;

  await sql`
    insert into service_renewals (service_id, nueva_fecha_termino, notas, creado_por)
    values (${serviceId}, ${nuevaFecha}, ${motivo}, ${session.userId})
  `;
  await sql`update services set fecha_termino = ${nuevaFecha} where id = ${serviceId}`;

  await registrarBitacora({
    clientId,
    titulo: `Caducidad de ${nombreServicio} actualizada`,
    tipo: "Cambio de servicio",
    contenido: `${motivo} · de ${antes?.fecha_termino ? fmtFecha(antes.fecha_termino) : "sin fecha"} a ${fmtFecha(nuevaFecha)}.`,
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
}

export async function guardarNuevoDescuento(formData: FormData) {
  const session = await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  const nombre = String(formData.get("nombre") ?? "").trim();
  const pct = Number(formData.get("pct") ?? 10);
  const vence = String(formData.get("vence") ?? "");
  if (!clientId || !nombre || !vence) return;

  await sql`insert into discounts (client_id, descripcion, tipo, valor, fecha_termino) values (${clientId}, ${nombre}, 'pct', ${pct}, ${vence})`;
  await registrarBitacora({
    clientId,
    titulo: `Descuento nuevo · ${nombre}`,
    tipo: "Descuento",
    contenido: `−${pct}% vigente hasta ${fmtFecha(vence)}.`,
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
}

export async function editarDescuento(formData: FormData) {
  const session = await requireWriter();
  const discountId = String(formData.get("discountId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const nombre = String(formData.get("nombre") ?? "");
  const pct = Number(formData.get("pct") ?? 0);
  const vence = String(formData.get("vence") ?? "");
  if (!discountId || !clientId || !vence) return;

  const [antes] = await sql<{ fecha_termino: string }[]>`select fecha_termino from discounts where id = ${discountId}`;
  await sql`update discounts set valor = ${pct}, fecha_termino = ${vence} where id = ${discountId}`;
  await registrarBitacora({
    clientId,
    titulo: `${nombre} actualizado`,
    tipo: "Descuento",
    contenido: `Descuento −${pct}% · caducidad de ${antes ? fmtFecha(antes.fecha_termino) : "?"} a ${fmtFecha(vence)}.`,
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
}

export interface AccionDescuentoResultado {
  ok: boolean;
  error?: string;
}

export async function terminarDescuento(formData: FormData): Promise<AccionDescuentoResultado> {
  const session = await requireWriter();
  const discountId = String(formData.get("discountId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const nombre = String(formData.get("nombre") ?? "");
  const pct = String(formData.get("pct") ?? "");
  if (!discountId || !clientId) return { ok: false, error: "Descuento inválido." };
  if (session.rol !== "admin") {
    return { ok: false, error: "Solo un administrador puede terminar un descuento antes de tiempo." };
  }

  const hoy = new Date().toISOString().slice(0, 10);
  await sql`update discounts set fecha_termino = ${hoy} where id = ${discountId}`;
  await registrarBitacora({
    clientId,
    titulo: `${nombre} terminado`,
    tipo: "Descuento",
    contenido: `Descuento −${pct}% cerrado antes de su caducidad.`,
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

export async function agregarTareaCliente(formData: FormData) {
  const session = await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  const titulo = String(formData.get("titulo") ?? "").trim();
  const destino = String(formData.get("destino") ?? "checklist") as "checklist" | "recurrente";
  const frecuencia = String(formData.get("frecuencia") ?? "");
  const servicioTipo = String(formData.get("servicioTipo") ?? "seo_aeo_geo");
  const responsableId = String(formData.get("responsableId") ?? "");
  const proximaOptimizacion = String(formData.get("proximaOptimizacion") ?? "");
  if (!clientId || !titulo) return;

  await sql`
    insert into client_tasks (client_id, titulo, destino, frecuencia, servicio_tipo, responsable_id)
    values (${clientId}, ${titulo}, ${destino}, ${destino === "recurrente" ? frecuencia : null}, ${servicioTipo}, ${responsableId || null})
  `;
  await registrarBitacora({
    clientId,
    titulo: `Tarea agregada · ${titulo}`,
    tipo: destino === "checklist" ? "Checklist" : "Recurrente",
    contenido:
      destino === "checklist"
        ? `Queda en el checklist de la próxima optimización (${proximaOptimizacion}).`
        : `Queda como tarea recurrente · ${frecuencia}.`,
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
}

export async function eliminarTareaCliente(formData: FormData) {
  await requireWriter();
  const tareaId = String(formData.get("tareaId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  if (!tareaId) return;
  await sql`delete from client_tasks where id = ${tareaId}`;
  revalidatePath(`/clientes/${clientId}`);
}

/**
 * Pasa una tarea del panel "Tareas a revisar" a la bitácora del cliente: lo que se
 * anotó como tarea (por ejemplo cambios ya hechos, cuando no había una optimización
 * agendada donde registrarlos) queda como entrada de bitácora con la fecha en que se
 * escribió la tarea, se sincroniza a ClickUp con el mismo mecanismo de siempre y la
 * tarea se quita del panel.
 */
export async function pasarTareaABitacora(formData: FormData) {
  const session = await requireWriter();
  const tareaId = String(formData.get("tareaId") ?? "");
  if (!tareaId) return;
  const [tarea] = await sql<{ client_id: string; titulo: string; servicio_tipo: ServicioTipo; creado_en: string }[]>`
    select client_id, titulo, servicio_tipo::text as servicio_tipo, creado_en::date as creado_en from client_tasks where id = ${tareaId}
  `;
  if (!tarea) return;
  const servicio = SERVICE_LABEL[tarea.servicio_tipo];
  const titulo = `Cambios registrados · ${servicio}`;

  const [{ id: logId }] = await sql<{ id: string }[]>`
    insert into log_entries (client_id, titulo, tipo, contenido, sync_status, creado_por, creado_en)
    values (${tarea.client_id}, ${titulo}, 'Optimización', ${tarea.titulo}, 'pendiente_sync', ${session.userId}, ${tarea.creado_en})
    returning id
  `;
  await sql`delete from client_tasks where id = ${tareaId}`;

  after(async () => {
    const sync = await syncLogEntryToClickUp({ clientId: tarea.client_id, fecha: tarea.creado_en, titulo, tipo: "Optimización", contenido: tarea.titulo });
    if (sync.ok) await sql`update log_entries set sync_status = 'ok', clickup_page_id = ${sync.clickupPageId ?? null} where id = ${logId}`;
  });
  revalidatePath(`/clientes/${tarea.client_id}`);
  revalidatePath(`/clientes/${tarea.client_id}/bitacora`);
}

export interface EditarClienteResultado {
  ok: boolean;
  error?: string;
}

export async function editarCliente(formData: FormData): Promise<EditarClienteResultado> {
  const session = await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  const nombre = String(formData.get("nombre") ?? "").trim();
  const empresa = String(formData.get("empresa") ?? "").trim();
  const contactoNombre = String(formData.get("contactoNombre") ?? "").trim();
  const contactoEmail = String(formData.get("contactoEmail") ?? "").trim();
  const contactoTelefono = String(formData.get("contactoTelefono") ?? "").trim();
  const sitioWeb = String(formData.get("sitioWeb") ?? "").trim();
  const industria = String(formData.get("industria") ?? "").trim();
  if (!clientId) return { ok: false, error: "Cliente inválido." };
  if (!nombre || !empresa || !contactoNombre || !contactoEmail) {
    return { ok: false, error: "Nombre, empresa, contacto y email son obligatorios." };
  }

  await sql`
    update clients set
      nombre = ${nombre}, empresa = ${empresa}, contacto_nombre = ${contactoNombre},
      contacto_email = ${contactoEmail}, contacto_telefono = ${contactoTelefono || null},
      sitio_web = ${sitioWeb || null}, industria = ${industria || null}
    where id = ${clientId}
  `;
  await registrarBitacora({
    clientId,
    titulo: "Datos del cliente actualizados",
    tipo: "Cliente",
    contenido: `${nombre} · ${empresa} · ${contactoNombre} (${contactoEmail}).`,
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
  revalidatePath("/clientes");
  return { ok: true };
}

export interface AgregarServicioResultado {
  ok: boolean;
  error?: string;
}

export async function agregarServicio(formData: FormData): Promise<AgregarServicioResultado> {
  const session = await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  const tipo = String(formData.get("tipo") ?? "") as ServicioTipo;
  const fechaInicio = String(formData.get("fechaInicio") ?? "") || new Date().toISOString().slice(0, 10);
  const periodoMeses = Number(formData.get("periodoMeses") ?? 0) || null;
  const responsableId = String(formData.get("responsableId") ?? "") || null;
  const esAds = tipo !== "seo_aeo_geo";
  const presupuesto = esAds ? Number(formData.get("presupuesto") ?? 0) || null : null;
  const moneda = esAds ? String(formData.get("moneda") ?? "CLP") : null;
  if (!clientId || !tipo) return { ok: false, error: "Faltan datos del servicio." };

  const [existente] = await sql<{ id: string }[]>`select id from services where client_id = ${clientId} and tipo = ${tipo}`;
  if (existente) return { ok: false, error: `Este cliente ya tuvo el servicio ${SERVICE_LABEL[tipo] ?? tipo} — reactívalo en vez de crearlo de nuevo.` };

  const fechaTermino = periodoMeses ? addMeses(fechaInicio, periodoMeses) : null;
  await sql`
    insert into services (client_id, tipo, fecha_inicio, periodo_meses, fecha_termino, presupuesto_mensual, moneda, responsable_id)
    values (${clientId}, ${tipo}, ${fechaInicio}, ${periodoMeses}, ${fechaTermino}, ${presupuesto}, ${moneda}, ${responsableId})
  `;
  await registrarBitacora({
    clientId,
    titulo: `Servicio agregado · ${SERVICE_LABEL[tipo] ?? tipo}`,
    tipo: "Servicio",
    contenido: `Activo desde ${fmtFecha(fechaInicio)}. El onboarding se instancia al abrir la ficha; la primera optimización se programa cuando esté completo.`,
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

export interface EditarServicioResultado {
  ok: boolean;
  error?: string;
}

/**
 * Cambia el responsable y/o el presupuesto mensual de un servicio. El
 * responsable también se aplica a sus optimizaciones todavía no realizadas
 * (si no, seguirían a nombre de otra persona o de nadie en "Mi día"); el
 * presupuesto también actualiza el del mes en curso si ya hay un registro
 * de pacing, recalculándolo con el gasto ya cargado.
 */
export async function editarServicio(formData: FormData): Promise<EditarServicioResultado> {
  const session = await requireWriter();
  const serviceId = String(formData.get("serviceId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const nombreServicio = String(formData.get("nombreServicio") ?? "el servicio");
  const responsableId = String(formData.get("responsableId") ?? "") || null;
  const presupuestoRaw = String(formData.get("presupuesto") ?? "").trim();
  const moneda = String(formData.get("moneda") ?? "CLP") === "USD" ? "USD" : "CLP";
  if (!serviceId || !clientId) return { ok: false, error: "Faltan datos del servicio." };
  const presupuesto = presupuestoRaw === "" ? null : Number(presupuestoRaw.replace(/\./g, "").replace(",", "."));
  if (presupuesto !== null && (!Number.isFinite(presupuesto) || presupuesto < 0)) return { ok: false, error: "El presupuesto no es un número válido." };

  const [antes] = await sql<{ tipo: string; responsable_id: string | null; presupuesto_mensual: number | null }[]>`
    select tipo, responsable_id, presupuesto_mensual from services where id = ${serviceId} and client_id = ${clientId}
  `;
  if (!antes) return { ok: false, error: "No encontré el servicio." };
  const esAds = antes.tipo !== "seo_aeo_geo";

  await sql`
    update services set
      responsable_id = ${responsableId},
      presupuesto_mensual = ${esAds ? presupuesto : null},
      moneda = ${esAds ? moneda : null}
    where id = ${serviceId}
  `;
  // Siempre se alinean las optimizaciones pendientes (aunque el responsable del servicio no haya cambiado: pudieron nacer sin él).
  await sql`
    update optimizations set responsable_id = ${responsableId}
    where service_id = ${serviceId} and estado in ('programada', 'atrasada', 'bloqueada')
      and responsable_id is distinct from ${responsableId}
  `;
  const cambioPresupuesto = esAds && presupuesto !== (antes.presupuesto_mensual === null ? null : Number(antes.presupuesto_mensual));
  if (cambioPresupuesto && presupuesto && presupuesto > 0) {
    const hoy = new Date();
    const mes = hoy.getMonth() + 1;
    const anio = hoy.getFullYear();
    const [b] = await sql<{ gasto_acumulado: number }[]>`
      select gasto_acumulado from budgets where service_id = ${serviceId} and mes = ${mes} and anio = ${anio}
    `;
    if (b) {
      const pacing = Math.round((Number(b.gasto_acumulado) / presupuesto) * 100);
      const alerta = pacing >= 115 || pacing <= 85;
      await sql`
        update budgets set presupuesto = ${presupuesto}, moneda = ${moneda}, pacing_pct = ${pacing}, alerta_disparada = ${alerta}, actualizado_en = now()
        where service_id = ${serviceId} and mes = ${mes} and anio = ${anio}
      `;
    }
  }

  const [resp] = responsableId ? await sql<{ nombre: string }[]>`select nombre from users where id = ${responsableId}` : [];
  const cambios: string[] = [];
  if (responsableId !== antes.responsable_id) cambios.push(`responsable: ${resp?.nombre ?? "sin asignar"}`);
  if (cambioPresupuesto) cambios.push(`presupuesto mensual: ${presupuesto ? `$${presupuesto.toLocaleString("es-CL")} ${moneda}` : "sin presupuesto"}`);
  if (cambios.length) {
    await registrarBitacora({
      clientId,
      titulo: `${nombreServicio} actualizado`,
      tipo: "Cambio de servicio",
      contenido: `${cambios.join(" · ")}.`,
      creadoPor: session.userId,
    });
  }
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

export async function pausarServicio(formData: FormData) {
  const session = await requireWriter();
  const serviceId = String(formData.get("serviceId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const nombreServicio = String(formData.get("nombreServicio") ?? "el servicio");
  if (!serviceId || !clientId) return;

  await sql`update services set pausado = true where id = ${serviceId}`;
  await registrarBitacora({
    clientId,
    titulo: `${nombreServicio} pausado`,
    tipo: "Servicio",
    contenido: "Servicio pausado — deja de programar optimizaciones nuevas hasta que se reactive.",
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
}

export async function reactivarServicio(formData: FormData) {
  const session = await requireWriter();
  const serviceId = String(formData.get("serviceId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const nombreServicio = String(formData.get("nombreServicio") ?? "el servicio");
  if (!serviceId || !clientId) return;

  await sql`update services set pausado = false where id = ${serviceId}`;
  await registrarBitacora({
    clientId,
    titulo: `${nombreServicio} reactivado`,
    tipo: "Servicio",
    contenido: "Servicio reactivado.",
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
}

export async function eliminarDescuento(formData: FormData): Promise<AccionDescuentoResultado> {
  const session = await requireWriter();
  const discountId = String(formData.get("discountId") ?? "");
  const clientId = String(formData.get("clientId") ?? "");
  const nombre = String(formData.get("nombre") ?? "");
  if (!discountId || !clientId) return { ok: false, error: "Descuento inválido." };
  if (session.rol !== "admin") {
    return { ok: false, error: "Solo un administrador puede eliminar un descuento." };
  }

  await sql`delete from discounts where id = ${discountId}`;
  await registrarBitacora({
    clientId,
    titulo: `${nombre} eliminado`,
    tipo: "Descuento",
    contenido: "Descuento eliminado del registro.",
    creadoPor: session.userId,
  });
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}

export interface AccionConfigApisResultado {
  ok: boolean;
  error?: string;
}

/**
 * Configuración por cliente para la integración GSC/GA4/Meta (§3.14) —
 * los mismos identificadores que ya vivían en el localStorage del
 * dashboard de referencia (`bb_cl`). `metaAdAccountId` acepta el ID con o
 * sin el prefijo `act_` (se guarda sin prefijo, igual que hacía el
 * dashboard original) y `metaTokenKey` se normaliza al mismo formato que
 * espera el proxy/env var (`META_TOKEN_{KEY}`).
 */
export async function guardarConfigApis(formData: FormData): Promise<AccionConfigApisResultado> {
  await requireWriter();
  const clientId = String(formData.get("clientId") ?? "");
  if (!clientId) return { ok: false, error: "Cliente inválido." };

  const gscProperty = String(formData.get("gscProperty") ?? "").trim();
  const ga4PropertyId = String(formData.get("ga4PropertyId") ?? "").trim();
  const googleAdsGa4PropertyId = String(formData.get("googleAdsGa4PropertyId") ?? "").trim();
  const metaAdsGa4PropertyId = String(formData.get("metaAdsGa4PropertyId") ?? "").trim();
  const metaAdAccountId = String(formData.get("metaAdAccountId") ?? "").trim().replace(/^act_/, "");
  const fbPageId = String(formData.get("fbPageId") ?? "").trim();
  const igAccountId = String(formData.get("igAccountId") ?? "").trim();
  const googleAdsCustomerIdRaw = String(formData.get("googleAdsCustomerId") ?? "").trim();
  const googleAdsCustomerId = googleAdsCustomerIdRaw ? normalizarCustomerId(googleAdsCustomerIdRaw) : null;
  if (googleAdsCustomerIdRaw && !googleAdsCustomerId) return { ok: false, error: "El ID de Google Ads debe tener 10 dígitos (ej. 738-056-4660)." };
  const metaExcluirCampanas = String(formData.get("metaExcluirCampanas") ?? "").trim();
  const metaTokenKey = String(formData.get("metaTokenKey") ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "");

  await sql`
    update clients set
      gsc_property = ${gscProperty || null},
      ga4_property_id = ${ga4PropertyId || null},
      google_ads_ga4_property_id = ${googleAdsGa4PropertyId || null},
      meta_ads_ga4_property_id = ${metaAdsGa4PropertyId || null},
      meta_ad_account_id = ${metaAdAccountId || null},
      fb_page_id = ${fbPageId || null},
      ig_account_id = ${igAccountId || null},
      meta_token_key = ${metaTokenKey || null},
      meta_excluir_campanas = ${metaExcluirCampanas || null},
      google_ads_customer_id = ${googleAdsCustomerId}
    where id = ${clientId}
  `;
  revalidatePath(`/clientes/${clientId}`);
  return { ok: true };
}
