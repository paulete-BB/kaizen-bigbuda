import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getCarteraAds } from "@/lib/data/mi-dia";
import { ventanaDeRevision } from "@/lib/horario-habil";
import { hoySantiago, fmtFechaLarga } from "@/lib/dates";
import { publicarEnDmResumen } from "@/lib/clickup/chat";
import { armarMensajeResumenCartera } from "@/lib/resumen-diario/cartera";

/**
 * Resumen diario de la cartera de Ads por DM de ClickUp, a las 9:30 de Chile
 * en días hábiles (lunes a viernes, sin feriados). Vercel programa los crons
 * en UTC y Chile cambia de horario, así que hay dos entradas en `vercel.json`
 * (12:30 y 13:30 UTC) y solo envía la que cae en la hora 9 de Santiago:
 * ninguna otra marca igual, por eso no necesita guardar estado para no repetir.
 * Misma autenticación que los otros crons (`Bearer $CRON_SECRET`).
 */
export const maxDuration = 60;

function horaSantiago(): number {
  return Number(new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
}

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  if (horaSantiago() !== 9) return NextResponse.json({ ok: true, enviado: false, motivo: "No es la hora 9 de Santiago (el otro horario de verano/invierno)." });

  const feriados = (await sql<{ fecha: string }[]>`select fecha::text as fecha from holidays`).map((h) => h.fecha);
  const ventana = ventanaDeRevision(new Date(), feriados);
  if (!ventana.dentroDeHorario) return NextResponse.json({ ok: true, enviado: false, motivo: ventana.motivo });

  const filas = await getCarteraAds();
  const mensaje = armarMensajeResumenCartera(filas, fmtFechaLarga(hoySantiago()));
  const r = await publicarEnDmResumen(mensaje);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 502 });
  return NextResponse.json({ ok: true, enviado: true, servicios: filas.length });
}
