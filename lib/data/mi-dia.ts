import { sql } from "@/lib/db";
import { hoySantiago, toIso } from "@/lib/dates";
import { getSettings } from "@/lib/data/settings";
import { calcularRitmo } from "@/lib/pacing";
import { clasificarPlan } from "@/lib/agente/plan";
import type { ItemPlan } from "@/lib/agente/tipos";

/**
 * Datos de la pantalla de inicio "Mi día" (cola de trabajo de la persona
 * logueada) y de la pestaña "Cartera" (todos los servicios de Ads del equipo).
 * Todo sale de Postgres: los números de "ayer" son los snapshots que guardan
 * los crons, nunca una llamada en vivo a Meta/Google por carga (mismo criterio
 * que el resto del dashboard tras el bug de fan-out). Consultas secuenciales,
 * no `Promise.all`, por el pooler de Supabase.
 *
 * SEO queda fuera a propósito: las optimizaciones de posicionamiento no se
 * llevan en Kaizen (`OPTIMIZACIONES_SEO_EN_KAIZEN`).
 */

export type Semaforo = "rojo" | "ambar" | "verde";

export interface MotivoFila {
  texto: string;
  /** "rojo" = hay que mirar la cuenta ya; "ambar" = pendiente o dato a vigilar. */
  nivel: "rojo" | "ambar";
}

export interface PendientePlan {
  id: string;
  titulo: string;
  detalle: string;
  prioridad: string;
  /** Fecha desde la cual se puede volver a evaluar (solo ítems en espera o de revisión). */
  evaluarDesde: string | null;
}

export interface PresupuestoMes {
  presupuesto: number;
  moneda: string;
  gastoAcumulado: number;
  /** "api" = suma de los snapshots diarios del mes; "manual" = el que se cargó en el bloque de Ads. */
  fuenteGasto: "api" | "manual";
  /** false = al gasto de la API le faltan días del mes: no se usa para alertar. */
  completo: boolean;
  ritmoPct: number | null;
  proyeccionCierre: number | null;
}

export interface FilaAds {
  /** Id de la optimización de la semana (null en la cartera si el servicio no tiene una abierta). */
  optimizationId: string | null;
  clienteId: string;
  clienteNombre: string;
  servicioTipo: "meta_ads" | "google_ads";
  responsable: string | null;
  /** Fecha programada de la optimización abierta más antigua (null si no hay). */
  fechaProgramada: string | null;
  /** Días de atraso respecto de hoy (0 = es de hoy o no tiene una abierta). */
  diasAtraso: number;
  semaforo: Semaforo;
  motivos: MotivoFila[];
  ayer: { fecha: string; gasto: number | null; conversiones: number | null; cpa: number | null } | null;
  /** Lo que quedó abierto en la última optimización realizada de este servicio. */
  pendientes: string | null;
  /** Los mismos pendientes, separados: lo que se puede hacer ya vs. lo que espera una fecha futura (con id para resolverlos). */
  pendientesClasificados: { accionables: PendientePlan[]; enEspera: PendientePlan[] };
  /** Conversiones de los últimos 7 días con dato (null si no hay snapshots). */
  conversiones7d: number | null;
  /** Presupuesto del mes y gasto acumulado (de la API si hay snapshots diarios, si no el cargado a mano). */
  presupuesto: PresupuestoMes | null;
  ultimaOptimizacion: string | null;
  /** "en_curso" si ya se empezó la optimización con el briefing. */
  agenteEstado: "en_curso" | "cerrada" | null;
  /** Aprobaciones sin respuesta del cliente. */
  aprobacionesSinRespuesta: number;
  /** La optimización está bloqueada o el cliente tiene una aprobación sin respuesta. */
  conAprobacionPendiente: boolean;
}

