-- Pedidos a otros equipos (accesos, códigos de Analytics/Search Console, conexión
-- de Ads, cambios en el sitio). Se redactan en Kaizen, la persona aprueba el
-- mensaje y se publica en el canal de ClickUp de las IAs. Aditiva.
create table if not exists pedidos_equipo (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  tipo text not null check (tipo in ('acceso_wordpress', 'codigos_analytics', 'conexion_ads', 'cambio_pagina', 'otro')),
  detalle text not null default '',
  mensaje text not null,
  estado text not null default 'borrador' check (estado in ('borrador', 'esperando', 'recibido', 'verificado', 'cancelado')),
  enviado_en timestamptz,
  clickup_message_id text,
  recibido_en timestamptz,
  verificado_en timestamptz,
  verificacion_nota text,
  creado_por uuid references users(id),
  creado_en timestamptz not null default now()
);
create index if not exists pedidos_equipo_client_idx on pedidos_equipo (client_id, creado_en desc);
