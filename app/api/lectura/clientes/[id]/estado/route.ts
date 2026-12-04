import { NextResponse } from "next/server";
import { rechazarSinLlave, SIN_CACHE } from "@/lib/auth/api-lectura";
import { obtenerEstadoCliente } from "@/lib/data/estado-cliente";

export const dynamic = "force-dynamic";

/**
 * GET /api/lectura/clientes/{id}/estado — última optimización cerrada de cada servicio de
 * Ads, lo que está en espera (con motivo y fecha) y los pedidos abiertos a otros equipos.
 * No es un seguimiento de lo que se hace en el momento ni incluye cifras ni datos de contacto.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rechazo = rechazarSinLlave(req);
  if (rechazo) return rechazo;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false, error: "Id de cliente inválido." }, { status: 400 });
  try {
    const estado = await obtenerEstadoCliente(id);
    if (!estado) return NextResponse.json({ ok: false, error: "Cliente no encontrado." }, { status: 404 });
    return NextResponse.json({ ok: true, estado }, { headers: SIN_CACHE });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Error" }, { status: 500 });
  }
}
