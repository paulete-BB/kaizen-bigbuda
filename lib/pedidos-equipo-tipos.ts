// Tipos y redacción de los pedidos a otros equipos, sin dependencias de
// servidor — los usan tanto el backend como el panel de la ficha.

export const TIPOS_PEDIDO = ["acceso_wordpress", "codigos_analytics", "conexion_ads", "cambio_pagina", "otro"] as const;
export type TipoPedido = (typeof TIPOS_PEDIDO)[number];
export type EstadoPedido = "borrador" | "esperando" | "recibido" | "verificado" | "cancelado";

export const TIPO_PEDIDO_LABEL: Record<TipoPedido, string> = {
  acceso_wordpress: "Acceso al WordPress",
  codigos_analytics: "Códigos de Analytics / Search Console",
  conexion_ads: "Conectar Google Ads o Meta",
  cambio_pagina: "Cambio en una página (banner, popup)",
  otro: "Otro pedido",
};

/** Qué se pide, en una frase, para el mensaje del canal. */
const QUE_NECESITO: Record<TipoPedido, string> = {
  acceso_wordpress: "acceso al WordPress del sitio para instalar o configurar algo",
  codigos_analytics: "que instalen en el sitio los códigos de Google Analytics y Search Console, y que avisen a Paulete cuando estén, para verificarlo en la plataforma",
  conexion_ads: "que conecten la cuenta de Google Ads o Meta al sitio (códigos o vinculación), y que avisen a Paulete cuando estén, para verificarlo en la plataforma",
  cambio_pagina: "un cambio en una página del sitio (banner, popup u otro)",
  otro: "ayuda de otro equipo",
};

/** Mensaje en el formato del canal #ias-interaccion: de quién · cliente · qué hará · qué necesita · evidencia. Nunca claves, montos ni datos personales. */
export function redactarMensajePedido(o: { clienteNombre: string; tipo: TipoPedido; detalle: string; fichaUrl: string | null }): string {
  const detalle = o.detalle.trim();
  return [
    "**Soy la IA de Paulete (Kaizen de Paulete)**",
    o.clienteNombre,
    "Paulete va a verificar el resultado en la plataforma apenas esté listo",
    `necesita: ${QUE_NECESITO[o.tipo]}${detalle ? `. ${detalle}` : ""}`,
    `evidencia: ${o.fichaUrl ?? "ficha del cliente en Kaizen"}`,
  ].join(" · ");
}