export interface MiDiaData {
  hoyIso: string;
  usuarioNombre: string;
  resumen: { hoy: number; atrasadas: number; enRiesgo: number; bloqueadas: number };
  /** Hoy y atrasadas, de la más atrasada a la de hoy. Las que están al día no aparecen. */
  cola: FilaAds[];
  /** Todo lo que queda abierto en sus clientes de Ads, aunque no haya optimización para hoy. */
  pendientes: PendienteMiDia[];
  /** Lo que le toca esta semana a la persona (después de hoy). */
  semana: { optimizationId: string; clienteId: string; clienteNombre: string; servicioTipo: string; fecha: string }[];
}

export interface PendienteMiDia {
  clienteId: string;
  clienteNombre: string;
  /** Qué quedó abierto: próximos pasos, tarea por revisar, pedido a otro equipo o aprobación. */
  tipo: "proximos_pasos" | "tarea" | "pedido" | "aprobacion";
  texto: string;
  /** Fecha asociada (última optimización, creación, envío), si hay. */
  fecha: string | null;
}

export const SERVICIO_ADS_LABEL: Record<string, string> = { meta_ads: "Meta Ads", google_ads: "Google Ads" };

interface ServicioBase {
  service_id: string;
  tipo: "meta_ads" | "google_ads";
  cliente_id: string;
  cliente_nombre: string;
}

interface Snap {
  service_id: string;
  periodo_inicio: string;
  gasto: string | null;
  conversiones: string | null;
  cpa: string | null;
}

function diasEntre(desdeIso: string, hastaIso: string): number {
  const [a, b] = [desdeIso, hastaIso].map((s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))));
  return Math.round((b - a) / 86_400_000);
}

