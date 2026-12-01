import { sql } from "@/lib/db";
import { obtenerCampanasAds, obtenerResumenAds, obtenerSerieDiariaAds, type ResumenAds } from "@/lib/google/ads-datos";
import { addDaysIso, fmtSemana, hoySantiago, isoSemana, parseIso, toIso } from "@/lib/dates";
import { conCacheDeSnapshot } from "@/lib/metricas/snapshot";
import { obtenerKeywordsGSC, obtenerResumenGSC, obtenerSerieDiariaGSC, type ResumenGSC } from "@/lib/google/gsc";
import {
  DOMINIOS_IA,
  obtenerCampanasMetaGA4,
  obtenerCampanasPagadoGA4,
  obtenerConversionesPaidSocialDiarioGA4,
  obtenerPaginasDestinoIAGA4,
  obtenerTraficoIADiarioGA4,
  obtenerTraficoIAGA4,
  obtenerTraficoOrganicoDiarioGA4,
  obtenerTraficoOrganicoGA4,
  obtenerTraficoPagadoDiarioGA4,
  obtenerTraficoPagadoGA4,
  type CampanaMetaGA4,
  type PuntoDiarioFuenteIA,
  type PuntoDiarioPaidSocial,
  type ResumenGA4Organico,
  type ResumenTraficoIA,
  type ResumenTraficoPagado,
} from "@/lib/google/ga4";
import { obtenerCampanasMeta, obtenerResumenMeta, obtenerSerieDiariaMeta, parseExcluirCampanas, type ResumenInsightsMeta } from "@/lib/meta/client";
import type { ServicioTipo } from "@/lib/data/cliente-detalle";
import type { ReportTipo } from "@/lib/data/informes";
import { calcularRangosResultados, RANGOS_RESULTADOS, type RangoResultados } from "@/lib/resultados-rango";

export { RANGOS_RESULTADOS, type RangoResultados };

export interface ClienteSelectorResultados {
  id: string;
  nombre: string;
  serviciosTipos: ServicioTipo[];
  tieneGsc: boolean;
  tieneGa4: boolean;
  tieneMeta: boolean;
}

/** Lista liviana para el selector de cliente de la pestaña Resultados — solo lo necesario para poblar el <select> y decidir qué secciones mostrar. */
export async function listarClientesParaResultados(): Promise<ClienteSelectorResultados[]> {
  const rows = await sql<
    {
      id: string;
      nombre: string;
      gsc_property: string | null;
      ga4_property_id: string | null;
      meta_ad_account_id: string | null;
      tipo: ServicioTipo | null;
    }[]
  >`
    select c.id, c.nombre, c.gsc_property, c.ga4_property_id, c.meta_ad_account_id, s.tipo
    from clients c
    left join services s on s.client_id = c.id and not s.pausado
    where c.estado != 'finalizado'
    order by c.nombre
  `;
  const porCliente = new Map<string, ClienteSelectorResultados>();
  for (const r of rows) {
    if (!porCliente.has(r.id)) {
      porCliente.set(r.id, {
        id: r.id,
        nombre: r.nombre,
        serviciosTipos: [],
        tieneGsc: !!r.gsc_property,
        tieneGa4: !!r.ga4_property_id,
        tieneMeta: !!r.meta_ad_account_id,
      });
    }
    if (r.tipo) porCliente.get(r.id)!.serviciosTipos.push(r.tipo);
  }
  return [...porCliente.values()];
}

export interface RangoFechas {
  desde: string;
  hasta: string;
}

/**
 * Search Console tarda 2-3 días en terminar de procesar datos (documentado
 * por Google) — es por lo que la propia UI de Search Console, al elegir
 * "últimos 28 días", termina la ventana 2-3 días antes de hoy, no en hoy.
 * Pedirle a la API el rango terminando literalmente hoy no da un error,
 * pero esos últimos días vuelven con datos parciales o vacíos — subcuenta
 * clics/impresiones reales sin que se note, y el número deja de coincidir
 * con lo que el equipo ve mirando Search Console directamente.
 */
const GSC_LATENCIA_DIAS = 3;

function calcularRangos(rango: RangoResultados): { actual: RangoFechas; anterior: RangoFechas } {
  return calcularRangosResultados(rango, toIso(hoySantiago()));
}

/**
 * Cuántos días hay que correr la ventana para que termine en el último día
 * que Search Console ya procesó (hoy − 3). Una ventana que termina hoy se
 * corre 3 días (comportamiento de siempre); una que ya termina antes —un mes
 * cerrado, por ejemplo— no se toca, así el informe de octubre trae del 1 al 31.
 */
function desplazamientoGsc(hasta: string): number {
  const limite = addDaysIso(toIso(hoySantiago()), -GSC_LATENCIA_DIAS);
  if (hasta <= limite) return 0;
  return Math.round((parseIso(hasta).getTime() - parseIso(limite).getTime()) / 86400000);
}

function desplazarParaGsc(fechas: RangoFechas, dias: number): RangoFechas {
  return { desde: addDaysIso(fechas.desde, -dias), hasta: addDaysIso(fechas.hasta, -dias) };
}

export interface Hito {
  fecha: string;
  tipo: "optimizacion" | "informe";
  etiqueta: string;
}

/**
 * Trae los hitos de las tres líneas de servicio en 2 queries (no 2 por
 * sección) y los agrupa por tipo — con un cliente configurado en las tres
 * líneas, cada sección corriendo su propia consulta sumaba conexiones
 * concurrentes de sobra contra el pooler de Supabase (§3.15, visto en
 * producción con un cliente con SEO+Ads: la página se caía).
 */
async function obtenerTodosLosHitos(clientId: string, desde: string, hasta: string): Promise<Record<ServicioTipo, Hito[]>> {
  const [optimizaciones, informes] = await Promise.all([
    sql<{ tipo: ServicioTipo; fecha_realizada: string }[]>`
      select tipo, fecha_realizada from optimizations
      where client_id = ${clientId} and estado = 'realizada'
        and fecha_realizada between ${desde} and ${hasta}
    `,
    sql<{ tipo: ReportTipo; fecha: string }[]>`
      select tipo, enviado_en::date as fecha from reports
      where client_id = ${clientId} and estado = 'enviado'
        and enviado_en::date between ${desde} and ${hasta}
    `,
  ]);
  const porTipo: Record<ServicioTipo, Hito[]> = { seo_aeo_geo: [], meta_ads: [], google_ads: [] };
  for (const o of optimizaciones) porTipo[o.tipo].push({ fecha: o.fecha_realizada, tipo: "optimizacion", etiqueta: "Optimización realizada" });
  for (const r of informes) {
    const hito: Hito = { fecha: r.fecha, tipo: "informe", etiqueta: "Informe enviado" };
    // `ads_combinado` (§3.4) reporta sobre los dos canales a la vez — el
    // hito de "informe enviado" tiene que verse superpuesto en el gráfico
    // de Meta Ads Y en el de Google Ads, no en un cuarto balde que no
    // existe (`porTipo` solo tiene las tres líneas de servicio reales).
    if (r.tipo === "ads_combinado") {
      porTipo.meta_ads.push(hito);
      porTipo.google_ads.push(hito);
    } else {
      porTipo[r.tipo].push(hito);
    }
  }
  return porTipo;
}

