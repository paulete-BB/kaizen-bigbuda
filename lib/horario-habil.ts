// Horario hábil de las IAs del equipo: lunes a viernes (sin feriados), 9:00 a 19:00 hora de Chile.
// Sin dependencias de servidor. Todo en America/Santiago vía Intl (sin asumir reglas de DST).

export const HORA_APERTURA = 9;
export const HORA_CIERRE = 19;
const TZ = "America/Santiago";

interface Partes { y: number; m: number; d: number; h: number; min: number; dow: number }

function partesSantiago(instante: Date): Partes {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" });
  const p = Object.fromEntries(f.formatToParts(instante).map((x) => [x.type, x.value]));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, dow };
}

/** Instante UTC que corresponde a `hora`:00 en Santiago el día `iso` (YYYY-MM-DD). */
function santiagoAUtc(iso: string, hora: number): Date {
  const [y, m, d] = iso.split("-").map(Number);
  let utc = Date.UTC(y, m - 1, d, hora, 0, 0);
  for (let i = 0; i < 2; i++) {
    const p = partesSantiago(new Date(utc));
    const mostrado = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, 0);
    utc += Date.UTC(y, m - 1, d, hora, 0, 0) - mostrado;
  }
  return new Date(utc);
}

const isoDe = (p: { y: number; m: number; d: number }) => `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
function sumaDias(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function esHabil(iso: string, feriados: Set<string>): boolean {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return dow >= 1 && dow <= 5 && !feriados.has(iso);
}
function proximoHabil(iso: string, feriados: Set<string>, incluirHoy: boolean): string {
  let c = incluirHoy ? iso : sumaDias(iso, 1);
  for (let i = 0; i < 20 && !esHabil(c, feriados); i++) c = sumaDias(c, 1);
  return c;
}
function habilAnterior(iso: string, feriados: Set<string>): string {
  let c = sumaDias(iso, -1);
  for (let i = 0; i < 20 && !esHabil(c, feriados); i++) c = sumaDias(c, -1);
  return c;
}

export interface VentanaRevision {
  dentroDeHorario: boolean;
  /** Si está fuera de horario, por qué. */
  motivo: string | null;
  /** Desde cuándo hay que leer: el último cierre hábil (19:00) anterior a la ventana de trabajo actual o siguiente. */
  desde: Date;
  /** Próxima apertura (si ahora es hábil y está abierto, la apertura de hoy). */
  apertura: Date;
}

export function ventanaDeRevision(ahora: Date, feriadosIso: string[] = []): VentanaRevision {
  const feriados = new Set(feriadosIso);
  const p = partesSantiago(ahora);
  const hoy = isoDe(p);
  const minutos = p.h * 60 + p.min;
  const hoyHabil = esHabil(hoy, feriados);
  const dentro = hoyHabil && minutos >= HORA_APERTURA * 60 && minutos < HORA_CIERRE * 60;

  let diaVentana: string;
  let motivo: string | null = null;
  if (dentro) diaVentana = hoy;
  else if (hoyHabil && minutos < HORA_APERTURA * 60) { diaVentana = hoy; motivo = "Aún no abre el horario hábil (9:00)."; }
  else {
    diaVentana = proximoHabil(hoy, feriados, false);
    motivo = hoyHabil ? "Ya cerró el horario hábil (19:00)." : p.dow === 0 || p.dow === 6 ? "Es fin de semana." : "Hoy es feriado.";
  }
  const desdeDia = habilAnterior(diaVentana, feriados);
  return { dentroDeHorario: dentro, motivo, desde: santiagoAUtc(desdeDia, HORA_CIERRE), apertura: santiagoAUtc(diaVentana, HORA_APERTURA) };
}

export function fmtSantiago(d: Date): string {
  return new Intl.DateTimeFormat("es-CL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}
