"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PedidoEquipo } from "@/lib/data/pedidos-equipo";
import {
  cancelarPedidoEquipo,
  cerrarPedidoEquipo,
  crearPedidoEquipo,
  enviarPedidoEquipo,
  marcarPedidoRecibido,
  verificarPedidoEquipo,
} from "@/lib/data/pedidos-equipo-actions";
import { TIPOS_PEDIDO, TIPO_PEDIDO_LABEL, type EstadoPedido, type TipoPedido } from "@/lib/pedidos-equipo-tipos";
import { fmtFecha } from "@/lib/dates";

const ESTADO_LABEL: Record<EstadoPedido, string> = {
  borrador: "Borrador",
  esperando: "Esperando",
  recibido: "Recibido",
  verificado: "Verificado",
  cancelado: "Cancelado",
};
const ESTADO_COLOR: Record<EstadoPedido, { fg: string; bg: string }> = {
  borrador: { fg: "var(--color-muted)", bg: "var(--color-border-soft)" },
  esperando: { fg: "var(--color-warning)", bg: "var(--color-warning-bg)" },
  recibido: { fg: "var(--color-accent)", bg: "var(--color-accent-soft)" },
  verificado: { fg: "var(--color-success)", bg: "var(--color-success-bg)" },
  cancelado: { fg: "var(--color-muted-2)", bg: "var(--color-border-soft)" },
};
const VERIFICABLES: TipoPedido[] = ["codigos_analytics", "conexion_ads"];