export interface Delta {
  /** % de cambio real (sin invertir) — la flecha del KPI apunta según su signo literal. */
  pct: number | null;
  tendencia: "up" | "down" | "flat";
  /** Si este movimiento es una buena noticia — separado de `tendencia` porque en CPC/costo/posición media bajar es mejorar (el número y la flecha siguen siendo literales; solo el color cambia). */
  favorable: boolean;
}

/** `invertido` es para métricas donde bajar es la mejora (CPC, costo, posición media): no cambia el número ni la flecha, solo si cuenta como `favorable`. */
function delta(actual: number, anterior: number, invertido = false): Delta {
  if (!anterior) return { pct: null, tendencia: actual > 0 ? "up" : "flat", favorable: actual > 0 !== invertido };
  const pct = Math.round((((actual - anterior) / Math.abs(anterior)) * 100) * 10) / 10;
  const tendencia = pct > 0.5 ? "up" : pct < -0.5 ? "down" : "flat";
  const favorable = tendencia === "flat" ? true : invertido ? tendencia === "down" : tendencia === "up";
  return { pct, tendencia, favorable };
}

export interface KpiResultado {
  etiqueta: string;
  valor: string;
  delta: Delta | null;
  /** Valores numéricos crudos del período actual y del anterior — los informes los usan para dibujar el "Antes / Ahora" (el `valor` ya viene formateado como texto). */
  actualNum?: number;
  anteriorNum?: number;
}

export interface PuntoSerie {
  fecha: string;
  valor: number;
}

/** Tabla de campañas compartida por Meta Ads y Google Ads — "interacciones" es clics (Meta) o sesiones (Google Ads vía GA4), cada sección rotula la columna a su manera. */
export interface FilaCampana {
  nombre: string;
  interacciones: number;
  conversiones: number;
  tasaConversion: number;
  costoPorConversion: number | null;
}

export interface Funnel {
  impresiones: number;
  clics: number;
  conversiones: number;
  pctImpresionesAClics: number;
  pctClicsAConversiones: number;
}

export interface DistribucionPosiciones {
  top3: number;
  top10: number;
  top20: number;
  top50: number;
  mas50: number;
  total: number;
}

export interface SeccionSeo {
  disponible: boolean;
  motivo?: string;
  deCache?: string | null;
  insight: string | null;
  kpis: KpiResultado[];
  funnel: Funnel | null;
  serie: PuntoSerie[];
  /** Conversiones orgánicas por día (GA4), mismo rango de fechas que `serie` — se grafican juntas para comparar clics vs. conversiones. Vacío si el cliente no tiene GA4 configurado. */
  serieConversiones: PuntoSerie[];
  hitos: Hito[];
  keywords: { termino: string; clics: number; impresiones: number; ctr: number; posicion: number; deltaPosicion: number | null }[];
  distribucionPosiciones: DistribucionPosiciones | null;
  /** Última fecha real consultada a Search Console (desplazada por GSC_LATENCIA_DIAS) — se muestra para que el equipo entienda por qué estos números no coinciden con el rango nominal si mira Search Console directo. */
  gscHasta: string | null;
}

export interface PuntoSemanalFuente {
  semana: string;
  etiqueta: string;
  valor: number;
}

export interface SerieFuenteIA {
  fuente: string;
  puntos: PuntoSemanalFuente[];
}

export interface SeccionAeo {
  disponible: boolean;
  motivo?: string;
  deCache?: string | null;
  insight: string | null;
  totalSesiones: number;
  deltaSesiones: Delta | null;
  tasaConversion: number | null;
  /** Sesiones por semana ISO y por fuente de IA — panel de referencia: tendencia semanal por modelo, no una foto fija del período. */
  tendenciaSemanal: SerieFuenteIA[];
  paginasDestino: { pagina: string; sesiones: number; conversiones: number }[];
}

export interface SeccionMeta {
  disponible: boolean;
  motivo?: string;
  deCache?: string | null;
  insight: string | null;
  kpis: KpiResultado[];
  serie: PuntoSerie[];
  /** Resultados (conversiones) por día, mismo rango que `serie` — se grafican juntas para comparar clics vs. conversiones efectivas. */
  serieConversiones: PuntoSerie[];
  hitos: Hito[];
  campanas: FilaCampana[];
  /** Moneda real de la cuenta de Meta (`account_currency`) — cada cuenta se configura en la que el cliente haya elegido, nunca asumible como USD. "USD" acá (sin `disponible`) es solo un placeholder sin dato real detrás. */
  moneda: string;
}

export interface SeccionGoogleAds {
  disponible: boolean;
  motivo?: string;
  deCache?: string | null;
  insight: string | null;
  kpis: KpiResultado[];
  serie: PuntoSerie[];
  /** Solo con la API de Google Ads: conversiones por día, mismo rango que `serie` (clics). */
  serieConversiones?: PuntoSerie[];
  hitos: Hito[];
  campanas: FilaCampana[];
  /** De dónde salen las cifras: la API de Google Ads (oficial) o GA4 filtrado por google / cpc (proxy). */
  fuente?: "api" | "ga4";
  /** Moneda de las cifras de costo (la de la cuenta de Google Ads); "CLP" para el proxy de GA4. */
  moneda?: string;
}

export interface ResultadosCliente {
  clienteId: string;
  clienteNombre: string;
  rango: RangoResultados;
  rangoFechas: RangoFechas;
  seo: SeccionSeo;
  aeo: SeccionAeo;
  meta: SeccionMeta;
  googleAds: SeccionGoogleAds;
}

const fmtNumero = (n: number) => Math.round(n).toLocaleString("es-CL");
const fmtPct = (n: number) => `${(n * 100).toFixed(1).replace(".", ",")}%`;
// Sin Math.round: costos por resultado/conversión suelen ser menores a la unidad
// (ej. USD 0,14 por resultado) — redondear a entero los mostraba como "0 USD",
// que en una reunión con el cliente se lee como un dato roto. maximumFractionDigits
// solo agrega decimales cuando el valor real los tiene, así que montos grandes
// (inversión, presupuestos) siguen mostrándose sin decimales de sobra.
// Los montos se muestran como "$1.234" sin código de moneda (pedido del equipo); el segundo parámetro se mantiene solo para no tocar cada llamada.
const fmtMoneda = (n: number, _moneda?: string) => `$${n.toLocaleString("es-CL", { maximumFractionDigits: 2 })}`; // eslint-disable-line @typescript-eslint/no-unused-vars