/** Datos de apoyo (ayer, 7 días, presupuesto del mes, aprobaciones, pendientes) para un conjunto de servicios de Ads. */
async function apoyoPorServicio(servicios: ServicioBase[], hoy: Date) {
  const serviceIds = servicios.map((s) => s.service_id);
  const clientIds = [...new Set(servicios.map((s) => s.cliente_id))];
  const settings = await getSettings();
  const hoyIso = toIso(hoy);
  const vacio = {
    snaps: new Map<string, Snap>(),
    mes: new Map<string, { gasto: number; dias: number }>(),
    sem: new Map<string, { conversiones: number; dias: number }>(),
    presupuestos: new Map<string, { presupuesto: number; moneda: string; gastoManual: number }>(),
    aprobaciones: new Map<string, { n: number; dias: number }>(),
    pendientes: new Map<string, { pendientes: string | null; fecha: string | null; plan: ItemPlan[] }>(),
    umbral: settings.umbralPacingPct,
    hoyIso,
    hoy,
  };
  if (serviceIds.length === 0) return vacio;

  // Snapshots "de un solo día" (los guarda el cron de "ayer"): uno por servicio y día, el más reciente.
  const primeroMes = toIso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
  const hace7 = toIso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 7));
  const desde = primeroMes < hace7 ? primeroMes : hace7;
  const dias = await sql<(Snap & { periodo_inicio: string })[]>`
    select distinct on (m.service_id, m.periodo_inicio) m.service_id, m.periodo_inicio,
           coalesce(m.datos_json->>'gasto', m.datos_json->>'costo') as gasto,
           coalesce(m.datos_json->>'resultados', m.datos_json->>'conversiones') as conversiones,
           m.datos_json->>'cpa' as cpa
    from metric_snapshots m
    where m.service_id = any(${serviceIds}::uuid[]) and m.periodo_inicio = m.periodo_fin
      and m.periodo_inicio >= ${desde} and m.periodo_inicio < ${hoyIso}
    order by m.service_id, m.periodo_inicio, m.obtenido_en desc
  `;
  const snaps = new Map<string, Snap>();
  const mes = new Map<string, { gasto: number; dias: number }>();
  const sem = new Map<string, { conversiones: number; dias: number }>();
  for (const d of dias) {
    const previo = snaps.get(d.service_id);
    if (!previo || d.periodo_inicio > previo.periodo_inicio) snaps.set(d.service_id, d);
    if (d.periodo_inicio >= primeroMes && d.gasto != null) {
      const m = mes.get(d.service_id) ?? { gasto: 0, dias: 0 };
      m.gasto += Number(d.gasto);
      m.dias += 1;
      mes.set(d.service_id, m);
    }
    if (d.periodo_inicio >= hace7 && d.conversiones != null) {
      const w = sem.get(d.service_id) ?? { conversiones: 0, dias: 0 };
      w.conversiones += Number(d.conversiones);
      w.dias += 1;
      sem.set(d.service_id, w);
    }
  }
  // Si el último día con dato es anterior a ayer, "ayer" no se midió: igual se muestra el más reciente (como antes).
  // Snapshot más reciente aunque sea de antes de la ventana (por si el cron se atrasó).
  const faltan = serviceIds.filter((id) => !snaps.has(id));
  if (faltan.length > 0) {
    const rezago = await sql<Snap[]>`
      select s.id as service_id, ms.periodo_inicio,
             coalesce(ms.datos_json->>'gasto', ms.datos_json->>'costo') as gasto,
             coalesce(ms.datos_json->>'resultados', ms.datos_json->>'conversiones') as conversiones,
             ms.datos_json->>'cpa' as cpa
      from services s
      join lateral (
        select datos_json, periodo_inicio from metric_snapshots m
        where m.service_id = s.id and m.periodo_inicio = m.periodo_fin
        order by m.obtenido_en desc limit 1
      ) ms on true
      where s.id = any(${faltan}::uuid[])
    `;
    for (const r of rezago) snaps.set(r.service_id, r);
  }

  const presRows = await sql<{ service_id: string; presupuesto: string; moneda: string; gasto_acumulado: string | null }[]>`
    select service_id, presupuesto, moneda::text as moneda, gasto_acumulado from budgets
    where service_id = any(${serviceIds}::uuid[]) and mes = ${hoy.getMonth() + 1} and anio = ${hoy.getFullYear()} and presupuesto > 0
  `;

  const aprobRows = await sql<{ client_id: string; n: string; mas_antigua: string }[]>`
    select client_id, count(*) as n, min(enviado_en)::date as mas_antigua
    from approvals_view
    where estado_efectivo = 'sin_respuesta' and client_id = any(${clientIds}::uuid[])
    group by client_id
  `;

  const pendRows = await sql<{ service_id: string; proximos_pasos: string | null; fecha_realizada: string | null; plan: ItemPlan[] | null }[]>`
    select distinct on (o.service_id) o.service_id, o.proximos_pasos, o.fecha_realizada, ag.plan
    from optimizations o left join agent_sessions ag on ag.optimization_id = o.id
    where o.service_id = any(${serviceIds}::uuid[]) and o.estado = 'realizada'
    order by o.service_id, o.fecha_realizada desc nulls last, o.creado_en desc
  `;

  return {
    ...vacio,
    snaps,
    mes,
    sem,
    presupuestos: new Map(presRows.map((r) => [r.service_id, { presupuesto: Number(r.presupuesto), moneda: r.moneda, gastoManual: Number(r.gasto_acumulado ?? 0) }])),
    aprobaciones: new Map(aprobRows.map((r) => [r.client_id, { n: Number(r.n), dias: diasEntre(r.mas_antigua, hoyIso) }])),
    pendientes: new Map(pendRows.map((r) => [r.service_id, { pendientes: r.proximos_pasos?.trim() || null, fecha: r.fecha_realizada, plan: r.plan ?? [] }])),
  };
}