export function PedidosEquipoPanel({ clientId, pedidos }: { clientId: string; pedidos: PedidoEquipo[] | null }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState<TipoPedido>("codigos_analytics");
  const [detalle, setDetalle] = useState("");
  const [mensajes, setMensajes] = useState<Record<string, string>>({});
  const [pendiente, setPendiente] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ejecutar(clave: string, fn: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    setPendiente(clave);
    try {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "No se pudo completar la acción.");
      else router.refresh();
    } finally {
      setPendiente(null);
    }
  }

  function fd(extra: Record<string, string>) {
    const f = new FormData();
    f.set("clientId", clientId);
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    return f;
  }

  const boton = "rounded-lg border border-border bg-surface px-2.5 py-1.5 font-sans text-[11.5px] font-semibold text-ink disabled:opacity-60";

  return (
    <div className="rounded-[14px] border border-border bg-surface p-[18px]">
      <div className="mb-3 flex items-baseline justify-between">
        <div className="text-[12px] font-bold uppercase text-faint [letter-spacing:.04em]">Pedidos a otros equipos</div>
        {pedidos !== null && (
          <button onClick={() => setAbierto((v) => !v)} className="border-none bg-transparent font-sans text-[12px] font-semibold text-accent">
            {abierto ? "Cancelar" : "+ Nuevo pedido"}
          </button>
        )}
      </div>

      {pedidos === null && <div className="text-[12px] text-muted-2">Esta sección todavía no está disponible (falta aplicar una actualización de la base de datos).</div>}

      {abierto && (
        <div className="mb-3 flex flex-col gap-2.5 rounded-[10px] border border-border-soft bg-canvas p-3">
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoPedido)} className="rounded-lg border border-border bg-surface px-2.5 py-2 text-[12.5px] text-ink">
            {TIPOS_PEDIDO.map((t) => (
              <option key={t} value={t}>
                {TIPO_PEDIDO_LABEL[t]}
              </option>
            ))}
          </select>
          <textarea
            value={detalle}
            onChange={(e) => setDetalle(e.target.value)}
            placeholder="Detalle (opcional). Sin claves, montos ni datos personales."
            rows={2}
            className="rounded-lg border border-border bg-surface px-2.5 py-2 text-[12.5px] text-ink"
          />
          <div>
            <button
              disabled={pendiente === "nuevo"}
              onClick={() =>
                ejecutar("nuevo", async () => {
                  const res = await crearPedidoEquipo(fd({ tipo, detalle }));
                  if (res.ok) {
                    setDetalle("");
                    setAbierto(false);
                  }
                  return res;
                })
              }
              className="rounded-lg border-none bg-accent px-3 py-2 font-sans text-[12px] font-semibold text-white disabled:opacity-60"
            >
              {pendiente === "nuevo" ? "Creando…" : "Preparar mensaje"}
            </button>
          </div>
        </div>
      )}

      {error && <div className="mb-2 text-[12px] text-danger">{error}</div>}

      {pedidos !== null && pedidos.length === 0 && !abierto && <div className="text-[12px] text-muted-2">Sin pedidos abiertos.</div>}

      <div className="flex flex-col gap-2.5">
        {(pedidos ?? []).map((p) => {
          const color = ESTADO_COLOR[p.estado];
          return (
            <div key={p.id} className="rounded-[10px] border border-border-soft p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold">{TIPO_PEDIDO_LABEL[p.tipo]}</span>
                <span className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold" style={{ color: color.fg, background: color.bg }}>
                  {ESTADO_LABEL[p.estado]}
                </span>
              </div>
              {p.estado === "borrador" ? (
                <>
                  <div className="mt-2 text-[11px] text-muted-2">Revisa el mensaje. Se publica en #ias-interaccion solo cuando lo apruebes.</div>
                  <textarea
                    value={mensajes[p.id] ?? p.mensaje}
                    onChange={(e) => setMensajes((m) => ({ ...m, [p.id]: e.target.value }))}
                    rows={4}
                    className="mt-1.5 w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-[12px] text-ink"
                  />
                  <div className="mt-2 flex gap-2">
                    <button
                      disabled={pendiente === p.id}
                      onClick={() => ejecutar(p.id, () => enviarPedidoEquipo(fd({ id: p.id, mensaje: mensajes[p.id] ?? p.mensaje })))}
                      className="rounded-lg border-none bg-accent px-3 py-1.5 font-sans text-[12px] font-semibold text-white disabled:opacity-60"
                    >
                      {pendiente === p.id ? "Publicando…" : "Aprobar y publicar"}
                    </button>
                    <button disabled={pendiente === p.id} onClick={() => ejecutar(p.id, () => cancelarPedidoEquipo(fd({ id: p.id })))} className={boton}>
                      Descartar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-1.5 text-[11.5px] text-muted">
                    {p.enviadoEn ? `Publicado el ${fmtFecha(p.enviadoEn)}` : ""}
                    {p.recibidoEn ? ` · recibido el ${fmtFecha(p.recibidoEn)}` : ""}
                    {p.verificadoEn ? ` · cerrado el ${fmtFecha(p.verificadoEn)}` : ""}
                  </div>
                  {p.verificacionNota && <div className="mt-1 text-[11.5px] text-muted-2">{p.verificacionNota}</div>}
                  {(p.estado === "esperando" || p.estado === "recibido") && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {p.estado === "esperando" && (
                        <button disabled={pendiente === p.id} onClick={() => ejecutar(p.id, () => marcarPedidoRecibido(fd({ id: p.id })))} className={boton}>
                          Ya lo hicieron
                        </button>
                      )}
                      {VERIFICABLES.includes(p.tipo) ? (
                        <button disabled={pendiente === p.id} onClick={() => ejecutar(p.id, () => verificarPedidoEquipo(fd({ id: p.id })))} className={boton}>
                          {pendiente === p.id ? "Verificando…" : "Verificar en la plataforma"}
                        </button>
                      ) : (
                        <button disabled={pendiente === p.id} onClick={() => ejecutar(p.id, () => cerrarPedidoEquipo(fd({ id: p.id })))} className={boton}>
                          Cerrar pedido
                        </button>
                      )}
                      <button disabled={pendiente === p.id} onClick={() => ejecutar(p.id, () => cancelarPedidoEquipo(fd({ id: p.id })))} className={boton}>
                        Cancelar
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
