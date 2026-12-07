import { clickupFetch } from "@/lib/clickup/client";
import { getSettings } from "@/lib/data/settings";

/** Canal de ClickUp donde se comunican las IAs del equipo (#ias-interaccion). Se puede cambiar con la variable `CLICKUP_CANAL_IAS_ID`. */
const CANAL_IAS_ID_DEFAULT = "8cmecjz-40874";

export type ResultadoChat = { ok: true; messageId: string | null } | { ok: false; error: string };

/** Publica un mensaje en el canal de las IAs (API v3 de chat de ClickUp). Nunca lanza: devuelve el error para mostrarlo. */
export async function publicarEnCanalIAs(contenido: string): Promise<ResultadoChat> {
  return publicarEnCanal(process.env.CLICKUP_CANAL_IAS_ID?.trim() || CANAL_IAS_ID_DEFAULT, contenido);
}

/** DM de Paulete consigo misma (recordatorios). Se puede cambiar con `CLICKUP_DM_PAULETE_ID`. */
const DM_PAULETE_DEFAULT = "8cmecjz-5994";
export async function publicarEnDmPaulete(contenido: string): Promise<ResultadoChat> {
  return publicarEnCanal(process.env.CLICKUP_DM_PAULETE_ID?.trim() || DM_PAULETE_DEFAULT, contenido);
}

/**
 * Destino del resumen diario de la cartera (hoy el DM de Paulete, para probar).
 * Para cambiarlo a otra persona: `CLICKUP_DM_RESUMEN_ID` con el id de ese chat.
 */
export async function publicarEnDmResumen(contenido: string): Promise<ResultadoChat> {
  return publicarEnCanal(process.env.CLICKUP_DM_RESUMEN_ID?.trim() || process.env.CLICKUP_DM_PAULETE_ID?.trim() || DM_PAULETE_DEFAULT, contenido);
}

async function publicarEnCanal(canal: string, contenido: string): Promise<ResultadoChat> {
  try {
    const settings = await getSettings();
    const workspaceId = settings.clickupWorkspaceId;
    if (!workspaceId) return { ok: false, error: "Falta el workspace de ClickUp en Ajustes." };
    const res = await clickupFetch(`https://api.clickup.com/api/v3/workspaces/${workspaceId}/chat/channels/${canal}/messages`, {
      method: "POST",
      body: JSON.stringify({ type: "message", content: contenido }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; data?: { id?: string } };
    return { ok: true, messageId: data.id ?? data.data?.id ?? null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo publicar en ClickUp." };
  }
}