/** Las APIs a veces omiten días sin actividad — se completa el rango con 0 para que el eje X del gráfico sea un calendario continuo (necesario para que los hitos se ubiquen en la posición correcta). */
function rellenarDias(desde: string, hasta: string, puntos: { fecha: string; valor: number }[]): PuntoSerie[] {
  const porFecha = new Map(puntos.map((p) => [p.fecha, p.valor]));
  const resultado: PuntoSerie[] = [];
  let cursor = desde;
  while (cursor <= hasta) {
    resultado.push({ fecha: cursor, valor: porFecha.get(cursor) ?? 0 });
    cursor = addDaysIso(cursor, 1);
  }
  return resultado;
}

/**
 * Agrupa sesiones diarias por fuente de IA en semanas ISO — el panel de
 * referencia muestra la tendencia semanal por modelo, no un total del
 * período. Todas las fuentes comparten la misma grilla de semanas
 * (rellenada con 0) para que las líneas del gráfico alineen en el mismo
 * eje X, incluso si una fuente no tuvo sesiones en alguna semana.
 */
function armarTendenciaSemanal(desde: string, hasta: string, filas: PuntoDiarioFuenteIA[]): SerieFuenteIA[] {
  const semanas: string[] = [];
  const vistas = new Set<string>();
  let cursor = desde;
  while (cursor <= hasta) {
    const { semana } = isoSemana(cursor);
    if (!vistas.has(semana)) {
      vistas.add(semana);
      semanas.push(semana);
    }
    cursor = addDaysIso(cursor, 1);
  }

  const porFuente = new Map<string, Map<string, number>>();
  const totalPorFuente = new Map<string, number>();
  for (const f of filas) {
    const { semana } = isoSemana(f.fecha);
    if (!porFuente.has(f.fuente)) porFuente.set(f.fuente, new Map());
    const semanasDeFuente = porFuente.get(f.fuente)!;
    semanasDeFuente.set(semana, (semanasDeFuente.get(semana) ?? 0) + f.sesiones);
    totalPorFuente.set(f.fuente, (totalPorFuente.get(f.fuente) ?? 0) + f.sesiones);
  }

  return [...porFuente.keys()]
    .sort((a, b) => (totalPorFuente.get(b) ?? 0) - (totalPorFuente.get(a) ?? 0))
    .map((fuente) => ({
      fuente,
      puntos: semanas.map((semana) => ({ semana, etiqueta: fmtSemana(semana), valor: porFuente.get(fuente)!.get(semana) ?? 0 })),
    }));
}

function armarCampanas(filas: { nombre: string; interacciones: number; conversiones: number; gastoOCosto: number }[]): FilaCampana[] {
  return filas
    .map((f) => ({
      nombre: f.nombre,
      interacciones: f.interacciones,
      conversiones: f.conversiones,
      tasaConversion: f.interacciones > 0 ? f.conversiones / f.interacciones : 0,
      costoPorConversion: f.conversiones > 0 ? f.gastoOCosto / f.conversiones : null,
    }))
    .sort((a, b) => b.interacciones - a.interacciones);
}

/** Igual criterio que fmtDeltaPct: con un período anterior casi en cero el % explota — se acota a 999 para que la frase siga siendo legible. */
const abs1 = (n: number) => Math.min(Math.abs(n), 999).toString().replace(".", ",");

/**
 * Frases de una línea que conectan la métrica con el resultado de negocio
 * — es el elemento que le faltaba a la primera versión (KPIs sueltos sin
 * lectura). Reglas simples, no IA (eso es Fase 4, §3.4 "asistencia de
 * IA"): comparan la dirección de dos deltas y arman una lectura, igual
 * que haría alguien mirando el dashboard en una reunión con el cliente.
 */
function insightTrafico(nombreCanal: string, deltaVisitas: Delta, deltaConversiones: Delta): string | null {
  if (deltaVisitas.pct === null || deltaConversiones.pct === null) return null;
  const visitas = `${nombreCanal} ${deltaVisitas.tendencia === "down" ? "bajó" : deltaVisitas.tendencia === "up" ? "subió" : "se mantuvo estable"}${deltaVisitas.tendencia !== "flat" ? ` ${abs1(deltaVisitas.pct)}%` : ""}`;
  const conv = `${abs1(deltaConversiones.pct)}%`;
  if (deltaVisitas.favorable && deltaConversiones.favorable) return `${visitas} y las conversiones también subieron (+${conv}) → el canal está sano.`;
  if (deltaVisitas.favorable && !deltaConversiones.favorable) {
    return `${visitas}, pero las conversiones no acompañaron ese ritmo (-${conv}) → vale la pena revisar la calidad del tráfico o la experiencia de conversión.`;
  }
  if (!deltaVisitas.favorable && deltaConversiones.favorable) return `${visitas}, pero las conversiones subieron (+${conv}) → el tráfico que llega está convirtiendo mejor.`;
  return `${visitas} y las conversiones también bajaron (-${conv}) → conviene revisar el canal antes del próximo período.`;
}

function insightAds(deltaCosto: Delta, deltaResultados: Delta): string | null {
  if (deltaCosto.pct === null || deltaResultados.pct === null) return null;
  const costoTxt = `El costo por conversión ${deltaCosto.tendencia === "down" ? "bajó" : deltaCosto.tendencia === "up" ? "subió" : "se mantuvo"}${deltaCosto.tendencia !== "flat" ? ` ${abs1(deltaCosto.pct)}%` : ""}`;
  const resultadosTxt = `las conversiones ${deltaResultados.tendencia === "up" ? "subieron" : deltaResultados.tendencia === "down" ? "bajaron" : "se mantuvieron"}${deltaResultados.tendencia !== "flat" ? ` ${abs1(deltaResultados.pct)}%` : ""}`;
  if (deltaCosto.favorable && deltaResultados.favorable) return `${costoTxt} mientras ${resultadosTxt} → la inversión está rindiendo mejor.`;
  if (!deltaCosto.favorable && !deltaResultados.favorable) return `${costoTxt} y ${resultadosTxt} → vale la pena revisar las campañas antes de seguir invirtiendo igual.`;
  if (deltaCosto.favorable && !deltaResultados.favorable) return `${costoTxt}, pero ${resultadosTxt} → el ahorro no se está traduciendo en más resultados.`;
  return `${costoTxt}, aunque ${resultadosTxt} → la inversión extra sí está trayendo más resultados.`;
}