function armarFila(
  base: ServicioBase & {
    optimization_id: string | null;
    fecha_programada: string | null;
    estado: string | null;
    bloqueada_motivo: string | null;
    responsable: string | null;
    agente_estado: "en_curso" | "cerrada" | null;
    abiertas?: number;
    vigencia?: string | null;
    fecha_termino?: string | null;
  },
  apoyo: Awaited<ReturnType<typeof apoyoPorServicio>>,
  hoyIso: string,
): FilaAds {
  const motivos: MotivoFila[] = [];
  const diasAtraso = base.fecha_programada ? Math.max(0, diasEntre(base.fecha_programada, hoyIso)) : 0;
  const snap = apoyo.snaps.get(base.service_id);
  const conversiones = snap?.conversiones != null ? Number(snap.conversiones) : null;
  const gasto = snap?.gasto != null ? Number(snap.gasto) : null;

  const pend = apoyo.pendientes.get(base.service_id);
  const clasif = clasificarPlan(pend?.plan ?? [], hoyIso);
  const aPendiente = (i: ItemPlan): PendientePlan => ({ id: i.id, titulo: i.titulo, detalle: i.detalle, prioridad: i.prioridad, evaluarDesde: i.revisarEn ?? null });
  const hayEspera = (pend?.plan ?? []).some((i) => i.estado === "pendiente" && i.tipo === "esperar_datos" && i.revisarEn && i.revisarEn >= hoyIso);
  const sem = apoyo.sem.get(base.service_id);

  // Presupuesto del mes: gasto de la API (suma de los snapshots diarios) o, si es mayor, el cargado a mano.
  let presupuesto: PresupuestoMes | null = null;
  const pres = apoyo.presupuestos.get(base.service_id);
  if (pres) {
    const m = apoyo.mes.get(base.service_id);
    const transcurridos = Math.max(1, apoyo.hoy.getDate() - 1);
    const delApi = m?.gasto ?? 0;
    const usaApi = delApi > pres.gastoManual;
    const gastoAcumulado = usaApi ? delApi : pres.gastoManual;
    // Con gasto de la API, solo se alerta si hay dato de todos los días transcurridos (si faltan, el acumulado subestima).
    const completo = !usaApi || (m?.dias ?? 0) >= transcurridos;
    const r = completo ? calcularRitmo({ gasto: gastoAcumulado, presupuesto: pres.presupuesto, dia: transcurridos, anio: apoyo.hoy.getFullYear(), mes: apoyo.hoy.getMonth() + 1 }) : null;
    presupuesto = { presupuesto: pres.presupuesto, moneda: pres.moneda, gastoAcumulado, fuenteGasto: usaApi ? "api" : "manual", completo, ritmoPct: r?.ritmoPct ?? null, proyeccionCierre: r?.proyeccionCierre ?? null };
  }

  // Sin conversiones: se mira la ventana de 7 días (una cuenta de bajo volumen convierte cada 3-4 días) y, si el plan
  // tiene un "esperar datos" vigente, no se marca rojo salvo que el gasto se dispare.
  const pacingRojo = presupuesto?.ritmoPct != null && Math.round(presupuesto.ritmoPct - 100) > apoyo.umbral;
  const sinConv7 = snap != null && conversiones === 0 && (sem ? sem.conversiones === 0 : true);
  if (sinConv7) {
    const texto = sem && sem.dias >= 2 ? `Sin conversiones en ${sem.dias} días` : "Sin conversiones ayer";
    if (hayEspera && !pacingRojo) motivos.push({ texto: `${texto} (en espera de datos)`, nivel: "ambar" });
    else motivos.push({ texto, nivel: "rojo" });
  }

  // Ayer sin conversiones pero con alguna en la semana: no es rojo (la cuenta convierte con baja frecuencia), pero tampoco verde.
  if (snap != null && conversiones === 0 && (gasto ?? 0) > 0 && sem && sem.conversiones > 0) {
    motivos.push({ texto: `Sin conversiones ayer (${sem.conversiones} en 7 días)`, nivel: "ambar" });
  }

  if (presupuesto?.ritmoPct != null) {
    const desviacion = presupuesto.ritmoPct - 100;
    if (desviacion > apoyo.umbral) motivos.push({ texto: `Gasto ${desviacion}% sobre el ritmo`, nivel: "rojo" });
    else if (desviacion < -apoyo.umbral) motivos.push({ texto: `Gasto ${Math.abs(desviacion)}% bajo el ritmo`, nivel: "ambar" });
  }

  if (base.vigencia === "vencido") motivos.push({ texto: `Servicio vencido${base.fecha_termino ? ` el ${base.fecha_termino}` : ""}`, nivel: "ambar" });

  if (base.estado === "bloqueada") motivos.push({ texto: base.bloqueada_motivo ?? "Bloqueada por aprobación pendiente", nivel: "ambar" });
  const aprob = apoyo.aprobaciones.get(base.cliente_id);
  if (aprob && base.estado !== "bloqueada") motivos.push({ texto: `${aprob.n === 1 ? "Aprobación" : `${aprob.n} aprobaciones`} sin respuesta hace ${aprob.dias} días`, nivel: "ambar" });
  if (diasAtraso > 0) {
    const extra = (base.abiertas ?? 1) - 1;
    motivos.push({ texto: `Atrasada ${diasAtraso} ${diasAtraso === 1 ? "día" : "días"}${extra > 0 ? ` · ${extra} semana${extra === 1 ? "" : "s"} más sin cerrar` : ""}`, nivel: "ambar" });
  }

  const cpa = snap?.cpa != null ? Number(snap.cpa) : conversiones && gasto != null ? gasto / conversiones : null;
  return {
    optimizationId: base.optimization_id,
    clienteId: base.cliente_id,
    clienteNombre: base.cliente_nombre,
    servicioTipo: base.tipo,
    responsable: base.responsable,
    fechaProgramada: base.fecha_programada,
    diasAtraso,
    semaforo: motivos.some((m) => m.nivel === "rojo") ? "rojo" : motivos.length > 0 ? "ambar" : "verde",
    motivos,
    ayer: snap ? { fecha: snap.periodo_inicio, gasto, conversiones, cpa: cpa && Number.isFinite(cpa) ? cpa : null } : null,
    pendientes: pend?.pendientes ?? null,
    pendientesClasificados: { accionables: clasif.accionables.map(aPendiente), enEspera: clasif.enEspera.map(aPendiente) },
    conversiones7d: sem ? sem.conversiones : null,
    presupuesto,
    ultimaOptimizacion: pend?.fecha ?? null,
    agenteEstado: base.agente_estado,
    aprobacionesSinRespuesta: aprob?.n ?? 0,
    conAprobacionPendiente: base.estado === "bloqueada" || !!aprob,
  };
}