function insightAeo(tasaIA: number | null, tasaOrganica: number | null, sesionesIA: number): string | null {
  if (sesionesIA === 0) return null;
  if (tasaIA === null || tasaOrganica === null || tasaOrganica === 0) {
    return `${fmtNumero(sesionesIA)} sesiones llegaron desde IAs este período — todavía sin suficiente historial para comparar su conversión contra el resto del tráfico.`;
  }
  const factor = tasaIA / tasaOrganica;
  if (factor >= 1.15) return `El tráfico desde IA convierte ${factor.toFixed(1)}x mejor que el orgánico tradicional (${fmtPct(tasaIA)} vs ${fmtPct(tasaOrganica)}) → es un canal de alta intención, aunque todavía pequeño en volumen.`;
  if (factor <= 0.85) return `El tráfico desde IA convierte peor que el orgánico tradicional (${fmtPct(tasaIA)} vs ${fmtPct(tasaOrganica)}) → probablemente llega en una etapa más temprana de la decisión.`;
  return `El tráfico desde IA convierte en línea con el orgánico tradicional (${fmtPct(tasaIA)} vs ${fmtPct(tasaOrganica)}) → ya es un canal comparable, no solo exploratorio.`;
}

interface OrganicoActualAnterior {
  actual: ResumenGA4Organico;
  anterior: ResumenGA4Organico;
}

async function seccionSeo(
  clientId: string,
  serviceId: string | null,
  gscProperty: string | null,
  ga4PropertyId: string | null,
  organicoPromise: Promise<OrganicoActualAnterior | null>,
  desde: string,
  hasta: string,
  desdeAnt: string,
  hastaAnt: string,
  hitos: Hito[],
): Promise<SeccionSeo> {
  if (!gscProperty) {
    return { disponible: false, motivo: "Configura la propiedad de Search Console en la ficha del cliente.", insight: null, kpis: [], funnel: null, serie: [], serieConversiones: [], hitos: [], keywords: [], distribucionPosiciones: null, gscHasta: null };
  }
  try {
    // Todas las llamadas a GSC (no las de GA4 más abajo) usan el rango
    // desplazado GSC_LATENCIA_DIAS días atrás — ver el comentario de
    // `desplazarParaGsc` más arriba. Pedirle a la API el rango nominal
    // (terminando hoy) no falla, pero devuelve los últimos días vacíos o
    // parciales, subcontando clics/impresiones reales sin ningún aviso.
    const corrimiento = desplazamientoGsc(hasta);
    const { desde: desdeGsc, hasta: hastaGsc } = desplazarParaGsc({ desde, hasta }, corrimiento);
    const { desde: desdeAntGsc, hasta: hastaAntGsc } = desplazarParaGsc({ desde: desdeAnt, hasta: hastaAnt }, corrimiento);

    const [{ datos: actual, deCache }, { datos: anterior }, serieDiaria, keywordsActual, keywordsAnterior, organico, serieConversionesDiaria] = await Promise.all([
      conCacheDeSnapshot<ResumenGSC>({ clientId, serviceId, fuente: "gsc", periodoInicio: desdeGsc, periodoFin: hastaGsc, fetchLive: () => obtenerResumenGSC(gscProperty, desdeGsc, hastaGsc) }),
      conCacheDeSnapshot<ResumenGSC>({ clientId, serviceId, fuente: "gsc", periodoInicio: desdeAntGsc, periodoFin: hastaAntGsc, fetchLive: () => obtenerResumenGSC(gscProperty, desdeAntGsc, hastaAntGsc) }),
      obtenerSerieDiariaGSC(gscProperty, desdeGsc, hastaGsc),
      // Límite alto (no solo el top 10 de la tabla): hace falta el conjunto
      // completo de keywords para que la distribución de posiciones (donut)
      // sea representativa, no solo de las 10 con más clics.
      obtenerKeywordsGSC(gscProperty, desdeGsc, hastaGsc, 250),
      obtenerKeywordsGSC(gscProperty, desdeAntGsc, hastaAntGsc, 250).catch(() => []),
      organicoPromise,
      // Serie diaria de conversiones orgánicas (GA4), en el mismo rango ya
      // desplazado que la serie de clics (GSC) — para poder comparar ambas
      // en un solo gráfico con el mismo eje de fechas.
      ga4PropertyId ? obtenerTraficoOrganicoDiarioGA4(ga4PropertyId, desdeGsc, hastaGsc).catch(() => []) : Promise.resolve([]),
    ]);

    const posicionAnteriorPorQuery = new Map(keywordsAnterior.map((k) => [k.query, k.posicion]));
    const distribucionPosiciones: DistribucionPosiciones = { top3: 0, top10: 0, top20: 0, top50: 0, mas50: 0, total: keywordsActual.length };
    for (const k of keywordsActual) {
      if (k.posicion <= 3) distribucionPosiciones.top3++;
      else if (k.posicion <= 10) distribucionPosiciones.top10++;
      else if (k.posicion <= 20) distribucionPosiciones.top20++;
      else if (k.posicion <= 50) distribucionPosiciones.top50++;
      else distribucionPosiciones.mas50++;
    }
    const keywordsTop = [...keywordsActual].sort((a, b) => b.clics - a.clics).slice(0, 10);

    const kpis: KpiResultado[] = [
      { etiqueta: "Clics", valor: fmtNumero(actual.clics), delta: delta(actual.clics, anterior.clics), actualNum: actual.clics, anteriorNum: anterior.clics },
      { etiqueta: "Impresiones", valor: fmtNumero(actual.impresiones), delta: delta(actual.impresiones, anterior.impresiones), actualNum: actual.impresiones, anteriorNum: anterior.impresiones },
      { etiqueta: "CTR", valor: fmtPct(actual.ctr), delta: delta(actual.ctr, anterior.ctr), actualNum: actual.ctr * 100, anteriorNum: anterior.ctr * 100 },
      { etiqueta: "Posición media", valor: actual.posicionMedia.toFixed(1).replace(".", ","), delta: delta(actual.posicionMedia, anterior.posicionMedia, true), actualNum: actual.posicionMedia, anteriorNum: anterior.posicionMedia },
    ];

    let funnel: Funnel | null = null;
    let insight: string | null = null;
    if (organico) {
      const { actual: convActual, anterior: convAnterior } = organico;
      const tasaConv = convActual.sesiones > 0 ? convActual.conversiones / convActual.sesiones : 0;
      const tasaConvAnt = convAnterior.sesiones > 0 ? convAnterior.conversiones / convAnterior.sesiones : 0;
      kpis.push(
        { etiqueta: "Conversiones orgánicas", valor: fmtNumero(convActual.conversiones), delta: delta(convActual.conversiones, convAnterior.conversiones), actualNum: convActual.conversiones, anteriorNum: convAnterior.conversiones },
        { etiqueta: "Tasa de conversión", valor: fmtPct(tasaConv), delta: delta(tasaConv, tasaConvAnt), actualNum: tasaConv * 100, anteriorNum: tasaConvAnt * 100 },
      );
      funnel = {
        impresiones: actual.impresiones,
        clics: actual.clics,
        conversiones: convActual.conversiones,
        pctImpresionesAClics: actual.ctr,
        pctClicsAConversiones: tasaConv,
      };
      insight = insightTrafico("El tráfico orgánico", delta(actual.clics, anterior.clics), delta(convActual.conversiones, convAnterior.conversiones));
    }

    return {
      disponible: true,
      deCache: deCache ? "Datos del último snapshot disponible (la API no respondió)." : null,
      insight,
      kpis,
      funnel,
      // El gráfico usa el rango ya desplazado (desdeGsc/hastaGsc): rellenar
      // hasta la fecha nominal con ceros haría ver los últimos días como una
      // caída real a cero, cuando en realidad es que la API todavía no los
      // procesó — mejor no mostrar esos puntos que mostrarlos mal.
      serie: rellenarDias(desdeGsc, hastaGsc, serieDiaria.map((p) => ({ fecha: p.fecha, valor: p.clics }))),
      serieConversiones: rellenarDias(desdeGsc, hastaGsc, serieConversionesDiaria.map((p) => ({ fecha: p.fecha, valor: p.conversiones }))),
      hitos,
      keywords: keywordsTop.map((k) => {
        const posicionAnterior = posicionAnteriorPorQuery.get(k.query);
        return {
          termino: k.query,
          clics: k.clics,
          impresiones: k.impresiones,
          ctr: k.ctr,
          posicion: k.posicion,
          deltaPosicion: posicionAnterior !== undefined ? Math.round((posicionAnterior - k.posicion) * 10) / 10 : null,
        };
      }),
      distribucionPosiciones,
      gscHasta: hastaGsc,
    };
  } catch {
    return { disponible: false, motivo: "No se pudo obtener datos de Search Console para este período.", insight: null, kpis: [], funnel: null, serie: [], serieConversiones: [], hitos: [], keywords: [], distribucionPosiciones: null, gscHasta: null };
  }
}