interface OptRow extends ServicioBase {
  optimization_id: string;
  fecha_programada: string;
  estado: string;
  bloqueada_motivo: string | null;
  responsable: string | null;
  agente_estado: "en_curso" | "cerrada" | null;
  abiertas: string;
  vigencia: string | null;
  fecha_termino: string | null;
}

/**
 * Pendientes abiertos de los clientes de Ads de la persona (o sin responsable):
 * próximos pasos de la última optimización, tareas por revisar, pedidos a otros
 * equipos sin cerrar y aprobaciones sin respuesta. Cada bloque falla por separado
 * para que una tabla ausente no rompa la pantalla.
 */
async function getPendientesMiDia(userId: string): Promise<PendienteMiDia[]> {
  const out: PendienteMiDia[] = [];
  const clientes = await sql<{ id: string; nombre: string }[]>`
    select distinct c.id, c.nombre
    from services s join clients c on c.id = s.client_id
    where s.tipo in ('meta_ads', 'google_ads') and c.estado = 'activo' and not s.pausado
      and (s.responsable_id = ${userId} or s.responsable_id is null)
  `;
  if (clientes.length === 0) return out;
  const ids = clientes.map((c) => c.id);
  const nombre = new Map(clientes.map((c) => [c.id, c.nombre]));

  try {
    const rows = await sql<{ client_id: string; proximos_pasos: string; fecha_realizada: string | null }[]>`
      select distinct on (o.service_id) o.client_id, o.proximos_pasos, o.fecha_realizada
      from optimizations o
      where o.client_id = any(${ids}::uuid[]) and o.tipo in ('meta_ads', 'google_ads') and o.estado = 'realizada'
        and coalesce(trim(o.proximos_pasos), '') <> ''
      order by o.service_id, o.fecha_realizada desc nulls last
    `;
    for (const r of rows) out.push({ clienteId: r.client_id, clienteNombre: nombre.get(r.client_id)!, tipo: "proximos_pasos", texto: r.proximos_pasos.trim(), fecha: r.fecha_realizada });
  } catch { /* sin datos */ }

  try {
    const rows = await sql<{ client_id: string; titulo: string; creado: string }[]>`
      select client_id, titulo, creado_en::date as creado from client_tasks
      where client_id = any(${ids}::uuid[]) order by creado_en
    `;
    for (const r of rows) out.push({ clienteId: r.client_id, clienteNombre: nombre.get(r.client_id)!, tipo: "tarea", texto: r.titulo, fecha: r.creado });
  } catch { /* sin datos */ }

  try {
    const rows = await sql<{ client_id: string; tipo: string; detalle: string; estado: string; creado: string }[]>`
      select client_id, tipo, detalle, estado, creado_en::date as creado from pedidos_equipo
      where client_id = any(${ids}::uuid[]) and estado in ('borrador', 'esperando', 'recibido') order by creado_en
    `;
    for (const r of rows) {
      const etiqueta = r.estado === "borrador" ? "Pedido en borrador" : r.estado === "esperando" ? "Pedido esperando respuesta" : "Pedido recibido, falta verificar";
      out.push({ clienteId: r.client_id, clienteNombre: nombre.get(r.client_id)!, tipo: "pedido", texto: `${etiqueta}: ${r.detalle?.trim() || r.tipo.replace(/_/g, " ")}`, fecha: r.creado });
    }
  } catch { /* sin datos */ }

  try {
    const rows = await sql<{ client_id: string; descripcion: string; enviado: string }[]>`
      select client_id, descripcion, enviado_en::date as enviado from approvals_view
      where estado_efectivo = 'sin_respuesta' and client_id = any(${ids}::uuid[]) order by enviado_en
    `;
    for (const r of rows) out.push({ clienteId: r.client_id, clienteNombre: nombre.get(r.client_id)!, tipo: "aprobacion", texto: `Aprobación sin respuesta: ${r.descripcion}`, fecha: r.enviado });
  } catch { /* sin datos */ }

  return out.sort((a, b) => a.clienteNombre.localeCompare(b.clienteNombre));
}