async function seccionAeo(
  clientId: string,
  serviceId: string | null,
  ga4PropertyId: string | null,
  organicoPromise: Promise<OrganicoActualAnterior | null>,
  desde: string,
  hasta: string,
  desdeAnt: string,
  hastaAnt: string,
): Promise<SeccionAeo> {
  if (!ga4PropertyId) {
    return { disponible: false, motivo: "Configura el GA4 Property ID en la ficha del cliente.", insight: null, totalSesiones: 0, deltaSesiones: null, tasaConversion: null, tendenciaSemanal: [], paginasDestino: [] };
  }
  try {
    const [{ datos: actual, deCache }, { datos: anterior }, paginasDestino, organico, diarioPorFuente] = await Promise.all([
      conCacheDeSnapshot<ResumenTraficoIA>({ clientId, serviceId, fuente: "ga4", periodoInicio: desde, periodoFin: hasta, fetchLive: () => obtenerTraficoIAGA4(ga4PropertyId, desde, hasta) }),
      conCacheDeSnapshot<ResumenTraficoIA>({ clientId, serviceId, fuente: "ga4", periodoInicio: desdeAnt, periodoFin: hastaAnt, fetchLive: () => obtenerTraficoIAGA4(ga4PropertyId, desdeAnt, hastaAnt) }),
      obtenerPaginasDestinoIAGA4(ga4PropertyId, desde, hasta).catch(() => []),
      organicoPromise,
      // Sin conCacheDeSnapshot: mismo motivo que las conversiones orgánicas de
      // SEO y el desglose por campaña de Google Ads — esta forma (por día y
      // por fuente) es distinta del resumen actual/anterior de arriba, y
      // ambos comparten (cliente, servicio, fuente:'ga4', período).
      obtenerTraficoIADiarioGA4(ga4PropertyId, desde, hasta).catch(() => []),
    ]);
    const conversionesIA = actual.filas.reduce((s, f) => s + f.conversiones, 0);
    const tasaConversion = actual.totalSesiones > 0 ? conversionesIA / actual.totalSesiones : null;
    const tasaOrganica = organico && organico.actual.sesiones > 0 ? organico.actual.conversiones / organico.actual.sesiones : null;
    return {
      disponible: true,
      deCache: deCache ? "Datos del último snapshot disponible (la API no respondió)." : null,
      insight: insightAeo(tasaConversion, tasaOrganica, actual.totalSesiones),
      totalSesiones: actual.totalSesiones,
      deltaSesiones: delta(actual.totalSesiones, anterior.totalSesiones),
      tasaConversion,
      tendenciaSemanal: armarTendenciaSemanal(desde, hasta, diarioPorFuente),
      paginasDestino: paginasDestino.map((p) => ({ pagina: p.pagina, sesiones: p.sesiones, conversiones: p.conversiones })),
    };
  } catch {
    return { disponible: false, motivo: "No se pudo obtener datos de GA4 para este período.", insight: null, totalSesiones: 0, deltaSesiones: null, tasaConversion: null, tendenciaSemanal: [], paginasDestino: [] };
  }
}

async function seccionMeta(
  clientId: string,
  serviceId: string | null,
  metaAdAccountId: string | null,
  metaTokenKey: string | null,
  // El caller ya resuelve `meta_ads_ga4_property_id ?? ga4_property_id` —
  // a diferencia de Google Ads (sin fallback, porque ahí el supuesto
  // "apunta al sitio principal" resultó casi siempre falso), la mayoría de
  // los clientes de Meta Ads sí manda tráfico al sitio, así que el campo
  // dedicado es la excepción (bug real: Fiavelle manda Meta a una landing
  // propia sin `ga4_property_id` configurado, y sin este fallback el cruce
  // de conversiones nunca corría — caía al conteo de Meta, que sin una
  // conversión reconocible suma todas las acciones de la campaña).
  ga4PropertyId: string | null,
  desde: string,
  hasta: string,
  desdeAnt: string,
  hastaAnt: string,
  hitos: Hito[],
  excluirCampanas?: string | null,
): Promise<SeccionMeta> {
  if (!metaAdAccountId) {
    return { disponible: false, motivo: "Configura el Ad Account ID de Meta en la ficha del cliente.", insight: null, kpis: [], serie: [], serieConversiones: [], hitos: [], campanas: [], moneda: "USD" };
  }
  const config = { adAccountId: metaAdAccountId, metaTokenKey, excluirCampanas: parseExcluirCampanas(excluirCampanas) };
  try {
    const [{ datos: actual, deCache, obtenidoEn, errorApi }, { datos: anterior }, serieDiaria, campanas, campanasGa4, conversionesPaidSocialDiaria] = await Promise.all([
      conCacheDeSnapshot<ResumenInsightsMeta>({ clientId, serviceId, fuente: "meta", periodoInicio: desde, periodoFin: hasta, fetchLive: () => obtenerResumenMeta(config, desde, hasta) }),
      conCacheDeSnapshot<ResumenInsightsMeta>({ clientId, serviceId, fuente: "meta", periodoInicio: desdeAnt, periodoFin: hastaAnt, fetchLive: () => obtenerResumenMeta(config, desdeAnt, hastaAnt) }),
      obtenerSerieDiariaMeta(config, desde, hasta),
      obtenerCampanasMeta(config, desde, hasta, 8),
      // Conversiones reales (GA4, Paid Social) por campaña y por día — sin
      // conCacheDeSnapshot: mismo motivo que el desglose de campañas de
      // Google Ads (otra forma que el resumen actual/anterior de arriba,
      // cachearla ahí colisionaría). Solo si el cliente tiene GA4 del sitio
      // configurado (Meta, a diferencia de Google Ads, no tiene una landing
      // dedicada — apunta al sitio principal); si no, cada rama degrada al
      // conteo propio de Meta más abajo.
      ga4PropertyId ? obtenerCampanasMetaGA4(ga4PropertyId, desde, hasta, 20).catch(() => [] as CampanaMetaGA4[]) : Promise.resolve([] as CampanaMetaGA4[]),
      ga4PropertyId ? obtenerConversionesPaidSocialDiarioGA4(ga4PropertyId, desde, hasta).catch(() => [] as PuntoDiarioPaidSocial[]) : Promise.resolve([] as PuntoDiarioPaidSocial[]),
    ]);
    const costoActual = actual.resultados > 0 ? actual.gasto / actual.resultados : 0;
    const costoAnterior = anterior.resultados > 0 ? anterior.gasto / anterior.resultados : 0;
    // Match por nombre exacto (normalizado) contra `sessionCampaignName` de
    // GA4 — depende de que el `utm_campaign` de los links de Meta sea igual
    // al nombre real de la campaña, mismo supuesto ya aceptado para Google
    // Ads. **Bug real encontrado con CICCOF**: esa cuenta arma el
    // `utm_campaign` con el ID de la campaña, no el nombre — GA4 guardaba
    // literalmente "52589306742168" como "Campaña de la sesión", así que el
    // match por nombre nunca encontraba nada y la columna quedaba en 0 pese
    // a haber conversiones reales. El mismo mapa sirve para ambos casos (la
    // clave es "lo que sea que GA4 haya guardado, normalizado"); al buscar,
    // se intenta primero por nombre y, si no hay match, por el ID real de la
    // campaña en Meta. Una campaña sin match en ninguno de los dos queda en
    // 0, nunca rompe el render.
    const normalizar = (s: string) => s.trim().toLowerCase();
    const conversionesGa4PorCampana = new Map(campanasGa4.map((c) => [normalizar(c.nombre), c.conversiones]));
    const conversionesPaidSocialPorDia = new Map(conversionesPaidSocialDiaria.map((p) => [p.fecha, p.conversiones]));
    return {
      disponible: true,
      deCache: deCache ? `Datos del snapshot del ${obtenidoEn.slice(0, 10)} (la API de Meta no respondió: ${errorApi ?? "sin detalle"}).` : null,
      insight: insightAds(delta(costoActual, costoAnterior, true), delta(actual.resultados, anterior.resultados)),
      moneda: actual.moneda,
      kpis: [
        { etiqueta: "Inversión", valor: fmtMoneda(actual.gasto, actual.moneda), delta: delta(actual.gasto, anterior.gasto), actualNum: actual.gasto, anteriorNum: anterior.gasto },
        { etiqueta: "Resultados", valor: fmtNumero(actual.resultados), delta: delta(actual.resultados, anterior.resultados), actualNum: actual.resultados, anteriorNum: anterior.resultados },
        { etiqueta: "Costo por resultado", valor: fmtMoneda(costoActual, actual.moneda), delta: delta(costoActual, costoAnterior, true), actualNum: costoActual, anteriorNum: costoAnterior },
        { etiqueta: "CTR", valor: `${actual.ctr.toFixed(2)}%`, delta: delta(actual.ctr, anterior.ctr), actualNum: actual.ctr, anteriorNum: anterior.ctr },
        { etiqueta: "Alcance", valor: fmtNumero(actual.alcance), delta: delta(actual.alcance, anterior.alcance), actualNum: actual.alcance, anteriorNum: anterior.alcance },
      ],
      // Clics vs. resultados (conversiones efectivas) por día — pedido
      // explícito del usuario, reemplaza el gráfico de solo-gasto: lo que
      // importa comparar es cuánto tráfico genera la campaña vs. cuánto de
      // ese tráfico realmente convierte, no solo cuánto se gastó.
      serie: rellenarDias(desde, hasta, serieDiaria.map((p) => ({ fecha: p.fecha, valor: p.clics }))),
      // "Conversiones" = conversiones reales de GA4 (Paid Social) + mensajes
      // de Messenger/WhatsApp iniciados ese día (Meta, nunca generan sesión
      // en el sitio) — mismo criterio que la tabla de campañas de más abajo.
      // Sin GA4 del sitio configurado, degrada al conteo de Meta de siempre
      // (`contarResultados`, nunca rompe el gráfico).
      serieConversiones: rellenarDias(
        desde,
        hasta,
        serieDiaria.map((p) => ({
          fecha: p.fecha,
          valor: ga4PropertyId ? (conversionesPaidSocialPorDia.get(p.fecha) ?? 0) + p.mensajesIniciados : p.resultados,
        })),
      ),
      hitos,
      campanas: armarCampanas(
        campanas.map((c) => {
          const nombre = c.nombre || "(sin nombre)";
          // Las campañas de mensajería (Messenger/WhatsApp/Instagram Direct)
          // nunca generan una sesión en el sitio — su "conversión" real es
          // el propio conteo de Meta, nunca GA4. El resto cruza contra GA4
          // (conversiones reales del sitio) y, sin GA4 configurado, degrada
          // al conteo de Meta de siempre.
          const conversiones = c.esMensajes
            ? c.mensajesIniciados
            : ga4PropertyId
              ? (conversionesGa4PorCampana.get(normalizar(nombre)) ?? conversionesGa4PorCampana.get(normalizar(c.id)) ?? 0)
              : c.resultados;
          return { nombre, interacciones: c.clics, conversiones, gastoOCosto: c.gasto };
        }),
      ),
    };
  } catch {
    return { disponible: false, motivo: "No se pudo obtener datos de Meta para este período.", insight: null, kpis: [], serie: [], serieConversiones: [], hitos: [], campanas: [], moneda: "USD" };
  }
}