/** Cola de trabajo de la persona logueada: sus optimizaciones de Ads de hoy y atrasadas. */
export async function getMiDia(userId: string, usuarioNombre: string): Promise<MiDiaData> {
  const hoy = hoySantiago();
  const hoyIso = toIso(hoy);
  const semanaHastaIso = toIso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 6));

  // Una fila por servicio: la optimización abierta más antigua (al cerrarla aparece la siguiente).
  const abiertas = await sql<OptRow[]>`
    select distinct on (o.service_id) o.id as optimization_id, o.fecha_programada, o.estado, o.bloqueada_motivo,
           s.id as service_id, s.tipo, c.id as cliente_id, c.nombre as cliente_nombre,
           u.nombre as responsable, ag.estado as agente_estado,
           count(*) over (partition by o.service_id) as abiertas,
           sv.estado::text as vigencia, sv.fecha_termino::text as fecha_termino
    from optimizations o
    join services s on s.id = o.service_id
    join services_view sv on sv.id = s.id
    join clients c on c.id = o.client_id
    left join users u on u.id = coalesce(o.responsable_id, s.responsable_id)
    left join agent_sessions ag on ag.optimization_id = o.id
    where o.tipo in ('meta_ads', 'google_ads') and o.estado in ('programada', 'atrasada', 'bloqueada')
      and o.fecha_programada <= ${hoyIso} and (coalesce(o.responsable_id, s.responsable_id) = ${userId} or coalesce(o.responsable_id, s.responsable_id) is null)
      and c.estado = 'activo' and not s.pausado
    order by o.service_id, o.fecha_programada
  `;

  const apoyo = await apoyoPorServicio(abiertas, hoy);
  const orden = { rojo: 0, ambar: 1, verde: 2 } as const;
  const cola = abiertas
    .map((r) => armarFila({ ...r, abiertas: Number(r.abiertas) }, apoyo, hoyIso))
    // Más atrasada primero; a igual fecha, la que tiene más riesgo.
    .sort((a, b) => (a.fechaProgramada ?? "").localeCompare(b.fechaProgramada ?? "") || orden[a.semaforo] - orden[b.semaforo] || a.clienteNombre.localeCompare(b.clienteNombre));

  const semana = await sql<{ optimization_id: string; cliente_id: string; cliente_nombre: string; tipo: string; fecha_programada: string }[]>`
    select o.id as optimization_id, c.id as cliente_id, c.nombre as cliente_nombre, o.tipo, o.fecha_programada
    from optimizations o join clients c on c.id = o.client_id
    where o.tipo in ('meta_ads', 'google_ads') and o.estado in ('programada', 'bloqueada')
      and o.fecha_programada > ${hoyIso} and o.fecha_programada <= ${semanaHastaIso}
      and (o.responsable_id = ${userId} or o.responsable_id is null) and c.estado = 'activo'
    order by o.fecha_programada, c.nombre
  `;

  const pendientes = await getPendientesMiDia(userId);

  return {
    hoyIso,
    usuarioNombre,
    resumen: {
      hoy: cola.filter((f) => f.diasAtraso === 0).length,
      atrasadas: cola.filter((f) => f.diasAtraso > 0).length,
      enRiesgo: cola.filter((f) => f.semaforo === "rojo").length,
      bloqueadas: cola.filter((f) => f.conAprobacionPendiente).length,
    },
    cola,
    pendientes,
    semana: semana.map((r) => ({ optimizationId: r.optimization_id, clienteId: r.cliente_id, clienteNombre: r.cliente_nombre, servicioTipo: r.tipo, fecha: r.fecha_programada })),
  };
}