export async function seccionGoogleAdsApi(
  clientId: string,
  serviceId: string | null,
  customerId: string,
  desde: string,
  hasta: string,
  desdeAnt: string,
  hastaAnt: string,
  hitos: Hito[],
): Promise<SeccionGoogleAds> {
  try {
    const [{ datos: actual, deCache }, { datos: anterior }, serieDiaria, campanas] = await Promise.all([
      conCacheDeSnapshot<ResumenAds>({ clientId, serviceId, fuente: "google_ads", periodoInicio: desde, periodoFin: hasta, fetchLive: () => obtenerResumenAds(customerId, desde, hasta) }),
      conCacheDeSnapshot<ResumenAds>({ clientId, serviceId, fuente: "google_ads", periodoInicio: desdeAnt, periodoFin: hastaAnt, fetchLive: () => obtenerResumenAds(customerId, desdeAnt, hastaAnt) }),
      // Sin conversor de snapshot (otra forma que el resumen): si la API falla, el resumen cacheado igual se muestra.
      obtenerSerieDiariaAds(customerId, desde, hasta).catch(() => []),
      obtenerCampanasAds(customerId, desde, hasta, 8).catch(() => []),
    ]);
    const moneda = actual.moneda || "CLP";
    return {
      disponible: true,
      fuente: "api",
      moneda,
      deCache: deCache ? "Datos del último snapshot disponible (la API no respondió)." : null,
      insight: insightAds(delta(actual.cpa, anterior.cpa, true), delta(actual.conversiones, anterior.conversiones)),
      kpis: [
        { etiqueta: "Costo", valor: fmtMoneda(actual.costo, moneda), delta: delta(actual.costo, anterior.costo), actualNum: actual.costo, anteriorNum: anterior.costo },
        { etiqueta: "Clics", valor: fmtNumero(actual.clics), delta: delta(actual.clics, anterior.clics), actualNum: actual.clics, anteriorNum: anterior.clics },
        { etiqueta: "Conversiones", valor: fmtNumero(actual.conversiones), delta: delta(actual.conversiones, anterior.conversiones), actualNum: actual.conversiones, anteriorNum: anterior.conversiones },
        { etiqueta: "Costo por conversión", valor: fmtMoneda(actual.cpa, moneda), delta: delta(actual.cpa, anterior.cpa, true), actualNum: actual.cpa, anteriorNum: anterior.cpa },
      ],
      serie: rellenarDias(desde, hasta, serieDiaria.map((p) => ({ fecha: p.fecha, valor: p.clics }))),
      serieConversiones: rellenarDias(desde, hasta, serieDiaria.map((p) => ({ fecha: p.fecha, valor: p.conversiones }))),
      hitos,
      campanas: armarCampanas(campanas.map((c) => ({ nombre: c.nombre, interacciones: c.clics, conversiones: c.conversiones, gastoOCosto: c.costo }))),
    };
  } catch (e) {
    const motivo = e instanceof Error && e.message ? e.message : "No se pudo obtener datos de la API de Google Ads para este período.";
    return { disponible: false, motivo, insight: null, kpis: [], serie: [], hitos: [], campanas: [] };
  }
}

async function seccionGoogleAds(
  clientId: string,
  serviceId: string | null,
  googleAdsGa4PropertyId: string | null,
  desde: string,
  hasta: string,
  desdeAnt: string,
  hastaAnt: string,
  hitos: Hito[],
): Promise<SeccionGoogleAds> {
  // No usa `ga4_property_id` (sitio principal, compartido con SEO/AEO):
  // las campañas de Google Ads apuntan a una landing page propia, con su
  // propia propiedad GA4 — reusar la del sitio daba números que no
  // coincidían con Google Ads directo (confirmado con datos reales de
  // Gonfernic). `googleAdsGa4PropertyId` es ese campo dedicado.
  const ga4PropertyId = googleAdsGa4PropertyId;
  if (!ga4PropertyId) {
    return { disponible: false, motivo: "Configura el GA4 Property ID de la landing de Google Ads en la ficha del cliente.", insight: null, kpis: [], serie: [], hitos: [], campanas: [] };
  }
  try {
    const [{ datos: actual, deCache }, { datos: anterior }, serieDiaria, campanas] = await Promise.all([
      conCacheDeSnapshot<ResumenTraficoPagado>({ clientId, serviceId, fuente: "ga4", periodoInicio: desde, periodoFin: hasta, fetchLive: () => obtenerTraficoPagadoGA4(ga4PropertyId, desde, hasta) }),
      conCacheDeSnapshot<ResumenTraficoPagado>({ clientId, serviceId, fuente: "ga4", periodoInicio: desdeAnt, periodoFin: hastaAnt, fetchLive: () => obtenerTraficoPagadoGA4(ga4PropertyId, desdeAnt, hastaAnt) }),
      obtenerTraficoPagadoDiarioGA4(ga4PropertyId, desde, hasta),
      // Sin conCacheDeSnapshot: mismo motivo que las conversiones orgánicas de
      // SEO — este desglose por campaña tiene otra forma que el resumen
      // actual/anterior de arriba, y ambos comparten (cliente, servicio,
      // fuente, período); cachearlo ahí generaría la misma colisión.
      obtenerCampanasPagadoGA4(ga4PropertyId, desde, hasta, 8).catch(() => []),
    ]);
    const costoActual = actual.conversiones > 0 ? actual.costo / actual.conversiones : 0;
    const costoAnterior = anterior.conversiones > 0 ? anterior.costo / anterior.conversiones : 0;
    const tasaConv = actual.sesiones > 0 ? actual.conversiones / actual.sesiones : 0;
    const tasaConvAnt = anterior.sesiones > 0 ? anterior.conversiones / anterior.sesiones : 0;
    return {
      disponible: true,
      deCache: deCache ? "Datos del último snapshot disponible (la API no respondió)." : null,
      insight: insightAds(delta(costoActual, costoAnterior, true), delta(actual.conversiones, anterior.conversiones)),
      kpis: [
        { etiqueta: "Sesiones pagas", valor: fmtNumero(actual.sesiones), delta: delta(actual.sesiones, anterior.sesiones), actualNum: actual.sesiones, anteriorNum: anterior.sesiones },
        { etiqueta: "Conversiones", valor: fmtNumero(actual.conversiones), delta: delta(actual.conversiones, anterior.conversiones), actualNum: actual.conversiones, anteriorNum: anterior.conversiones },
        { etiqueta: "Tasa de conversión", valor: fmtPct(tasaConv), delta: delta(tasaConv, tasaConvAnt), actualNum: tasaConv * 100, anteriorNum: tasaConvAnt * 100 },
        { etiqueta: "Costo por conversión", valor: fmtMoneda(costoActual, "CLP"), delta: delta(costoActual, costoAnterior, true), actualNum: costoActual, anteriorNum: costoAnterior },
      ],
      serie: rellenarDias(desde, hasta, serieDiaria.map((p) => ({ fecha: p.fecha, valor: p.sesiones }))),
      hitos,
      campanas: armarCampanas(campanas.map((c) => ({ nombre: c.nombre, interacciones: c.sesiones, conversiones: c.conversiones, gastoOCosto: c.costo }))),
    };
  } catch {
    return { disponible: false, motivo: "No se pudo obtener datos de GA4 para este período.", insight: null, kpis: [], serie: [], hitos: [], campanas: [] };
  }
}