/** Cartera: todos los servicios de Ads activos del equipo, con su estado, de mayor a menor riesgo. */
export async function getCarteraAds(): Promise<FilaAds[]> {
  const hoy = hoySantiago();
  const hoyIso = toIso(hoy);

  const servicios = await sql<(ServicioBase & { optimization_id: string | null; fecha_programada: string | null; estado: string | null; bloqueada_motivo: string | null; responsable: string | null; agente_estado: "en_curso" | "cerrada" | null; vigencia: string | null; fecha_termino: string | null })[]>`
    select s.id as service_id, s.tipo, c.id as cliente_id, c.nombre as cliente_nombre,
           ab.optimization_id, ab.fecha_programada, ab.estado, ab.bloqueada_motivo, u.nombre as responsable, ab.agente_estado,
           sv.estado::text as vigencia, sv.fecha_termino::text as fecha_termino
    from services s
    join services_view sv on sv.id = s.id
    join clients c on c.id = s.client_id
    left join users u on u.id = s.responsable_id
    left join lateral (
      select o.id as optimization_id, o.fecha_programada, o.estado, o.bloqueada_motivo, ag.estado as agente_estado
      from optimizations o left join agent_sessions ag on ag.optimization_id = o.id
      where o.service_id = s.id and o.estado in ('programada', 'atrasada', 'bloqueada') and o.fecha_programada <= ${hoyIso}
      order by o.fecha_programada limit 1
    ) ab on true
    where s.tipo in ('meta_ads', 'google_ads') and c.estado = 'activo' and not s.pausado
    order by c.nombre
  `;

  const apoyo = await apoyoPorServicio(servicios, hoy);
  const orden = { rojo: 0, ambar: 1, verde: 2 } as const;
  return servicios
    .map((r) => armarFila(r, apoyo, hoyIso))
    .sort((a, b) => orden[a.semaforo] - orden[b.semaforo] || b.diasAtraso - a.diasAtraso || a.clienteNombre.localeCompare(b.clienteNombre));
}