/**
 * Orquestador de la pestaña Resultados (§3.15) — comparte la capa de datos
 * de §3.14 (GSC/GA4/Meta + `conCacheDeSnapshot`) con el pre-llenado de
 * informes. Cada sección se resuelve por separado y degrada a
 * `disponible: false` con un motivo legible si el cliente no tiene la
 * propiedad/cuenta configurada o la API falla — nunca rompe la página.
 */
export async function obtenerResultadosCliente(clientId: string, rango: RangoResultados): Promise<ResultadosCliente | null> {
  const { actual, anterior } = calcularRangos(rango);
  return obtenerResultadosPeriodo(clientId, rango, actual, anterior);
}

/**
 * Mismas secciones que la pestaña Resultados pero para un período explícito
 * (el informe mensual fija sus propias ventanas en vez de "los últimos N
 * días"). `rango` solo se arrastra como etiqueta del resultado.
 */
export async function obtenerResultadosPeriodo(clientId: string, rango: RangoResultados, actual: RangoFechas, anterior: RangoFechas, opts: { incluirPausados?: boolean } = {}): Promise<ResultadosCliente | null> {
  const [[cliente], servicios, hitosPorTipo] = await Promise.all([
    sql<
      {
        nombre: string;
        gsc_property: string | null;
        ga4_property_id: string | null;
        google_ads_ga4_property_id: string | null;
        meta_ads_ga4_property_id: string | null;
        meta_ad_account_id: string | null;
        meta_token_key: string | null;
        google_ads_customer_id: string | null;
        meta_excluir_campanas: string | null;
      }[]
    >`select nombre, gsc_property, ga4_property_id, google_ads_ga4_property_id, meta_ads_ga4_property_id, meta_ad_account_id, meta_token_key, google_ads_customer_id, meta_excluir_campanas from clients where id = ${clientId}`,
    sql<{ id: string; tipo: ServicioTipo }[]>`select id, tipo from services where client_id = ${clientId} ${opts.incluirPausados ? sql`` : sql`and not pausado`} order by pausado`,
    obtenerTodosLosHitos(clientId, actual.desde, actual.hasta),
  ]);
  if (!cliente) return null;

  // Con `order by pausado` el servicio activo gana si hubiera dos del mismo tipo.
  const servicioIdPorTipo = new Map<ServicioTipo, string>();
  for (const s of [...servicios].reverse()) servicioIdPorTipo.set(s.tipo, s.id);

  // Compartido entre SEO (funnel/KPIs de conversión) y AEO (comparar tasa de
  // conversión IA vs. orgánica) — se pide una sola vez para no duplicar la
  // llamada a GA4 ni cachearla dos veces bajo la misma (cliente, servicio,
  // fuente, período) con formas distintas (ver comentarios en cada sección).
  // Es una promesa (no `await` acá) para que corra en paralelo con Meta y
  // Google Ads en vez de bloquear el resto de las secciones.
  const organicoPromise: Promise<OrganicoActualAnterior | null> =
    servicioIdPorTipo.has("seo_aeo_geo") && cliente.ga4_property_id
      ? Promise.all([
          obtenerTraficoOrganicoGA4(cliente.ga4_property_id, actual.desde, actual.hasta),
          obtenerTraficoOrganicoGA4(cliente.ga4_property_id, anterior.desde, anterior.hasta),
        ])
          .then(([a, b]) => ({ actual: a, anterior: b }))
          .catch(() => null)
      : Promise.resolve(null);

  const [seo, aeo, meta, googleAds] = await Promise.all([
    servicioIdPorTipo.has("seo_aeo_geo")
      ? seccionSeo(clientId, servicioIdPorTipo.get("seo_aeo_geo")!, cliente.gsc_property, cliente.ga4_property_id, organicoPromise, actual.desde, actual.hasta, anterior.desde, anterior.hasta, hitosPorTipo.seo_aeo_geo)
      : ({ disponible: false, motivo: "Este cliente no tiene SEO-AEO-GEO contratado.", insight: null, kpis: [], funnel: null, serie: [], serieConversiones: [], hitos: [], keywords: [], distribucionPosiciones: null, gscHasta: null } as SeccionSeo),
    servicioIdPorTipo.has("seo_aeo_geo")
      ? seccionAeo(clientId, servicioIdPorTipo.get("seo_aeo_geo")!, cliente.ga4_property_id, organicoPromise, actual.desde, actual.hasta, anterior.desde, anterior.hasta)
      : ({ disponible: false, motivo: "Este cliente no tiene SEO-AEO-GEO contratado.", insight: null, totalSesiones: 0, deltaSesiones: null, tasaConversion: null, tendenciaSemanal: [], paginasDestino: [] } as SeccionAeo),
    servicioIdPorTipo.has("meta_ads")
      ? seccionMeta(
          clientId,
          servicioIdPorTipo.get("meta_ads")!,
          cliente.meta_ad_account_id,
          cliente.meta_token_key,
          cliente.meta_ads_ga4_property_id ?? cliente.ga4_property_id,
          actual.desde,
          actual.hasta,
          anterior.desde,
          anterior.hasta,
          hitosPorTipo.meta_ads,
          cliente.meta_excluir_campanas,
        )
      : ({ disponible: false, motivo: "Este cliente no tiene Meta Ads contratado.", insight: null, kpis: [], serie: [], serieConversiones: [], hitos: [], campanas: [], moneda: "USD" } as SeccionMeta),
    servicioIdPorTipo.has("google_ads")
      ? cliente.google_ads_customer_id
        ? seccionGoogleAdsApi(clientId, servicioIdPorTipo.get("google_ads")!, cliente.google_ads_customer_id, actual.desde, actual.hasta, anterior.desde, anterior.hasta, hitosPorTipo.google_ads)
        : seccionGoogleAds(clientId, servicioIdPorTipo.get("google_ads")!, cliente.google_ads_ga4_property_id, actual.desde, actual.hasta, anterior.desde, anterior.hasta, hitosPorTipo.google_ads)
      : ({ disponible: false, motivo: "Este cliente no tiene Google Ads contratado.", insight: null, kpis: [], serie: [], hitos: [], campanas: [] } as SeccionGoogleAds),
  ]);

  return { clienteId: clientId, clienteNombre: cliente.nombre, rango, rangoFechas: actual, seo, aeo, meta, googleAds };
}

export { DOMINIOS_IA };
