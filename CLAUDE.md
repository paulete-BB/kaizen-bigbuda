# BRIEF DE PROYECTO — Kaizen Bigbuda

**Para:** Claude Code
**Rol esperado:** Ingeniero full-stack senior + arquitecto de procesos
**Fecha:** Julio 2026
**Nombre del producto:** Kaizen Bigbuda — plataforma interna de mejora continua del área de Marketing (usar este nombre en repo, base de datos, UI y documentación)
**Versión:** 1.4 — agrega 3.15: pestaña "Resultados" (dashboard en vivo con overlay de optimizaciones, Fase 3). v1.3 — nombre oficial del producto: Kaizen Bigbuda. v1.2 — agrega integración de datos GSC/GA4/Meta con pre-llenado de informes y pacing automático (3.14); v1.1 incluyó onboarding, pacing, checklists, feriados/ausencias, aprobaciones, offboarding y retrospectiva

---

## Estado actual

**Construido (Fase 1 casi cerrada):**

- Modelo de datos: `supabase/migrations/0001`-`0005` cubren lo necesario
  para Fase 1 (§4.2 aplicado a clients/services/discounts/optimizations/
  checklists/budgets/approvals/holidays/absences/reschedules/settings, con
  vistas `services_view`/`discounts_view`); `0006_data_model_completo_4_2.sql`
  agrega el resto del modelo de §4.2 completo — `metric_snapshots` (§3.14),
  `reports` (§3.4), `prompts`/`prompt_versions` (§3.6, con búsqueda
  full-text en español) y `retro_reports` (§3.13); `0007_meetings.sql`
  agrega la tabla de reuniones (fuera del brief original, ver más abajo).
- Auth propia por email con roles `admin`/`miembro` (bcrypt + cookie de
  sesión firmada) — `lib/auth/`.
- Motor de scheduling puro (`lib/scheduling/`, 21 tests vitest en verde):
  reglas A (viernes SEO, máx. 2/viernes, estable mes a mes), B (cada
  servicio de Ads en su propio día de la semana, lunes a viernes, sin
  hora fija — reparto automático parejo, bucket-fill estable, igual
  criterio que A; Meta/Google como ítems separados) y D (reprogramación
  por feriado, detección de conflicto por ausencia).
- 6 pantallas conectadas a datos reales (sin mocks): Dashboard, Calendario
  (drag & drop), Clientes, ficha de Cliente, BloqueMiercoles, RegistroSEO,
  Bitácora. Sidebar y tokens de diseño (`app/globals.css`, tema Kaizen
  Bigbuda: canvas/ink/accent dorado/colores por servicio).
- **Alta de cliente + onboarding gating** (§3.8, adelantado desde Fase 2):
  el formulario de alta (`NuevoClienteDrawer`) crea el cliente y sus
  servicios iniciales sin programar ninguna optimización; el checklist de
  onboarding se instancia solo al abrir la ficha (perezoso). Al marcar
  completo el último ítem bloqueante, `activarPrimeraOptimizacionSiCorresponde`
  (`lib/data/onboarding-actions.ts`) dispara el motor de scheduling real
  (asigna viernes ordinal para SEO o el próximo miércoles para Ads) e
  inserta la primera optimización — verificado con Playwright de punta a
  punta contra Postgres local.
- **Reuniones con cliente** (fuera del alcance del brief original,
  agregado a pedido): tabla `meetings`, se agendan desde la ficha del
  cliente, aparecen como chip en el calendario mensual junto a las
  optimizaciones, y tienen su propia página (`/reuniones/[id]`) para dejar
  notas de lo conversado y marcarlas como realizadas.
- **CRUD completo de clientes/servicios/descuentos (§3.1) — Fase 1
  cerrada.** `editarCliente` (datos de contacto), `agregarServicio`
  (activar un servicio nuevo en un cliente existente — corrige de paso
  que `instanciarOnboarding` solo revisaba una vez por cliente, no por
  plantilla, así que un servicio agregado después nunca recibía su
  checklist), `pausarServicio`/`reactivarServicio` (soft-delete: se
  prefirió sobre borrado duro por la auditoría de §4.3 — un servicio
  pausado sigue visible en la ficha, antes desaparecía sin poder
  reactivarlo), y `eliminarDescuento` (borrado real, distinto de
  "terminar antes de tiempo"). **Control de acceso por rol**: finalizar
  un cliente, terminar un descuento antes de tiempo y eliminar un
  descuento ahora exigen `rol = admin` (antes cualquier `miembro`
  autenticado podía hacerlo) — las acciones devuelven `{ok:false,error}`
  y la UI muestra el motivo en vez de fallar en silencio. Verificado con
  Playwright logueado como admin y como miembro.

**Supabase real + deploy en vivo:** el esquema completo (migraciones
`0001`-`0007`) y el seed de datos de prueba están aplicados contra el
proyecto real (`guibqxslwpcpkvjwzrbi.supabase.co`) vía la Management API
de Supabase (Postgres directo y el pooler transaction están bloqueados
por la política de red saliente de *este entorno de desarrollo*, no de
Supabase ni de producción). La contraseña de la base se reseteó a una
puramente alfanumérica (también vía Management API) porque los caracteres
especiales originales rompían el parseo del connection string en más de
una plataforma. **La app está desplegada y funcionando en Vercel**
(proyecto `kaizen-bigbuda`), con `DATABASE_URL` apuntando al pooler
transaction (`aws-1-us-west-2.pooler.supabase.com:6543`, con
`prepare:false` en `lib/db.ts` porque ese modo de pooler no soporta
prepared statements entre transacciones) y un `AUTH_SECRET` propio de
producción (distinto al de desarrollo local) — login verificado en vivo.
**`main` mergeado con `claude/verify-supabase-connection-k8b430` (a
pedido explícito del usuario, para poder probar en vivo el flujo de
conexión de Google que requiere un login real)** — hasta ese momento
`main` había quedado desincronizado a propósito mientras se
desarrollaba el CRUD, el control de acceso por rol, ClickUp Fase 2 y el
generador de informes; ahora el deploy en vivo de Vercel refleja todo
eso. De acá en adelante, seguir desarrollando sobre esta misma rama y
mergeando a `main` cuando se pida, como hasta ahora — no se volvió a un
esquema de ramas separadas por defecto.

**Fase 1 funcionalmente cerrada.** Empezada Fase 2:

- **Panel de configuración** (`/ajustes`, nuevo ítem real en el Sidebar
  — antes era un placeholder sin `href`): edita la fila única de
  `settings` — workspace/lista default de ClickUp, días de alerta
  (descuento/servicio por vencer, aprobación sin respuesta, onboarding
  estancado) y umbral de pacing. Solo lectura para `miembro` (guardar
  exige `rol = admin`, mismo patrón que el resto del control de acceso).
  `services_view`/`discounts_view` (§4.2, migración 0001) ya leían estos
  umbrales dinámicamente desde `settings` para calcular "por_vencer"; lo
  que faltaba era la UI para poder cambiarlos sin ir a la base a mano.
  Nota: los umbrales hardcodeados en JS de `ServiciosPanel`/`DescuentosPanel`
  (45 y 20 días) todavía no leen de `settings` — quedan como deuda técnica
  si se quiere que la UI refleje el valor configurado en vivo.
- **Creación de presupuesto (§3.9) desde el bloque de miércoles**: cerrado
  el hueco de `guardarAvanceBloque` — antes solo hacía `update` sobre una
  fila de `budgets` existente, así que un servicio de ads sin presupuesto
  cargado para ese mes nunca podía registrar pacing (el gasto se guardaba
  pero el cálculo se descartaba en silencio). Ahora `BloqueCard` tiene un
  campo "Presupuesto mensual acordado" junto al de gasto, y la action hace
  `insert ... on conflict (service_id, mes, anio) do update` — crea la fila
  si no existe o actualiza la existente (mismo pacing/alerta de siempre,
  umbral ±15 desde `settings`). Verificado con Playwright contra Postgres
  local: un servicio (Provetec Mining · Google Ads, agosto sin fila de
  `budgets`) pasó de "—" a pacing calculado tras guardar, y una segunda
  edición del mismo mes actualizó la fila en vez de duplicarla.
- **Bitácora real en ClickUp (§3.3)** — `lib/clickup/client.ts` reemplaza
  el stub. Se conectó contra el workspace real de Bigbuda ("Bigbuda Inc",
  token de API personal en `CLICKUP_API_TOKEN`) y se descubrió que la
  estructura real no es "un Doc por cliente" como asumía el modelo
  original: existe un único Doc compartido "Bitácoras de Clientes" con
  una página por cliente, mantenida a mano por el equipo (ficha de
  accesos, objetivos, reuniones). Para no arriesgar pisar ese contenido,
  cada cliente recibe una página *dedicada* solo para lo que escribe la
  app (`{cliente} · Bitácora Kaizen`), creada perezosamente en la primera
  escritura y cacheada en el nuevo `clients.clickup_bitacora_page_id`
  (migración `0008_clickup_bitacora.sql`); el Doc compartido se configura
  una vez en `settings.clickup_bitacora_doc_id` (editable desde /ajustes,
  ya no dice "todavía no se conecta"). Las escrituras usan
  `content_edit_mode: "append"` de la API v3 (server-side, sin
  read-modify-write). Se confirmó empíricamente que la API de ClickUp
  devuelve 500 intermitentes incluso en lecturas simples, así que
  `clickupFetch` reintenta con backoff (§4.3) antes de degradar a
  `pendiente_sync`, igual que pedía el stub original. Corregido de paso
  un bug real: `registrarBitacora` en `cliente-actions.ts` pasaba
  `clienteNombre: ""` siempre (nunca el nombre real) — ahora resuelve el
  cliente por `clientId` dentro del cliente de ClickUp. Verificado de
  punta a punta (Postgres local + API real de ClickUp): creación de
  página nueva, reutilización por nombre, caché del id, y append
  correcto — sin tocar nunca la ficha manual del cliente. Falta: tareas
  del calendario y webhooks de ClickUp (§3.5) siguen sin implementar; no
  existe todavía el job de reintento de entradas `pendiente_sync`.
- **Tareas/bloques de calendario en ClickUp (§3.5)** — `syncOptimizationTaskToClickUp`
  en `lib/clickup/client.ts`. Otra vez la estructura real no coincidía con
  el modelo original: no hay una sola lista global "Operaciones" por
  cliente (`clients.clickup_list_id`, §4.2, nunca se pobló) sino una
  carpeta por línea de servicio ("SEO + IA" / "Marketing (Ads)") con una
  lista ya existente y en uso por cliente — un cliente con SEO y Ads tiene
  dos listas distintas. Se resuelve por *servicio* (no por cliente):
  busca la lista del cliente dentro de la carpeta que corresponda al tipo
  de servicio y la cachea en el nuevo `services.clickup_list_id`
  (migración `0009_clickup_tasks.sql`); si no encuentra una lista con el
  nombre exacto del cliente (cliente nuevo sin lista en ClickUp todavía),
  cae a `settings.clickup_default_list_id` sin cachear ese fallback (para
  no perder la oportunidad de enganchar la lista real si se crea después).
  Los IDs de ambas carpetas quedan seedeados en `settings` (confirmados
  vía API, igual que el Doc de bitácoras). Tarea con `name`, `due_date`/
  `start_date` (mediodía Chile para SEO, 16:00 para Ads — conversión de
  tz vía Intl, no offset fijo, para no asumir reglas de DST que puedan
  cambiar), `tags` (`optimizacion`, `seo`|`ads`, nombre del cliente),
  `assignees` (mapeado desde el nuevo `users.clickup_user_id`, poblado en
  la misma migración para los dos usuarios reales cuyo email coincide
  exacto con ClickUp — Andrés queda sin mapear a propósito, su email no
  coincide y no se quiso adivinar) y descripción con link a la ficha del
  cliente (`NEXT_PUBLIC_APP_URL`, opcional). Si la optimización ya tiene
  `clickup_task_id` actualiza esa tarea en vez de crear una duplicada —
  enganchado en la creación de la primera optimización (onboarding), la
  optimización siguiente al guardar el registro SEO, y el drag & drop del
  calendario (`reasignarViernesSeo`, que ahora también actualiza la fecha
  de la tarea). Verificado de punta a punta contra Postgres local + API
  real: creación, reprogramación (actualiza la misma tarea, no duplica) y
  lectura de vuelta de los campos (nombre, fecha, tags, assignee) desde
  ClickUp. Falta: no se actualiza/cierra la tarea al marcar la
  optimización como `realizada` (cada lista tiene nombres de estado
  propios, no un "closed" universal — se dejó para un fast-follow),
  generación semanal real de las optimizaciones de Ads en producción
  (hoy solo existe en `scripts/seed.ts`, no como server action), y
  reprogramación automática por feriado/ausencia (regla D) tampoco existe
  persistida en producción — son gaps preexistentes, no de esta ronda.

- **Webhook `taskStatusUpdated` de ClickUp (§3.5, sincronización
  bidireccional)** — `app/api/clickup/webhook/route.ts` +
  `lib/clickup/webhook.ts`. Verifica la firma real de ClickUp (header
  `X-Signature`, HMAC-SHA256 en hex sobre el body crudo, confirmado contra
  la documentación oficial — no asumido) con el secret que devuelve la API
  al crear el webhook, guardado en `settings.clickup_webhook_secret`
  (migración `0010_clickup_webhook.sql`; `registrarWebhookClickUp` en
  `lib/clickup/client.ts` hace el registro una sola vez a mano, pendiente
  de correr hasta que este código esté desplegado y el endpoint sea
  alcanzable — ClickUp no acepta un endpoint que no responde). Al recibir
  el evento, re-consulta la tarea en ClickUp en vez de confiar en el body
  del webhook, porque el único indicador realmente terminal es
  `status.type === "closed"` (confirmado contra listas reales del
  workspace: "done" se usa también para estados no terminales como
  "rechazado" o "en pausa", no alcanza como señal). No marca la
  optimización como `realizada` sola —eso requiere el registro real con
  resumen/hallazgos, que además dispara bitácora y siguiente
  optimización—; guarda `optimizations.clickup_completada_en` y una nueva
  categoría de alerta en el dashboard ("Completada en ClickUp, falta
  registrar") para que el equipo no se olvide de pasar por el registro.
  **Bug real encontrado y corregido en el camino:** `proxy.ts` (el
  middleware de sesión) interceptaba *todas* las rutas salvo `/login`,
  incluyendo `/api/clickup/webhook` — cualquier entrega real de ClickUp
  (sin cookie de sesión, obviamente) habría rebotado con un 307 a `/login`
  en vez de llegar al handler; nunca se habría notado sin probar con un
  servidor real corriendo y una petición HTTP de verdad en vez de invocar
  la función directamente. Agregado `SKIP_SESSION_AUTH_PATHS` para las
  rutas que se autentican con su propio mecanismo en vez de cookie.
  Verificado de punta a punta contra Postgres local + `next dev` real +
  una tarea real de ClickUp: firma válida/inválida/ausente, tarea
  cerrada/reabierta, tarea no asociada a ninguna optimización, y evento
  distinto de `taskStatusUpdated` — los siete casos con el resultado
  esperado.

- **Job de reintento de `pendiente_sync` (§4.3)** — `lib/clickup/retry.ts`
  + `app/api/cron/reintentar-sync/route.ts`, invocado por el cron de
  Vercel (`vercel.json`). `clickupFetch` ya reintenta con backoff dentro de
  una misma llamada (§4.3); esto cubre lo que sigue fallando después de
  esos reintentos (token vencido, permisos, folder/lista borrada, etc.),
  recorriendo hasta 20 filas de `log_entries` y 20 de `optimizations` con
  `sync_status != 'ok'` y reintentando cada una con las mismas funciones de
  sync que usa el flujo normal — ambas rutas ya eran idempotentes de por sí
  (`syncOptimizationTaskToClickUp` actualiza por `clickup_task_id` si ya
  existe; una entrada que llega a `ok` nunca se vuelve a tocar), así que el
  job no necesitó lógica de lock ni de deduplicación propia. Autenticación
  con `Authorization: Bearer $CRON_SECRET` (convención real de Vercel:
  agrega ese header solo si el env var `CRON_SECRET` existe en el
  proyecto — confirmado contra la documentación oficial). Cron en
  `vercel.json` a una vez al día (`0 12 * * *`, ~08:00 Chile) a propósito:
  el plan Hobby de Vercel solo permite cron una vez al día —si el proyecto
  está en un plan superior, se puede ajustar a algo más frecuente.
  **Mismo bug de `proxy.ts` que el webhook, encontrado de nuevo probando
  con petición HTTP real:** sin agregar `/api/cron` a
  `SKIP_SESSION_AUTH_PATHS`, el cron de Vercel (que tampoco manda cookie de
  sesión) habría rebotado a `/login` igual que hubiera pasado con el
  webhook. **Otro bug real encontrado en el camino:** `creado_en` de
  `log_entries` es `timestamptz`, no `date` —a diferencia de columnas
  `date` como `fecha_programada`, que `lib/db.ts` ya parsea como string—,
  así que llegaba como objeto `Date` de JS y `.slice(0, 10)` explotaba;
  resuelto casteando en la query (`creado_en::date`) en vez de parsear el
  `Date` a mano. Verificado de punta a punta contra Postgres local +
  `next dev` real + ClickUp real: auth ausente/incorrecta/correcta, una
  fila `pendiente_sync` de cada tabla se sincroniza y pasa a `ok` (tarea
  nueva creada en ClickUp, página nueva en el Doc real de bitácoras), las
  filas ya `ok` quedan intactas, y una segunda corrida no reintenta nada
  (confirma que es idempotente). Al descubrir que la página de bitácora de
  prueba se creó en el Doc compartido real "Bitácoras de Clientes" (los
  IDs de workspace/doc vienen seedeados por la migración 0008, incluso en
  una base de datos de prueba recién migrada), se confirmó y usó
  `DELETE /workspaces/{id}/docs/{id}/pages/{id}` (API v3) para borrarla sin
  dejar rastro — no está documentado en la guía pública de Docs, pero
  funciona (204) y la página desaparece del listado.

**Fase 3 iniciada — Generador de informes (§3.4), formato SEO-AEO-GEO:**

- **Plantilla visual real, no reconstruida desde el brief.** El usuario
  subió las plantillas ya diseñadas (`Informe SEO-AEO-GEO.dc.html` /
  `Informe Marketing.dc.html`, formato de deck de Claude Design con
  `<x-dc>`/`<x-import>` + `deck-stage.js`/`support.js`) junto con los dos
  PDF de referencia del brief original. No se usa el runtime de esos
  archivos (es la maquinaria del editor visual, no algo para producción);
  se tomó la plantilla como especificación exacta de tipografía, color,
  espaciado y estructura de cada slide, y se transcribió a HTML propio
  (`lib/informes/slides-seo.ts`), incluyendo los 13 slides reales del
  formato completo (Portada, En una frase, Nuestro enfoque, Punto de
  partida, Lo que dejamos funcionando, 2 slides de Detalle, Resultados en
  números, Tráfico desde IA y Antes/Después —ambas opcionales—, Impacto
  proyectado, Hoja de ruta, Garantías) y los logos reales (`public/informes/`).
- **HTML crudo, no JSX con objetos de estilo** (`lib/informes/render.ts`):
  cada slide tiene decenas de propiedades de estilo inline por elemento;
  convertir cada una a un objeto de estilo React solo agrega superficie
  de error de transcripción sin beneficio, porque el contenido no es HTML
  arbitrario de terceros, es la plantilla fija del sistema. Todo texto que
  entra desde el editor pasa por `esc()` antes de interpolarse (o
  `boldAccent()`, que escapa primero y solo después habilita `**negrita**`
  con acento dorado — mismo tratamiento visual que "En una frase" y "El
  insight del mes" de la plantilla real).
- **Export a PDF: imprimir desde el navegador, no Playwright server-side.**
  Se evaluó explícitamente la alternativa (Playwright/Puppeteer +
  `@sparticuz/chromium(-min)` para correr Chromium headless en una función
  serverless de Vercel) y se descartó: ese paquete está documentado para
  runtimes de AWS Lambda, no para Vercel — funcionaría por la superposición
  real entre ambos, pero no es el caso de uso oficialmente soportado y no
  se puede verificar contra un deploy real desde este entorno. La ruta
  `/informes/[id]/imprimir` (`app/informes/[id]/imprimir/page.tsx`) renderiza
  el deck completo a tamaño real con CSS de impresión (`@page` 1920×1080,
  salto de página por slide) — el equipo exporta con Ctrl/Cmd+P → Guardar
  como PDF, mismo motor de renderizado, cero infraestructura nueva.
- **`contenido_json` (tabla `reports`, ya existente desde la migración
  0006 — no hizo falta ninguna migración nueva) guarda solo lo específico
  del informe** (`lib/informes/tipos.ts`): nombre del cliente, contacto,
  sitio web y período se leen en vivo desde `clients`/`reports` al
  renderizar, nunca se duplican en el JSON, para que un cambio de contacto
  no deje informes viejos con datos obsoletos. La sección "Garantías"
  (SEO) y el bloque de garantías del "Cierre" (Ads) son boilerplate fijo
  del sistema (§3.4: "casi nunca cambia entre informes") y no viven en el
  JSON — están hardcodeados en el componente de slide.
- **Pre-llenado real (no solo maquetado) para el formato de campañas**
  (`lib/data/informes-actions.ts`, aplica al crear un borrador nuevo, no al
  duplicar): "Inversión del mes" se pre-llena desde `budgets` si existe
  fila para ese servicio/período (§3.9 ya la calculaba; acá solo se
  reutiliza en vez de volver a pedir el dato a mano), y "¿Qué mejoramos?"
  se pre-llena con los resúmenes de `optimizations.resumen` del período
  (texto crudo — el equipo condensa, tal como pide el brief). El pre-llenado
  real desde GSC/GA4/Meta (§3.14) sigue pendiente y reemplazará estos
  valores por defecto más adelante, no la forma del dato.
- **Editor por secciones con autoguardado** (`components/informes/InformeEditorSeo.tsx`):
  todo el `contenido_json` vive en un solo estado de React; cada sección es
  un `<details>` con sus propios campos, un editor de listas genérico
  (`ListaEditable`) cubre todos los arrays de objetos (decisiones,
  métricas, pasos, filas de tabla) y uno aparte (`ListaTextosEditable`)
  los arrays de strings simples (bullets) — mezclarlos fue el primer
  intento y no compila limpio: no tiene sentido "spreadear" un string como
  si fuera un objeto. Autoguardado con debounce de 1s llamando al mismo
  server action que usa el guardado manual. La vista previa
  (`InformeDeckPreview`) reusa el mismo `renderSlidesSeo` que consume la
  ruta de impresión, escalado con `transform:scale()` — no hay una segunda
  plantilla que se pueda desincronizar de la real.
- **Bug real encontrado probando con Postgres real (no solo tipos):**
  `sql\`insert ... values (${JSON.stringify(contenido)})\`` sobre una
  columna `jsonb` queda doblemente serializado — `postgres.js` ya
  serializa el valor para columnas `jsonb`, así que pre-stringificarlo a
  mano guarda un *string* que contiene el JSON, no un objeto (`jsonb_typeof`
  devolvía `string`, no `object`; `contenido.detalles` llegaba `undefined`
  al leer de vuelta). Corregido usando `sql.json(contenido)`, la forma
  correcta de la librería para este caso.
- **Otro bug real, esta vez de integración entre páginas:** el primer test
  end-to-end abría la vista de impresión en una pestaña nueva del mismo
  browser (`browser.newPage()`) y fallaba porque cada `newPage()` de
  Playwright crea un contexto aislado sin la cookie de sesión de la
  pestaña anterior — nunca se habría notado navegando manualmente en el
  mismo tab. Corregido reusando la misma página en la prueba (no es un bug
  de la app, era un bug del test, pero documentarlo evita que alguien lo
  repita).
- Verificado de punta a punta con Postgres local + `next dev` real +
  Playwright (Chromium headless) contra un cliente de prueba: crear
  borrador, editar texto con `**negrita**` y verlo reflejado en la vista
  previa en vivo, activar/desactivar las dos slides opcionales (13/13
  slides con ambas activas, 11/13 con ambas desactivadas), abrir la vista
  de impresión con las slides correctas, y registrar el envío (dispara
  bitácora real en ClickUp — la página de prueba se creó en el Doc
  compartido real y se borró igual que en la ronda anterior).
- **Formato Ads reducido (6 slides)** — usuario subió la plantilla real
  también para este formato (`Informe Marketing.dc.html`, idéntica byte a
  byte a la ya usada para definir `InformeMarketingContenido`, así que no
  hizo falta rehacer el modelo de contenido). `lib/informes/slides-marketing.ts`
  transcribe los 6 slides (Portada, 01 · ¿Cómo vamos?·cifras, 01 ·
  Inversión del mes, 02 · ¿Qué mejoramos?, 03 · ¿Qué proyectamos?, Cierre)
  con el mismo patrón que el formato SEO — HTML crudo, mismos tokens de
  diseño. `InformeEditorMarketing.tsx` reusa `ListaEditable`,
  `InformeDeckPreview` y las mismas server actions de guardado/envío sin
  ningún cambio; solo cambió el shape de campos. La barra de pacing de
  "Inversión del mes" (ancho del gasto ejecutado + marcador de "día X ·
  Y% del mes") se calcula parseando el número de los campos de texto
  libre (`parsePct` en `slides-marketing.ts`) — los campos siguen siendo
  texto libre como en el resto del sistema (§3.14 los reemplazará después
  por datos reales), esto solo lee el número para dimensionar la barra.
  Verificado de punta a punta contra Postgres local + `next dev` real +
  ClickUp real, con un cliente Meta Ads de prueba: el pre-llenado real
  desde `budgets` y desde `optimizations.resumen` funcionó en ambas ramas
  (mes en curso y mes cerrado, cubiertas por los dos informes de prueba
  de esta ronda y la anterior), las 6 slides se renderizan correctas en
  la vista de impresión, y el registro de envío disparó la bitácora real
  (página de prueba borrada después, igual que las rondas anteriores).
- **Falta:** la integración GSC/GA4/Meta (§3.14) que reemplazaría el
  pre-llenado manual por datos en vivo.

**Integración GSC/GA4/Meta (§3.14) — arrancada, porteando el dashboard
real existente:**

- El usuario tiene un dashboard de resultados ya en producción
  (`seo-dashboard` en GitHub, HTML estático + un Cloudflare Worker como
  proxy CORS de Meta/Anthropic) que consume estas tres APIs en vivo desde
  el navegador — exactamente el que describe el brief como "no puede
  usarse como fuente de datos". Se leyó completo (no se reconstruyó la
  lógica de memoria): OAuth implícito de Google (client ID hardcodeado,
  token en `sessionStorage`, sin refresh — el problema exacto que este
  §3.14 tiene que resolver), los query shapes reales de GSC
  (`searchAnalytics/query`) y GA4 (`runReport`, con los filtros exactos de
  `sessionDefaultChannelGroup`/`sessionMedium`/`sessionSource` que ya
  resuelven "organic vs. paid vs. IA"), los campos de Meta Insights
  pedidos, y la lista real de dominios de IA usada para clasificar
  tráfico. Se va a portar esa lógica ya probada en producción al backend,
  no reinventarla.
- **Config por cliente (§4.2, columnas que ya existían desde la
  migración 0001 pero nunca tenían UI ni lógica conectada)**:
  `IntegracionesPanel.tsx` en la ficha del cliente edita
  `gsc_property`/`ga4_property_id`/`meta_ad_account_id`/`fb_page_id`/
  `ig_account_id` — los mismos campos que el dashboard viejo guardaba en
  `localStorage['bb_cl']`. Se agregó `meta_token_key` (migración
  `0011_meta_token_key.sql`), no contemplado en el brief original: el
  dashboard real soporta que un cliente use su propio token de System
  User de Meta en vez del de la agencia (cuando el Business Manager vive
  del lado del cliente) — se preservó esa capacidad real al portar en vez
  de perderla por apegarse estrictamente al modelo de datos del brief.
- **Importador del JSON exportado** (§3.14: "incluir importador... para
  migrar la configuración en un paso") — sección en `/ajustes`
  (`ImportadorConfigDashboard.tsx` + `lib/data/integraciones-actions.ts`,
  solo admin). Empareja por **nombre** de cliente, no por la URL de GSC
  que usaba el dashboard original para deduplicar en su propio import
  (ese emparejamiento se rompía con clientes sin SEO contratado, que
  comparten `url: ""`). Nunca crea clientes nuevos desde el import, solo
  completa los campos de integración de los que ya existen — de lo
  contrario un typo en el nombre exportado podría dar de alta un cliente
  duplicado sin querer. Verificado de punta a punta contra Postgres
  local + `next dev` real: guardar configuración a mano en la ficha,
  importar un JSON que pisa esos valores y agrega uno nuevo, y un nombre
  sin cliente correspondiente queda reportado como "sin emparejar" en vez
  de fallar en silencio.
- **OAuth de Google (Authorization Code + PKCE) construido y verificado
  de punta a punta, incluido un login real** — `lib/google/oauth.ts` +
  `app/api/auth/google/iniciar` + `.../callback` (migración
  `0012_google_oauth.sql`: `settings.google_refresh_token`/
  `google_connected_email`). Antes del login real ya se había probado
  contra la API real de Google todo lo que no requería completarlo:
  `/iniciar` arma la URL de autorización con PKCE y Google la acepta sin
  `redirect_uri_mismatch` ni `invalid_client`; el callback maneja los tres
  casos de error reales (`access_denied`, state inválido, código de
  autorización inválido contra el endpoint real de intercambio de
  tokens). El usuario completó el consentimiento con su cuenta real
  (`paulete@bigbuda.com`) contra el deploy de producción — confirmado
  directo en la base real: `settings.google_connected_email` y
  `google_refresh_token` quedaron guardados correctamente.
  **Depuración real hasta llegar ahí** (documentado porque costó varias
  vueltas, no por el código en sí): (1) la integración de Vercel con
  GitHub se había roto en algún momento ("Project Link not found" en
  Settings → Git) — ningún push a `main` disparaba deploy nuevo, así que
  el fix de abajo nunca llegaba a producción hasta reconectarla y forzar
  un commit vacío para generar un webhook nuevo; (2) `/api/auth/google/iniciar`
  no atrapaba errores de configuración (`GOOGLE_OAUTH_CLIENT_ID`/
  `NEXT_PUBLIC_APP_URL` ausentes) y tiraba un 500 genérico en vez de decir
  qué faltaba — corregido para redirigir a `/ajustes` con el mensaje de
  error concreto, igual que ya hacía el callback; (3) la credencial de
  Google que el usuario había creado y pasado originalmente resultó ser
  de un proyecto de Google Cloud distinto al que pensaba — una vez
  creada la credencial correcta en el proyecto correcto, conectó a la
  primera.
- **Clientes de fetch server-side** — `lib/google/gsc.ts` (resumen,
  keywords, serie diaria, listado de propiedades), `lib/google/ga4.ts`
  (tráfico orgánico, tráfico desde IA con la lista de dominios del
  dashboard real —menos `google.com`/`bard.google.com`, que el dashboard
  original agrupaba como "Google AI Overview" pero en la práctica
  matchea casi todo el tráfico orgánico normal; mejor subestimar tráfico
  de IA que inflarlo—, tráfico pagado vía `sessionMedium`), y
  `lib/meta/client.ts` (resumen de cuenta y por campaña, mismos campos y
  mismo criterio de "resultados" que el dashboard real —prioriza
  landing/click/compra del píxel antes de sumar todas las acciones a
  ciegas—, ya sin necesitar el Cloudflare Worker porque corre
  server-side). `lib/metricas/snapshot.ts` es el wrapper de caché y
  resiliencia (§3.14): intenta la llamada en vivo e inserta una fila
  nueva en `metric_snapshots` (histórico, no upsert — es la fuente de
  datos de la pestaña "Resultados", §3.15); si falla, cae al último
  snapshot para ese mismo cliente/servicio/fuente/período con aviso.
- **Tokens de Meta recibidos: dos, ambos por cliente, sin token general
  de agencia** — el Worker real nunca tuvo un `META_TOKEN` default, solo
  overrides por cliente (`meta_token_key`, ya soportado desde la ronda
  anterior). Configurado `meta_token_key = 'TECNY_STAND'` en producción
  para ese cliente (el otro token es de "Piso Urbano", que todavía no es
  un cliente dado de alta en la plataforma — el token queda pendiente de
  asignar cuando se le dé de alta). Ninguno de los dos clientes tiene
  todavía `meta_ad_account_id`/`gsc_property`/`ga4_property_id`
  configurados en producción, así que `lib/meta/client.ts`/`gsc.ts`/
  `ga4.ts` están escritos siguiendo exactamente los shapes ya probados
  del dashboard real pero **sin verificar contra una llamada real
  todavía** — falta que el usuario complete esos IDs para poder probarlo
  de punta a punta.

**Webhook `taskStatusUpdated` registrado contra el workspace real** —
corrido `registrarWebhookClickUp` (vía llamada directa a la API de
ClickUp + Management API de Supabase para guardar el resultado, porque
esta sandbox sigue sin acceso directo a Postgres; mismo efecto que
correr la función). Antes de registrar se confirmó que el endpoint de
producción respondía (`GET` → 405 esperado; `POST` sin secret aún
configurado → 500 esperado, no un deploy roto). ClickUp devolvió
`health.status: "active"` al registrarlo — confirma que pudo alcanzar el
endpoint. Guardado `clickup_webhook_id`/`clickup_webhook_secret` en
`settings` de producción. Verificado el cambio de estado real: la misma
entrega sin firma que antes daba 500 (sin secret configurado) ahora da
401 (secret configurado, firma inválida rechazada) — confirma que el
webhook está realmente activo, no solo registrado en la base.

**`lib/google/gsc.ts`/`ga4.ts`/`lib/meta/client.ts` verificados contra
datos reales.** Guardado `meta_ad_account_id` real de Tecny Stand en
producción; probado `obtenerResumenMeta`/`obtenerCampanasMeta` contra su
cuenta real (gasto, impresiones, clics, 2 campañas reales con nombre).
Para GSC/GA4 el usuario dio los IDs de un cliente que todavía no existe
en la plataforma (Gonfernic, `sc-domain:gonfernic.cl` / GA4
`368771119`) — no hacía falta crear la ficha para probar las funciones,
así que se probaron directo contra esos IDs sin tocar la base de
clientes: `obtenerResumenGSC`/`obtenerKeywordsGSC` devolvieron datos
reales y sensatos (keywords de su rubro real, café en comodato) y
`obtenerTraficoOrganicoGA4`/`obtenerTraficoIAGA4` también (incluida
tracción real desde ChatGPT y Gemini, aunque baja — consistente con la
limitación documentada en §3.14 de que este tráfico se subestima).
Probado corriendo las funciones reales contra Postgres local con el
refresh token real de producción copiado temporalmente a la base de
prueba (nunca impreso en la sesión, borrado el archivo intermedio al
terminar) — no contra un mock.

**Gonfernic dado de alta como cliente real** (Fernando Abarca ·
abarca@gonfernic.cl · industria "Máquinas de Café y Snack en comodato" ·
servicios SEO-AEO-GEO y Google Ads), con `gsc_property`/`ga4_property_id`
ya cargados desde el alta — mismos INSERTs que haría el formulario real,
corridos vía Management API por el mismo motivo que las migraciones
(esta sandbox no tiene acceso directo a Postgres). El checklist de
onboarding se instancia solo al abrir la ficha por primera vez (perezoso,
como ya documentado), así que no hizo falta crearlo a mano.

**Pre-llenado real de informes desde GSC/GA4/Meta (§3.14 → §3.4),
reemplaza el pre-llenado manual/local de la ronda anterior:**
`lib/informes/prellenado-apis.ts` (`prellenarSeoDesdeApis`,
`prellenarAdsDesdeApis`) queda enganchado en `crearInforme`
(`lib/data/informes-actions.ts`) — solo al crear un borrador nuevo, no al
duplicar (duplicar sigue copiando el contenido tal cual del informe
origen, sin volver a pedir datos a las APIs). Para SEO-AEO-GEO trae
"Punto de partida" desde GSC (CTR, posición media, impresiones, clics) y
"Tráfico desde IA" desde GA4; para Meta Ads trae las cifras de
"¿Cómo vamos?" desde Meta Insights (con delta vs. mes anterior); para
Google Ads, desde GA4 filtrado por `sessionMedium=cpc/paid` (§3.14: no
hay API de Google Ads propia conectada). Ambas rutas usan
`conCacheDeSnapshot` (snapshot nuevo en éxito, último snapshot cacheado
si la API falla) y degradan en silencio a lo que ya hacía el pre-llenado
anterior si el cliente no tiene la propiedad/cuenta configurada — nunca
rompen la creación del informe.
**Pacing automático (§3.9 → automático):** `prellenarInversionDelMes`
ahora recibe el gasto real de Meta/GA4 (`ads.gastoReal`) cuando la
moneda coincide con la de `budgets`, y lo usa en vez del
`gasto_acumulado` manual para el cálculo de pacing — el presupuesto
acordado sigue viniendo de `budgets` (ninguna API sabe cuánto se pactó).
Bug evitado en el camino: el campo `estado` ("dentro_rango" /
"sobregasto" / "subgasto") se calculaba antes contra `alerta_disparada`,
un booleano guardado la última vez que el equipo cargó el gasto a mano
en el bloque de miércoles — con el gasto real de la API reemplazando al
manual, ese booleano queda desactualizado. Ahora, cuando hay gasto real
de API, `estado` se recalcula en el momento contra
`settings.umbralPacingPct` en vez de confiar en el valor guardado.
Verificado de punta a punta contra Postgres local + `next dev` real:
Filtrocentro con `gsc_property`/`ga4_property_id` reales de Gonfernic
(el cliente real de prueba de la ronda anterior) trajo CTR/posición/
impresiones/clics de GSC y tráfico real desde ChatGPT/Gemini de GA4;
Tecny Stand con `meta_ad_account_id` real pero sin
`META_TOKEN_TECNY_STAND` en el entorno de prueba local degradó
correctamente al pre-llenado manual desde `budgets` sin romper la
creación del informe (confirma la resiliencia del `try/catch` cuando la
API falla o no está configurada). Las cuatro páginas involucradas
(editor y vista de impresión de ambos informes) cargaron sin errores de
consola. Confirmado `jsonb_typeof` = `object` en ambos (sin regresión
del bug de doble serialización). Datos de prueba (config de API en los
clientes, presupuesto, refresh token de Google copiado temporalmente)
limpiados de la base de prueba al terminar.

**Pestaña "Resultados" (§3.15) — dashboard en vivo con overlay de
optimizaciones, comparte la capa de datos de §3.14:**

- **Nuevo ítem real del Sidebar** (`/resultados`, entre Clientes y
  Ajustes — antes solo existían los placeholders sin `href` de
  "Informes"/"Prompts", que siguen igual). Selector de cliente + rango
  (14/28/90 días, mismos presets que el dashboard de referencia) vía
  `<select>`/`Link` con query params, mismo patrón de navegación que
  `CalendarioPage` — sin `useSearchParams` del lado cliente.
- **Cuatro secciones independientes** (`lib/data/resultados.ts`,
  `obtenerResultadosCliente`): SEO·AEO·GEO (GSC: clics/impresiones/CTR/
  posición media + top keywords + serie diaria de clics), AEO·GEO
  tráfico desde IA (GA4, breakdown por fuente + nota al pie de las
  limitaciones conocidas de §4.3), Meta Ads (gasto/resultados/CTR/CPC/
  alcance + campañas + serie diaria de gasto) y Google Ads (GA4 filtrado
  `sessionMedium=cpc/paid`, sin API de Ads propia — mismo criterio que el
  pre-llenado de informes). Cada sección se gatilla por **servicio activo
  contratado** (no solo por config): sin el servicio, el mensaje dice "no
  tiene X contratado"; con servicio pero sin `gsc_property`/
  `ga4_property_id`/`meta_ad_account_id`, dice qué falta configurar en la
  ficha; y si la API falla se degrada a `conCacheDeSnapshot` con aviso de
  fecha — nunca rompe la página. Reutiliza exactamente los mismos
  fetchers de `lib/google/gsc.ts`/`ga4.ts`/`lib/meta/client.ts` que el
  pre-llenado de informes (Fase 3 anterior), agregando series diarias
  nuevas donde no existían: `obtenerTraficoPagadoDiarioGA4` (GA4) y
  `obtenerSerieDiariaMeta` (Meta, `time_increment:'1'`, mismo query shape
  confirmado contra el dashboard de referencia real).
- **Overlay de optimizaciones — la funcionalidad diferencial del brief**:
  cada gráfico de serie temporal marca con línea vertical punteada +
  punto las fechas de `optimizations.fecha_realizada` (estado
  `realizada`) y `reports.enviado_en` (estado `enviado`) para el
  servicio correspondiente, con tooltip al pasar el mouse. Filtrado por
  *servicio* (no por cliente completo): el gráfico de SEO solo muestra
  hitos de optimizaciones SEO, el de Meta Ads solo los de Meta Ads, etc.
  — la lectura correcta es "esta intervención específica, este efecto en
  esta métrica específica", no todas las intervenciones mezcladas.
- **Gráficos de líneas con crosshair + tooltip propios, sin librería
  nueva** (`components/resultados/SerieTiempo.tsx`): SVG a mano, mismo
  patrón que `Donut.tsx` (dashboard) — el proyecto no tiene Chart.js ni
  ninguna librería de gráficos, y el dashboard de referencia (que sí usa
  Chart.js) es la especificación de qué datos mostrar, no de cómo
  renderizarlos. Construido siguiendo la skill de dataviz del entorno:
  un solo eje (nunca dual-axis — clics/impresiones del dashboard viejo se
  separaron en gráficos distintos en vez de superponerse con dos
  escalas), paleta categórica validada para las fuentes de IA (5 colores
  fijos por dominio, nunca reciclados), hover con crosshair que ubica el
  punto más cercano y un tooltip con fecha + valor + hito si corresponde.
- **KPIs con delta correctamente separado en número vs. color** — bug
  real encontrado y corregido en el camino: para métricas donde bajar es
  mejorar (CPC, costo, posición media), la primera versión invertía el
  signo del número mostrado para que siempre fuera positivo en verde
  ("posición mejoró 4.9%" → "+4.9%"), pero eso contradice la flecha
  (↑ +4.9% junto a un número que en realidad bajó) y el propio contrato
  de la skill de dataviz ("delta: signed, vs a named period; color =
  direction × whether up is good"). Corregido separando `tendencia`
  (flecha, según el signo literal del cambio real) de `favorable` (color,
  según si esa dirección es buena noticia para esa métrica en particular)
  — ahora "costo bajó 12%" se lee flecha abajo + verde, nunca flecha
  arriba con un número negativo.
- **Bug real de bundling encontrado probando con `next dev` real, no solo
  tipos:** `SelectorResultados.tsx` (client component) importaba
  `RANGOS_RESULTADOS` desde `lib/data/resultados.ts`, que a su vez
  importa `lib/db` (el cliente de `postgres`, que usa `fs`/`net` de
  Node) — Next.js intentó incluir todo ese árbol en el bundle del
  navegador y tiró `Module not found: Can't resolve 'fs'`. No se habría
  detectado con `tsc` (los tipos son correctos, es un problema de qué
  código *runtime* cruza el límite server/client). Corregido extrayendo
  las constantes sin dependencias de servidor a `lib/resultados-rango.ts`
  y `lib/resultados-formato.ts` — el resto de los imports desde
  componentes cliente ya eran `import type`, que sí se descarta en
  compilación. Mismo motivo por el que `SerieTiempo` recibe el formato
  como string (`"numero" | "moneda"`) en vez de una función: una función
  tampoco puede cruzar ese límite ("Functions cannot be passed directly
  to Client Components").
- Verificado de punta a punta contra Postgres local + `next dev` real:
  Filtrocentro con `gsc_property`/`ga4_property_id` reales de Gonfernic
  mostró clics/impresiones/CTR/posición con deltas correctos, serie
  diaria de clics con dos hitos de prueba superpuestos (optimización +
  informe enviado, con tooltip al hacer hover confirmado con captura de
  pantalla), top keywords reales, y tráfico real desde ChatGPT en la
  sección AEO; Tecny Stand con `ga4_property_id` de prueba mostró
  sesiones/conversiones/costo reales de Google Ads (vía GA4 pagado) con
  su propio hito de optimización superpuesto, mientras que Meta Ads
  degradó correctamente al mensaje "no se pudo obtener datos" al no
  haber `META_TOKEN_TECNY_STAND` en el entorno de prueba (confirma la
  resiliencia sin romper el resto de la página), y las secciones
  SEO/AEO se ocultaron con "no tiene contratado" al no tener ese
  servicio activo. Cero errores de consola en las cuatro combinaciones
  de cliente/sección. Datos de prueba (config de API, hitos de
  optimización/informe, refresh token de Google) limpiados de la base
  de prueba al terminar.
- **Falta:** el dashboard antiguo (GitHub Pages) se mantiene operativo en
  paralelo hasta decidir su retiro, como indica el brief; esta pestaña no
  persiste todavía un histórico visible más allá de lo que ya guarda
  `metric_snapshots` (§3.14) en cada carga.

**Bug real reportado en producción — "la página se cae" al elegir un
cliente completamente configurado (Gonfernic: SEO-AEO-GEO + Google Ads,
ambos con GSC/GA4 reales):** el selector de cliente en sí funcionaba bien
(confirmado con Playwright contra dev y contra un build de producción
real, clientes sin integraciones cambiaban sin problema) — el problema
aparecía solo con un cliente que dispara las cuatro secciones a la vez.
Causa real encontrada por inspección de `obtenerResultadosCliente`: un
cliente con SEO+Ads configurado dispara ~9 refresh de access token de
Google en paralelo (cada llamada a GSC/GA4 pedía uno propio —
`obtenerAccessTokenGoogle` nunca cacheaba, a propósito, por "volumen
bajo" — supuesto que la propia pestaña Resultados rompe) más ~6 queries
extra a Postgres solo para los hitos de overlay (`obtenerHitos` se
llamaba una vez por sección, no una vez por cliente). Contra Postgres
local, con las credenciales reales de Google y el mismo shape exacto de
Gonfernic (confirmado replicando su configuración real sobre otro
cliente de prueba con los mismos dos servicios), la página respondió
igual de rápido con o sin el fix — la latencia/límites de conexión reales
de producción (pooler de Supabase + red hacia Google) no se pueden
reproducir desde este entorno de desarrollo. Aun así, la causa
estructural (fan-out innecesario de llamadas externas concurrentes que
crece con cuántas integraciones tiene el cliente) es real y se corrigió
igual: `obtenerAccessTokenGoogle` (`lib/google/oauth.ts`) ahora cachea el
access token en memoria del proceso (con margen de 60s antes de expirar)
y deduplica llamadas concurrentes con una promesa compartida —
9 refresh de Google quedan en 1; `obtenerTodosLosHitos`
(`lib/data/resultados.ts`) reemplaza el `obtenerHitos` por sección: 2
queries para las tres líneas de servicio en vez de 2 por sección (hasta
6). Verificado que no hay regresión (mismo render exacto, captura de
pantalla comparada) contra Postgres local + build de producción real
(`next build && next start`, no `next dev`) con el shape de Gonfernic
replicado. Si el problema persiste tras este deploy, el próximo paso es
revisar los logs de la función serverless en Vercel para confirmar la
causa exacta (timeout vs. límite de conexiones del pooler vs. otra cosa)
en vez de seguir infiriéndola desde acá.

**Rediseño de Resultados orientado a impacto de negocio** — feedback real
del usuario tras ver la pestaña en vivo: comparado con el dashboard de
referencia (que se usa en vivo en reuniones con clientes), la primera
versión mostraba KPIs sueltos sin conectar la métrica con "¿esto le sirve
al cliente?". Se agregó, reusando exactamente los mismos fetchers de GSC/
GA4/Meta ya construidos (nada de datos nuevos, solo más lectura de lo que
ya se traía):

- **Frase de insight por sección** (`insightTrafico`/`insightAds`/
  `insightAeo` en `lib/data/resultados.ts`) — regla simple, no IA (eso
  sigue siendo Fase 4, §3.4): compara la dirección de dos deltas (tráfico
  vs. conversión, costo vs. resultados, tasa IA vs. orgánica) y arma una
  lectura de una línea, igual que haría alguien mirando el dashboard con
  el cliente delante. `InsightCallout.tsx` la muestra con el mismo
  tratamiento visual "✦ INSIGHT" del dashboard de referencia.
- **Conversiones orgánicas + funnel SEO** (`Funnel.tsx`): impresiones →
  clics → conversión, con el % de paso entre cada etapa. Trae
  `obtenerTraficoOrganicoGA4` (ya existía en `lib/google/ga4.ts`, sin uso
  hasta ahora) para el cliente cuando tiene GA4 configurado.
- **Tabla de campañas con conversiones/CPA/tasa de conversión**
  (`TablaCampanas.tsx`), reemplaza la barra de solo-gasto anterior tanto
  en Meta Ads como en Google Ads — este último ahora trae desglose real
  por campaña vía `obtenerCampanasPagadoGA4` (nuevo, dimensión
  `sessionCampaignName` de GA4), algo que antes no existía para Google
  Ads. `obtenerCampanasMeta` ahora también devuelve `resultados`
  (conversiones) por campaña, no solo gasto/CTR/CPC.
- **AEO con tasa de conversión y páginas de aterrizaje**: compara la tasa
  de conversión del tráfico IA contra la orgánica (mismo criterio que el
  insight del dashboard de referencia, "convierte Nx mejor") y agrega
  `obtenerPaginasDestinoIAGA4` (nuevo) para responder "¿a qué página está
  llegando la gente que la IA recomienda?".
- **Bug real evitado a tiempo, antes de que llegara a producción:**
  cachear las conversiones orgánicas bajo la misma `fuente:'ga4'` que ya
  usa el tráfico IA (sección AEO) para el mismo cliente/servicio/período
  habría generado una colisión real en `conCacheDeSnapshot` — si la API
  fallara, el fallback "el snapshot más reciente" podría devolver la
  forma equivocada (tráfico IA en vez de conversiones orgánicas, o
  viceversa), rompiendo el render con valores `undefined`. Se resolvió
  pidiendo las conversiones orgánicas **una sola vez** en el orquestador
  (`obtenerResultadosCliente`, como promesa compartida sin cachear en
  `metric_snapshots`) y pasándolas a SEO y AEO — evita la colisión y de
  paso ahorra una llamada duplicada a GA4. Mismo criterio aplicado al
  desglose de campañas de Google Ads (tampoco se cachea, mismo motivo).
- **Segundo bug real, encontrado probando con datos reales de Gonfernic
  (no con datos sintéticos):** la primera versión de la KPI "Tasa de
  conversión" reusaba el delta del *conteo* de conversiones en vez de
  calcular el delta de la *tasa* — con Provetec Mining (replicando el
  shape real de Gonfernic) esto mostraba "Tasa de conversión: 8,8% ↓
  -97,4%" cuando la tasa en realidad había subido +131,7% (las sesiones
  habían caído más que las conversiones). Corregido calculando la tasa de
  ambos períodos y comparando esas dos tasas entre sí, no los conteos
  crudos.
- **Tercer bug real, mismo dato real:** con un período anterior cercano a
  cero, el % de cambio explota a números sin sentido para mostrar en una
  reunión con el cliente (ej. "el costo por conversión subió 3655,9%").
  `fmtDeltaPct` (`lib/resultados-formato.ts`) acota la magnitud mostrada a
  999% — mismo criterio que usan paneles de ads reales — sin tocar el
  signo ni la lógica de favorable/desfavorable, que siguen calculándose
  sobre el número real sin acotar.
- Verificado de punta a punta contra Postgres local + `next dev` real +
  datos reales de Gonfernic (replicados sobre Provetec Mining, mismo
  shape SEO+Google Ads) y Tecny Stand (Meta sin token local, degradación
  correcta): insight de las cuatro secciones, funnel con números reales,
  tabla de keywords con posición/CTR, tabla de páginas de aterrizaje IA,
  tabla de campañas de Google Ads con nombres reales de campaña. Cero
  errores de consola. Datos de prueba limpiados de la base al terminar.
**Distribución de posiciones de keywords + Δ vs. período anterior** —
lo que había quedado pendiente de la ronda anterior:

- `obtenerKeywordsGSC` ya soportaba `rowLimit` configurable; `seccionSeo`
  ahora pide hasta 250 keywords (no solo las 10 de la tabla) tanto del
  período actual como del anterior, en dos llamadas GSC en paralelo —
  necesario porque una distribución representativa (Top3/Top10/Top20/
  Top50/50+) no puede salir de las 10 keywords con más clics, que sesgan
  hacia posiciones altas.
- `DistribucionPosiciones.tsx` reusa el `Donut.tsx` del dashboard (mismo
  patrón que el resto de Resultados: sin librería de charts nueva) con
  paleta fija por bucket (verde/azul/rojo/ámbar/gris), más una leyenda con
  el conteo real de cada uno.
- El Δ de posición por keyword compara la tabla top-10 (ordenada por
  clics, no por posición) contra un mapa `query → posición` construido
  desde las 250 keywords del período anterior — ▲ verde si mejoró
  (posición más baja), ▼ rojo si empeoró, "nuevo" si el término no
  aparecía antes.
- Verificado con datos reales de Gonfernic en dos rangos: 28 días mostró
  deltas reales coherentes (ej. "gonfernic ▲6.2", "mokador ▼0.5") y una
  distribución de 174 keywords; 90 días mostró "nuevo" en todas las filas
  porque los dos períodos (cada uno de 90 días, hace más de medio año de
  diferencia para un dominio joven) no comparten prácticamente ningún
  término — comportamiento esperado, no un bug, confirmado antes de darlo
  por bueno probando también con 28 días. Cero errores de consola. Datos
  de prueba limpiados de la base al terminar.

**Bug real reportado por el usuario — los números de Resultados no
coinciden con Search Console/GA4/Google Ads directos**, con capturas de
los cuatro paneles reales como evidencia. Dos causas distintas, una
corregible y otra estructural:

- **GSC (corregible, corregido):** comparando las capturas, la propia UI
  de Search Console terminaba su ventana de "últimos 28 días" ~2 días
  antes de hoy, no en hoy — confirmado que es el retraso de procesamiento
  de 2-3 días que Google documenta para la API de Search Console. El
  código pedía el rango terminando literalmente hoy; esos últimos días
  vuelven parciales o vacíos sin ningún error, subcontando clics/
  impresiones sin aviso. `desplazarParaGsc` (`lib/data/resultados.ts`)
  desplaza el rango 3 días atrás **solo para las llamadas a GSC** (no
  para GA4/Meta, que no tienen este mismo retraso) — resumen, serie
  diaria y keywords. El gráfico de clics por día ahora rellena hasta la
  fecha desplazada, no hasta la nominal (rellenar con ceros los días
  todavía no procesados los haría ver como una caída real a cero). Nueva
  nota al pie visible en la sección SEO con la fecha real hasta la que
  llegan los datos, mismo criterio que la nota de limitaciones de tráfico
  IA ya existente. Verificado contra datos reales de Gonfernic: antes del
  fix, 81 clics/3.425 impresiones/CTR 2,4% vs. los 85/3,62 mil/2,3% que
  mostraba Search Console directo para la misma ventana nominal; después
  del fix, 88/3.549/2,5% — mucho más cerca (la diferencia restante es
  variación normal día a día, no un desfase sistemático).
- **Google Ads vía GA4 (estructural, no corregible sin la integración
  real de Ads):** la sección Google Ads nunca tuvo una conexión directa a
  la API de Google Ads (§3.14 lo documenta como decisión deliberada,
  "requiere vinculación Ads↔GA4") — usa GA4 filtrado por
  `sessionMedium=cpc/paid` como proxy. La captura del usuario mostró una
  diferencia grande (122,5 conversiones en Google Ads nativo vs. 1 en GA4
  para un rango de fechas parecido pero no idéntico): Google Ads tiene su
  propio seguimiento de conversiones con modelado estadístico y
  atribución entre dispositivos que GA4 no replica — son dos sistemas de
  medición distintos, no un bug de esta app. Se agregó una nota al pie
  visible en la sección explicando esto y recomendando revisar Google Ads
  directo para el número oficial — mismo tratamiento que la nota de
  limitaciones de IA. Resolver esto de verdad requeriría conectar la API
  real de Google Ads, fuera del alcance de este fix.

**Gráfico "Clics y conversiones por día"** — pedido explícito del
usuario tras ver el gráfico de solo-clics: `SerieTiempo.tsx` ahora acepta
una segunda serie opcional (`serieSecundaria`), punteada y sin relleno,
en el mismo eje que la principal — nunca dual-axis, siguiendo la skill de
dataviz del entorno ("two measures of different scale → same axis o
small multiples, nunca dos escalas"). Leyenda con línea de muestra (no
cuadro de color, "line keys not boxes") cuando hay segunda serie, y el
tooltip al hacer hover muestra ambos valores. Nueva
`obtenerTraficoOrganicoDiarioGA4` (`lib/google/ga4.ts`) trae la serie
diaria de conversiones orgánicas en el mismo rango ya desplazado que la
serie de clics de GSC (`desdeGsc`/`hastaGsc`), para que ambas series
compartan el mismo eje de fechas. Color de la serie de conversiones:
`--color-success` (verde), reutilizando el token semántico existente en
vez de inventar uno nuevo. Verificado con datos reales de Gonfernic:
leyenda, ambas líneas con datos reales, tooltip con los dos valores al
hacer hover — capturado con Playwright.

**Tendencia semanal por modelo de IA** — pedido explícito del usuario
tras comparar dos capturas: la barra horizontal "Sesiones por fuente IA"
no se parecía al panel original, que muestra un gráfico de línea semanal
con un marcador circular por semana, una línea por modelo (ChatGPT,
Claude, etc.), eje X en formato de semana ISO ("S31 '26"). Se reemplazó
`BarrasCategoria.tsx` (eliminado, sin otros usos) por
`TendenciaFuentesIA.tsx`, un componente nuevo — no una extensión de
`SerieTiempo` — porque el número de series ahí es variable (una por
fuente detectada en el período) mientras que `SerieTiempo` está acotado a
dos series fijas (principal/secundaria).

- `lib/dates.ts` agrega `isoSemana`/`fmtSemana` (semana ISO 8601, lunes a
  domingo, semana 1 = la que contiene el primer jueves del año — mismo
  criterio que usa el panel de referencia para su eje X).
- `lib/resultados-colores-ia.ts` (nuevo) extrae la paleta categórica fija
  por dominio de IA que antes vivía privada dentro de `BarrasCategoria`,
  para que el nuevo componente de línea use los mismos colores.
- `obtenerTraficoIADiarioGA4` (`lib/google/ga4.ts`) trae sesiones por día
  y por fuente (antes solo existía el total del período,
  `obtenerTraficoIAGA4`). `armarTendenciaSemanal` (`lib/data/resultados.ts`)
  agrupa esas filas diarias en semanas ISO por fuente, con una grilla de
  semanas común (rellenada con 0) para que todas las líneas alineen en el
  mismo eje X aunque una fuente no haya tenido sesiones en alguna semana.
  Sin `conCacheDeSnapshot`: mismo motivo que las conversiones orgánicas de
  SEO y el desglose de campañas de Google Ads — esta forma (por día y por
  fuente) es distinta al resumen actual/anterior que ya se cachea bajo
  `(cliente, servicio, fuente:'ga4', período)`, cachearla ahí generaría la
  misma colisión ya documentada en rondas anteriores.
- `SeccionAeo.porFuente` (el total por fuente, ya sin ningún consumidor
  tras el reemplazo) se eliminó del modelo en vez de dejarlo sin uso;
  `SeccionAeo.tendenciaSemanal` lo reemplaza.
- **Bug real encontrado y corregido durante la verificación visual, no
  antes:** las etiquetas del eje X en la primera y última semana quedaban
  cortadas contra el borde del SVG (`textAnchor="middle"` centra el texto
  sobre un punto que ya está en el borde del área de trazado). Corregido
  usando `textAnchor="start"` en la primera etiqueta y `"end"` en la
  última, `"middle"` en las intermedias.
- **Verificación sin credenciales reales de Google en este entorno:**
  este sandbox no tiene acceso a la API de Vercel para recuperar
  `GOOGLE_OAUTH_CLIENT_ID`/`GOOGLE_OAUTH_CLIENT_SECRET` de producción (a
  diferencia del refresh token, que sí se pudo traer de la fila de
  `settings` vía la Management API de Supabase, como en rondas
  anteriores) — sin esas credenciales, `obtenerAccessTokenGoogle` no
  puede canjear el refresh token real, así que no se pudo repetir el
  patrón habitual de probar contra la cuenta real de Gonfernic para este
  cambio puntual. En su lugar se montó una ruta temporal
  (`app/resultados/tmptest`, eliminada al terminar) que renderizó
  `TendenciaFuentesIA` con datos representativos de dos fuentes y cuatro
  semanas, logueado como usuario real (`marcel@bigbuda.com`) contra
  Postgres local con Playwright: layout, colores por fuente, leyenda,
  marcadores circulares, etiquetas de semana (incluido el fix de recorte)
  y tooltip con crosshair al hacer hover confirmados visualmente contra
  el diseño del panel de referencia. La lógica de agrupamiento en sí
  (`armarTendenciaSemanal`, `isoSemana`) es determinística y no depende de
  ninguna API — el riesgo real quedaba en el componente visual, que sí se
  verificó. Typecheck, lint y los 17 tests de vitest en verde. Si se
  necesita repetir la verificación contra datos reales de Gonfernic más
  adelante, hace falta acceso a las credenciales OAuth de Google de
  producción (Vercel) desde el entorno que la corra.

**GA4 de la landing de Google Ads, separado del GA4 del sitio** — pedido
explícito del usuario: las campañas de Google Ads no apuntan al sitio
principal del cliente sino a una landing page propia, con su propia
propiedad GA4 para medir el tráfico pagado. Hasta esta ronda la sección
Google Ads (Resultados §3.15 y el pre-llenado de informes §3.4) reusaba
`ga4_property_id` (la propiedad del sitio, usada por SEO/AEO) — de ahí la
discrepancia grande ya documentada más arriba (122,5 conversiones en
Google Ads nativo vs. 1 en GA4). Meta Ads no tiene este problema porque se
conecta por token (Meta Insights API), no vía GA4.

- Migración `0013_google_ads_ga4_property.sql`: nueva columna
  `clients.google_ads_ga4_property_id`, aditiva (`ga4_property_id` sigue
  existiendo tal cual, para SEO/AEO). Aplicada contra producción vía la
  Management API de Supabase, igual que las migraciones anteriores.
- `IntegracionesPanel.tsx` separa el campo en dos: "GA4 Property ID
  (sitio principal)" y "GA4 Property ID (landing de Google Ads)", con una
  nota explicando por qué son distintos. `guardarConfigApis`
  (`lib/data/cliente-actions.ts`) persiste ambos por separado.
- `seccionGoogleAds` (`lib/data/resultados.ts`) y la rama `google_ads` de
  `prellenarAdsDesdeApis` (`lib/informes/prellenado-apis.ts`) ahora leen
  `google_ads_ga4_property_id` — **sin fallback** al GA4 del sitio: si no
  está configurado, la sección/el pre-llenado de Google Ads muestra
  "configura el GA4 de la landing" en vez de seguir mostrando datos del
  GA4 equivocado. El importador de JSON del dashboard anterior
  (`integraciones-actions.ts`) no se tocó — el export del dashboard viejo
  nunca tuvo este campo separado, así que no hay nada que mapear todavía.
- **Cambio de comportamiento en clientes reales existentes:** en
  producción, Tecny Stand y Gonfernic tienen Google Ads activo y
  `ga4_property_id` configurado (el del sitio) pero no
  `google_ads_ga4_property_id` — con este cambio, su sección Google Ads en
  Resultados y el pre-llenado del informe de Google Ads van a mostrar
  "configura el GA4 de la landing" hasta que se complete ese campo con la
  propiedad GA4 real de cada landing, desde la ficha de cada cliente.
- Verificado de punta a punta contra Postgres local + `next dev` real: con
  un cliente de prueba (Provetec Mining, mismo shape SEO+Google Ads) que
  tenía el GA4 del sitio configurado pero no el de la landing, la sección
  Google Ads mostró correctamente "Configura el GA4 Property ID de la
  landing de Google Ads en la ficha del cliente" (no reusó el GA4 del
  sitio); tras completar el campo nuevo desde el panel de integraciones y
  confirmar el guardado en la base, la misma sección pasó a intentar la
  llamada real a la API (degradando a "no se pudo obtener datos", esperado
  sin credenciales OAuth de Google en este entorno — mismo comportamiento
  que la sección AEO con la propiedad del sitio). Typecheck, lint y los 17
  tests de vitest en verde. Datos de prueba limpiados de la base al
  terminar.

**Bug real reportado por el usuario — "Costo por resultado"/"Costo por
conversión" mostraba "0 USD"/"0 CLP" en vez del valor real:** con Tecny
Stand real (302 USD de inversión / 2.167 resultados de Meta Ads),
`fmtMoneda` (`lib/data/resultados.ts`, duplicada en
`components/resultados/TablaCampanas.tsx` y
`lib/informes/prellenado-apis.ts`) hacía `Math.round(n)` antes de
formatear — 302/2.167 = USD 0,14, que al redondear a entero da 0. Distinto
del caso de Google Ads reportado en la misma ronda (ese sí era falta de
dato real desde GA4, `advertiserAdCost` en 0 por falta de vinculación
Ads↔GA4): acá el dato SÍ estaba, solo se perdía al formatear. Corregido en
las tres copias: `n.toLocaleString("es-CL", { maximumFractionDigits: 2 })`
en vez de `Math.round(n).toLocaleString(...)` — agrega decimales solo
cuando el valor real los tiene, así que montos grandes (inversión,
presupuestos, "Costo" de Google Ads en CLP) se siguen mostrando como
enteros. Verificado por cálculo directo (302/2.167 → "0,14 USD", 302 →
"302", 900.000 → "900.000", sin necesidad de repetir el ritual de Postgres
local + Playwright para un cambio puro de formato de texto sin lógica de
datos de por medio). Typecheck, lint y los 17 tests de vitest en verde.

**Fase 4 iniciada — llenado narrativo de informes con IA (§3.4 "asistencia
de IA"):** pedido explícito del usuario, "la idea es que se llenen
solos". El pre-llenado numérico (§3.14) ya cubre GSC/GA4/Meta; lo que
faltaba era el contenido de texto libre (resumen ejecutivo, enfoque,
insight de negocio, hoja de ruta, etc.), que hasta ahora el equipo
escribía siempre a mano.

- `lib/informes/generacion-ia.ts` (nuevo) llama a la API de Anthropic
  (`claude-opus-5`, salidas estructuradas vía `client.messages.parse` +
  schema de Zod — `@anthropic-ai/sdk` y `zod` agregados como dependencias
  nuevas) para generar el contenido narrativo, enganchado en `crearInforme`
  (`lib/data/informes-actions.ts`): se dispara **automáticamente** al crear
  un borrador nuevo (no al duplicar, igual que el pre-llenado numérico),
  después de calcular los datos reales del período — nunca antes, porque
  el texto generado tiene que poder referenciar esos números tal cual.
- **Alcance deliberado, no todo el informe**: se generan todas las
  secciones narrativas de ambos formatos (SEO: "En una frase", "Nuestro
  enfoque", "Lo que dejamos funcionando", "El detalle", "Impacto
  proyectado", "Hoja de ruta"; Ads: "¿Qué mejoramos?" reescrito en
  lenguaje de negocio y "¿Qué proyectamos?" + insight) **excepto**
  `resultadosNumeros.cifras` y `antesDespues` (SEO) — ambas piden cifras o
  textos "antes vs. después" puntuales (un título de página real antes y
  después, un número base al inicio del contrato) que la plataforma no
  captura en ningún lado todavía; pedirle a la IA que las completara de
  todas formas habría sido fabricar datos concretos para un informe real
  de cliente. Quedan en blanco, como antes, para que el equipo las
  complete a mano si tiene el dato real — decisión de correctitud, no un
  descuido.
- **Grounding estricto contra fabricación**: el prompt de sistema prohíbe
  explícitamente inventar cifras, nombres o hechos que no estén en los
  datos entregados (bitácora del período — resumen/hallazgos/próximos
  pasos de `optimizations` — más los números ya reales de GSC/GA4/Meta o
  Meta Insights ya calculados) y pide reutilizar esos números tal cual, no
  redondearlos distinto. Mismo motivo por el que el brief ya insistía en
  "siempre editable; nunca se envía sin revisión humana" — acá además se
  intenta que lo que la IA proponga ya sea fiel a los datos reales, no
  solo revisable después.
- **Resiliencia igual que el resto de §3.14**: si `ANTHROPIC_API_KEY` no
  está configurada o la llamada falla, `generarNarrativaSeo`/
  `generarNarrativaMarketing` devuelven `{}` sin lanzar — el informe se
  crea igual, con las secciones narrativas vacías (mismo comportamiento
  que antes de esta ronda), nunca rompe la creación del borrador.
  `ANTHROPIC_API_KEY` ya estaba anticipada en `.env.example` desde antes
  ("Fase 4 — asistencia de IA en informes") pero nunca se había usado.
- **Verificado de punta a punta contra Postgres local + `next dev` real,
  sin clave real de Anthropic en este entorno** (este sandbox no tiene
  `ANTHROPIC_API_KEY` ni una sesión de `ant auth login` — no se pudo
  repetir el patrón habitual de probar contra una llamada real): se creó
  un borrador SEO y uno de Google Ads para un cliente de prueba
  (Provetec Mining) con Playwright logueado como admin, confirmando que
  `crearInforme` sigue funcionando exactamente igual que antes (redirige
  al editor, sin errores de consola, sin bloquear ni demorar la creación
  — ambas corridas bajo 2 segundos, lo que confirma que la ausencia de
  clave hace un `return {}` inmediato en vez de intentar la llamada) y
  que el pre-llenado numérico/de bitácora ya existente sigue intacto.
  Typecheck, lint y los 17 tests de vitest en verde. Datos de prueba
  (los dos informes creados) borrados de la base al terminar. **Falta:**
  agregar `ANTHROPIC_API_KEY` en las variables de entorno de Vercel para
  que la generación funcione en producción — sin acceso a la API de
  Vercel desde este entorno, no se pudo hacer ni confirmar por esta vía.

**Generación de informes completamente automática, sin botón** — feedback
directo del usuario tras la ronda anterior: "aun queda muy manual, necesito
que sea completamente automático... es importante que se haga la
comparación con el período anterior para que los números tengan contexto
y no sean solo cifras sueltas". Dos cambios: (1) crear el borrador deja de
depender de que alguien apriete "Crear borrador", y (2) las cifras de
"Punto de partida" (SEO) ahora llevan la comparación contra el mes
anterior, tanto en el informe como en lo que lee la IA.

- `crearInforme` (`lib/data/informes-actions.ts`) se partió en dos: la
  lógica real —consulta de existente, pre-llenado numérico, generación
  narrativa, insert— queda en `crearInformeInterno` (exportada, sin
  `redirect()` ni `requireUser()`, así la puede llamar tanto el formulario
  manual como un cron o un hook sin sesión de usuario ni contexto de
  página); `crearInforme(formData)` queda como un wrapper delgado sobre
  ella para el botón "Crear borrador", que se mantiene por si alguien
  necesita forzar la creación de uno puntual (ej. para duplicar un
  informe viejo como base).
- **SEO-AEO-GEO: se genera el mismo día, enganchado en el registro real**
  (§3.2: "cada optimización incluye el envío de informe... ese mismo
  día"), no con un cron — `guardarRegistroSeo` (`lib/data/registro-seo-actions.ts`)
  llama a `crearInformeInterno` justo después de marcar la optimización
  como realizada, con el mes/año de hoy (`hoySantiago()`). Nunca bloquea
  ni revierte el registro si falla (try/catch): la optimización ya quedó
  guardada, el informe es un paso adicional.
- **Meta/Google Ads: cron diario, primera semana del mes** (§3.2: "la
  plataforma genera el evento... en la primera semana de cada mes
  (configurable)") — no hay un evento único que dispare el informe de Ads
  como sí lo hay para SEO (el trabajo es semanal, el informe es mensual),
  así que necesita un cron real. `lib/informes/auto-generar.ts` +
  `app/api/cron/generar-informes/route.ts` (mismo patrón de auth que
  `reintentar-sync`: `Authorization: Bearer $CRON_SECRET`), agregado a
  `vercel.json` en un horario distinto al cron existente (13:00 UTC, ~09:00
  Chile, contra las 12:00 UTC del otro) para no competir por el mismo
  minuto. "Primera semana" queda hardcodeado a 7 días (default del brief,
  sin pedido de hacerlo configurable — `DIAS_PRIMERA_SEMANA` en el mismo
  archivo). Ambos caminos son idempotentes por el mismo motivo que ya
  usaba `crearInforme`: el índice único (cliente, tipo, período) hace que
  una segunda llamada devuelva el informe existente en vez de duplicar,
  así que el cron puede correr todos los días sin control de estado
  propio — simplemente no encuentra nada pendiente la mayoría de los
  días.
- **Comparación contra el mes anterior en "Punto de partida" (SEO)** —
  hasta esta ronda, `prellenarSeoDesdeApis` solo traía el mes actual de
  GSC; el campo `descripcion` de cada métrica (pensado en el modelo de
  datos para "explicación de una línea") quedaba siempre vacío. Ahora trae
  también el mes anterior (mismo patrón que ya usaba Resultados,
  `limitesMesAnterior` ya existía en este archivo) y llena `descripcion`
  con el delta: porcentaje para CTR/impresiones/clics, diferencia absoluta
  con "mejoró"/"empeoró" para posición media (bajar el número es mejorar,
  a diferencia de las otras tres). Ese mismo texto lo lee después
  `generarNarrativaSeo` (antes solo mandaba `etiqueta: valor` a la IA, sin
  ningún contexto de dirección) — la regla del prompt de sistema también
  se actualizó para exigir explícitamente que el insight use esa dirección
  y nunca invente una comparación si el dato entregado dice "sin dato del
  mes anterior". El resumen de Ads (`comoVamosCifras`) ya traía deltas
  desde la ronda de pre-llenado original — no necesitó cambios.
- **Alcance deliberado, no tocado en esta ronda**: `traficoIA` (tráfico
  desde fuentes de IA en el informe SEO) sigue sin delta — el tipo
  `InformeSeoContenido.traficoIA` no tiene un campo de texto libre donde
  ponerlo sin una migración de datos, y el usuario pidió "más simple";
  queda como mejora futura si hace falta.
- **Verificado de punta a punta contra Postgres local + `next dev` real**
  (sin `ANTHROPIC_API_KEY` ni credenciales OAuth de Google reales en este
  entorno, mismo motivo de siempre): el flujo real "Registrar optimización
  SEO" (Provetec Mining, vía Playwright) creó el informe de agosto
  automáticamente sin ningún clic adicional, en ~1,4s; una segunda llamada
  directa a `crearInformeInterno` para el mismo cliente/período devolvió
  el mismo id sin duplicar. Las fórmulas de delta se verificaron por
  cálculo directo (clics 120 vs. 100 → "+20%", posición 4.2 vs. 6.5 →
  "mejoró 2.3 posiciones", sin mes anterior → "sin dato del mes
  anterior"). El cron de Ads se probó contra el endpoint HTTP real (no
  invocando la función directamente, para no repetir el bug ya documentado
  de `proxy.ts`/`revalidatePath` fuera de contexto de request): sin auth y
  con secret incorrecto devuelve 401; con el secret correcto detectó
  correctamente los 3 servicios de Ads sin informe de agosto (Provetec
  Mining · Google Ads, Tecny Stand · Meta Ads y Google Ads), los creó, y
  una segunda corrida no volvió a crear nada; con el gate de "primera
  semana" en su valor real (7 días) y la fecha real de hoy (26 de agosto),
  el cron correctamente no evaluó ni creó nada. Typecheck, lint y los 17
  tests de vitest en verde. Datos y configuración de prueba (informes,
  estado de la optimización de registro, `gsc_property` temporal)
  revertidos al terminar.

**Bug real reportado por el usuario — la bajada de la portada no se
generaba sola:** al revisar el borrador automático, la sección "Portada"
quedaba con "Bajada" vacía, a pesar de que el resto del contenido
narrativo sí se generaba. Causa: un descuido de alcance en la ronda
anterior — `NarrativaSeoSchema`/`NarrativaMarketingSchema`
(`lib/informes/generacion-ia.ts`) nunca incluyeron el campo `bajada`, así
que la IA nunca lo generaba aunque estuviera dentro del alcance previsto
("todo el contenido narrativo"). Corregido agregando `bajada` a ambos
schemas y al objeto que devuelven `generarNarrativaSeo`/
`generarNarrativaMarketing`, preservando los `chips` ya existentes del
contenido pre-llenado (`{ ...prellenado.portada, bajada: parsed.bajada }`
— la IA no genera chips, son etiquetas fijas de servicio). Mismo
aprovechado para confirmar que ningún cambio reciente tocó el diseño del
informe (plantilla dorada/oscura de Claude Design): `lib/informes/slides-seo.ts`/
`slides-marketing.ts` no se modificaron desde que se construyeron
originalmente (11 de agosto) — lo que el usuario veía en la captura era
el panel del editor (formulario claro, consistente con el resto de la
plataforma), no la plantilla del informe en sí. Typecheck, lint y los 17
tests de vitest en verde — sin repetir el ritual de Postgres local +
Playwright porque el cambio reutiliza exactamente el mismo mecanismo
(schema de Zod + merge en el objeto de retorno) ya verificado
end-to-end en la ronda anterior, y este entorno sigue sin
`ANTHROPIC_API_KEY` real para probar la llamada en vivo de todas formas.

**La IA ahora lee toda la bitácora real y las reuniones con el cliente,
no solo los resúmenes de optimización** — pedido explícito del usuario
tras confirmar que `ANTHROPIC_API_KEY` ya estaba activa en producción:
"crea un informe y ve cómo puedes automatizarlo completo, pensando que en
la bitácora estará anotado todo lo que hemos hecho y también están
adjuntas las reuniones que hemos tenido con el cliente". Hasta esta
ronda, el contexto que recibía la IA (`obtenerBitacoraTexto`) solo leía
`optimizations.resumen/hallazgos/proximos_pasos` del servicio — se perdía
todo lo demás que ya vive en la bitácora real: informes enviados,
descuentos terminados, hitos de onboarding, avances del bloque de
miércoles (todo lo que ya escribe `log_entries`, el espejo interno de
§3.3), y las reuniones con notas (`meetings`, §4.2 fuera del brief
original) no se leían en absoluto.

- `obtenerBitacoraCompleta` (`lib/informes/generacion-ia.ts`) reemplaza a
  `obtenerBitacoraTexto`: trae `log_entries` completo del cliente en el
  período (no filtrado por servicio — ni `log_entries` ni `meetings` se
  registran por servicio en el modelo de datos) más las reuniones ya
  `realizada`s con `notas`, como dos bloques separados en el prompt
  ("Bitácora del período" y "Reuniones con el cliente en el período") —
  separados a propósito, para que la IA pueda distinguir trabajo operativo
  de conversaciones con el cliente. `generarNarrativaSeo`/
  `generarNarrativaMarketing` dejan de recibir `serviceId` (ya no se usa
  para nada dentro de esta función) — mismo motivo, alcance client-wide.
- Regla nueva en el prompt de sistema: las notas de reuniones son
  información interna para dar contexto (qué pidió el cliente, qué se
  acordó), no texto para copiar tal cual ni para mencionar explícitamente
  que hubo una reunión — evita que el informe termine sonando a "leímos
  el acta de la llamada" en vez de un informe de resultados.
- **Intentando "crear un informe" real en producción para probarlo de
  punta a punta:** con el token de Vercel que compartió el usuario para
  esta ronda se confirmó que `ANTHROPIC_API_KEY` existe, apunta a
  `production`, y que el último deployment (el de esta misma rama) se
  construyó *después* de que se agregó la variable — no hace falta
  redeploy. Pero generar un informe real requiere invocar la acción real
  del servidor (con sesión de usuario) o el cron real (con
  `CRON_SECRET`) — ninguno de los dos accesibles con el token de Vercel
  (que no puede desencriptar env vars "sensitive": se probó
  `?decrypt=true` contra `ANTHROPIC_API_KEY` y devolvió vacío, 200 pero
  sin valor). Además el cron de Ads no habría creado nada de todas formas
  hoy (26 de agosto, fuera de la primera semana del mes, el gate
  `DIAS_PRIMERA_SEMANA` lo bloquea a propósito). Queda pendiente que el
  usuario dispare la creación real (un clic en "Crear borrador", o
  registrar una optimización SEO real) para poder confirmar el resultado
  contra producción.
- Verificado localmente lo que sí se pudo probar sin la API real de
  Anthropic: la consulta SQL de `obtenerBitacoraCompleta` corrida directo
  contra Postgres local con datos de prueba (una entrada de bitácora +
  una reunión con notas para Provetec Mining, agosto 2026) devolvió las
  filas esperadas con el cast `creado_en::date` correcto (mismo cuidado
  que ya documentado para el cron de reintento, §4.3); el formato final
  del texto se confirmó por cálculo directo. `crearInformeInterno` se
  volvió a probar de punta a punta contra Postgres local + `next dev`
  real con las nuevas firmas de función (sin `serviceId`) — sigue creando
  el informe correctamente. Typecheck, lint y los 17 tests de vitest en
  verde. Datos de prueba limpiados de la base al terminar.

**Bug real reportado por el usuario — "Registrar optimización" tiraba 404
en Tecny Stand:** el botón del encabezado de la ficha de cliente
(`ClienteView.tsx`) apuntaba a `/clientes/{id}/registro-seo` — una ruta
que **nunca existió**. Rastreado hasta el primer import del diseño de
Claude Design (3 de agosto): quedó como link de maqueta sin conectar a
una página real, y como toda verificación anterior entraba al flujo de
registro por el calendario (`/optimizaciones/{id}/registro`, con el id
correcto) o directo por id desde la base, nunca se probó este botón
específico — rompía para **todos los clientes**, no solo Tecny Stand, que
además no tiene servicio SEO contratado (ahí el botón nunca debería
aparecer). Corregido: `getClienteDetalle` (`lib/data/cliente-detalle.ts`)
ahora trae `proximaOptimizacionSeoId` (la próxima optimización SEO
`programada` de ese cliente, si tiene una) y el botón usa ese id para
armar el link real (`/optimizaciones/{id}/registro`) — si no hay ninguna
pendiente (cliente sin SEO contratado, o con SEO pero nada programado
todavía por onboarding sin completar), el botón no se muestra en vez de
llevar a un 404. Verificado con Playwright contra Postgres local: Provetec
Mining (con una optimización SEO pendiente) muestra el botón, el link
apunta al id real, y el clic llega a la página de registro real, no a un
404; Tecny Stand (solo Ads, sin SEO contratado) no muestra el botón.
Typecheck, lint y los 17 tests de vitest en verde.

**El checklist de onboarding se crea al dar de alta, no al abrir la
ficha** — pedido explícito del usuario: "todos los clientes al darles de
alta se debe crear el checklist de onboarding automáticamente y las
listas de optimización, después vamos a refinar el checklist". Se
consultó el alcance antes de tocar nada, porque programar la primera
optimización sin esperar el onboarding revierte una protección explícita
del brief (§3.8: "la primera optimización no se programa hasta que los
ítems bloqueantes estén completos") — el usuario confirmó que solo quiere
el checklist inmediato; la traba sobre la primera optimización se
mantiene tal cual.

- `instanciarOnboarding` (`lib/data/onboarding.ts`) ahora se exporta y se
  llama desde `crearCliente` (`lib/data/clients-actions.ts`) justo
  después de insertar los servicios del cliente nuevo (la función decide
  qué plantillas aplican leyendo esos servicios, por eso el orden
  importa). Antes solo se llamaba perezosamente desde
  `getOnboardingCliente`, al abrir la ficha por primera vez — se mantiene
  como fallback idempotente (ya lo era: revisa `checklist_instances`
  existentes antes de insertar) para clientes viejos que nunca abrieron
  su ficha, y para cuando se agrega un servicio nuevo a un cliente
  existente.
- No cambia nada más: el checklist instanciado queda igual de "en
  progreso" con sus ítems en `pendiente`/`bloqueante` según la plantilla;
  `activarPrimeraOptimizacionSiCorresponde` sigue siendo el único que
  programa la primera optimización, y sigue exigiendo que los ítems
  bloqueantes estén completos (o que un admin lo fuerce).
- Verificado con Playwright contra Postgres local: se dio de alta un
  cliente de prueba nuevo con servicio SEO-AEO-GEO desde el formulario
  real ("Nuevo cliente"), y sin abrir la ficha después del alta (la
  redirección automática a la ficha no cuenta para esto — la instancia ya
  quedó creada dentro de la propia acción `crearCliente`, antes del
  `redirect()`, por el orden determinístico de ejecución) se confirmó
  directo en la base: 2 `checklist_instances` (`Onboarding común` +
  `Onboarding SEO · AEO · GEO`), ambas `en_progreso`, con sus ítems en
  `pendiente` — nada programado en `optimizations` todavía, como
  corresponde. Typecheck, lint y los 17 tests de vitest en verde. Cliente
  de prueba borrado (cascada a servicios/checklist) al terminar.

**Repositorio de prompts (§3.6)** — primer ítem real de Fase 4, a
pedido explícito del usuario ("dale avancemos con eso" tras preguntar
qué faltaba del plan inicial).

- **Modelo de datos ya existía, sin UI conectada**: la migración 0006 ya
  traía `prompts` (con `busqueda`, columna generada `tsvector` en
  español sobre título+contenido+notas, GIN-indexada) y `prompt_versions`
  — no hizo falta ninguna migración nueva. `lib/data/prompts.ts` (listar
  con filtro de categoría + búsqueda full-text vía
  `websearch_to_tsquery('spanish', …)`, ordenado por `ts_rank` cuando hay
  término de búsqueda; detalle; historial de versiones; listado de
  clientes activos para el selector de variables) y
  `lib/data/prompts-actions.ts` (`crearPrompt`, `editarPrompt`,
  `restaurarVersionPrompt`, `eliminarPrompt`, esta última exigiendo
  `rol = admin`, mismo patrón que el resto de acciones destructivas de
  la plataforma).
- **Versionado real** (§3.6: "cada edición guarda versión anterior"):
  `prompts.contenido`/`version` es siempre el estado vigente; cada
  edición archiva el contenido ANTERIOR en `prompt_versions` (con su
  número de versión viejo) antes de sobrescribir la fila de `prompts`
  con el contenido nuevo y `version + 1`. Restaurar una versión pasada
  sigue exactamente el mismo patrón (archiva la vigente, sube el
  número) — nunca reescribe el historial, restaurar es en sí misma otra
  edición más.
- **Nuevo ítem real del Sidebar** (`/prompts`, entre Ajustes e Informes
  — reemplaza el placeholder sin `href` que existía ahí). Lista con
  buscador (debounce 300ms) + filtro por categoría, ambos vía query
  params en la URL (mismo patrón que `CalendarioPage`/`ResultadosPage`,
  sin `useSearchParams` del lado cliente en el componente de filtros —
  sí lo usa por ser client component, pero el patrón de navegación es
  el mismo). Ficha de detalle con editor de todos los campos, panel de
  "Copiar con variables resueltas" (selector de cliente, resuelve
  `{{cliente}}`/`{{url}}`/`{{mes}}` y copia con `navigator.clipboard`) y
  panel de historial de versiones (ver contenido de una versión pasada,
  restaurar).
- **Bug real encontrado y corregido, mismo patrón ya documentado varias
  veces en el proyecto**: `NuevoPromptDrawer.tsx`/`FiltrosPrompts.tsx`/
  `PromptEditor.tsx` (client components) importaban la constante
  `CATEGORIAS_PROMPT` desde `lib/data/prompts.ts`, que a su vez importa
  `lib/db` (el cliente de `postgres`, que usa `fs`/`net`) — Next.js
  tiró `Module not found: Can't resolve 'fs'` al intentar incluir ese
  árbol en el bundle del navegador. Corregido extrayendo la constante a
  `lib/prompts-categorias.ts` (sin dependencias de servidor), que
  `lib/data/prompts.ts` re-exporta para el lado servidor y los tres
  componentes cliente importan directo.
- **Segundo bug real, mismo patrón ya documentado para
  `log_entries.creado_en`**: `prompts.actualizado_en` es `timestamptz`,
  no `date` — el parser de tipos de `lib/db.ts` solo intercepta el OID
  de `date`, así que llegaba como objeto `Date` de JS pese a que la
  interfaz TS decía `string`, y `PromptsListView.tsx` explotaba en
  `p.actualizadoEn.slice(0, 10)`. Corregido casteando en la consulta
  (`actualizado_en::date as actualizado_en` en `listarPrompts` y
  `getPrompt`); aplicado el mismo cuidado preventivo a
  `guardado_en` de `prompt_versions` en `getVersionesPrompt`
  (`to_char(… at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`, porque
  ese campo sí necesita hora además de fecha).
- **Tercer bug real, encontrado en la propia verificación visual con
  Playwright (no en el primer pase, en una revisión posterior de las
  capturas)**: tras una sola edición sobre un prompt recién creado (v1),
  la UI mostraba "Guardado — versión 3." en vez de "versión 2" — el
  dato en la base era correcto (v2, un solo registro en
  `prompt_versions`), el bug era solo de UI. Causa: `PromptEditor.tsx`
  calculaba el número a mostrar como `prompt.version + 1` a partir de la
  prop `prompt`, pero `router.refresh()` (llamado justo después de
  guardar, para refrescar el resto de la página) podía actualizar esa
  prop al nuevo valor real (ya v2) antes de que se pintara el mensaje de
  confirmación — sumando +1 sobre un número que ya era el nuevo.
  Corregido devolviendo el número de versión real desde la propia acción
  (`editarPrompt` ahora retorna `{ok, version}`) y mostrando ese valor
  directo, sin derivarlo de la prop.
- Verificado de punta a punta contra Postgres local + `next dev` real,
  logueado como admin (Marcel) vía Playwright: crear un prompt SEO desde
  el drawer, editar su contenido y confirmar "versión 2" (no "versión
  3", tras el fix del tercer bug) con el historial mostrando la v1
  original con fecha y autor correctos, copiar con variables resueltas
  (cliente Filtrocentro → "Copiado al portapapeles", con `{{cliente}}`/
  `{{url}}` resueltos), volver a la lista y confirmar el prompt visible
  con su versión y fecha correctas, y buscar por texto ("auditoría")
  confirmando que la búsqueda full-text lo encuentra. Cero errores de
  consola en las seis capturas. Typecheck, lint (en los archivos de esta
  ronda) y los 17 tests de vitest en verde. Prompt de prueba borrado de
  la base al terminar.
- **Falta:** vincular prompts a tipos de optimización (§3.6, último
  punto: "la optimización SEO mensual sugiere los prompts de su
  categoría") — no se construyó esta ronda; el modelo de datos ya tiene
  el enganche listo (`checklist_items_template.prompt_id`, nullable,
  desde la migración 0006) pero no existe todavía ningún editor de
  plantillas de checklist en la app para asignarlo desde la UI, así que
  requeriría esa pieza adicional primero.

**Flujo de aprobaciones (§3.11)** — a pedido explícito del usuario ("dale,
sigue con el flujo de aprobaciones").

- **Modelo de datos ya existía, sin UI ni lógica conectada**: la
  migración 0001 ya traía `approvals` (client_id, service_id NULL, tipo,
  descripcion, link, enviado_en, canal, estado, resuelto_en) y
  `approval_reminders` (approval_id, enviado_en); `optimizations` ya
  tenía `bloqueada_motivo` y el enum `optimizacion_estado` ya incluía
  `'bloqueada'` — ninguno de los dos se usaba en ningún lado del código.
  `lib/data/approvals.ts` (listar por cliente, próximas optimizaciones
  "bloqueables") y `lib/data/approvals-actions.ts` (`crearAprobacion`,
  `resolverAprobacion`, `registrarRecordatorioAprobacion`,
  `eliminarAprobacion`, esta última exigiendo `rol = admin`, mismo patrón
  que el resto de acciones destructivas). Constante de tipos
  (`creativo`/`presupuesto`/`copy`/`otro`) extraída a
  `lib/approvals-tipos.ts` (sin dependencias de servidor) desde el
  arranque, en vez de repetir el bug de fuga al bundle del cliente ya
  documentado varias veces — evitado, no encontrado esta vez.
- **`estado = 'sin_respuesta'` se calcula al consultar, no se guarda a
  mano** (migración `0014_approvals_optimizacion.sql`, vista
  `approvals_view`): mismo patrón sin-cron que `services_view`/
  `discounts_view` (§4.2) — cuando `estado = 'enviado'` y ya pasaron
  `settings.dias_alerta_aprobacion` días desde `enviado_en`, el
  `estado_efectivo` sale `'sin_respuesta'` sin que nadie lo haya marcado.
  Los server actions nunca escriben `'sin_respuesta'` directamente, solo
  `'enviado'` (por defecto) o `'aprobado'`/`'rechazado'` (resolución
  humana) — el valor computado es la única fuente de ese estado.
  **Bug real corregido de paso, encontrado leyendo el código existente
  antes de tocarlo**: el dashboard (`lib/data/dashboard.ts`) ya tenía una
  categoría de alerta "Aprobaciones sin respuesta" desde antes de esta
  ronda, pero filtraba directo `approvals.estado = 'sin_respuesta'` — un
  estado que nada en el código escribía nunca, así que la alerta
  automática que pide el brief ("alerta automática si lleva más de N
  días sin respuesta") en realidad nunca se disparaba sola, pese a
  existir la UI para mostrarla. Corregido apuntando esa consulta a
  `approvals_view.estado_efectivo` en vez de la columna cruda.
- **Una optimización puede bloquearse por una aprobación pendiente**
  (§3.11: "una optimización puede marcarse como bloqueada por aprobación
  pendiente, queda visible el motivo del atraso") — nueva columna
  `approvals.optimization_id` (misma migración 0014, nullable, aditiva).
  Al crear una aprobación, un checkbox opcional "Bloquea una
  optimización pendiente" (solo aparece si el cliente tiene alguna
  `programada`/`bloqueada`) pone esa optimización en estado `bloqueada`
  con `bloqueada_motivo` describiendo la aprobación; al resolver la
  aprobación (aprobado o rechazado), la optimización vuelve a
  `programada` y se limpia el motivo — nunca queda bloqueada para
  siempre por un registro ya resuelto. Nueva categoría de alerta en el
  dashboard, "Optimizaciones bloqueadas por aprobación", con el motivo
  completo visible (mismo criterio que el resto de categorías de
  `AlertasPanel.tsx`).
- **Nuevo panel en la ficha del cliente** (`AprobacionesPanel.tsx`,
  entre Descuentos y Reuniones): listar (pendientes primero), registrar
  una nueva (tipo, descripción, link/adjunto opcional, canal opcional,
  el checkbox de bloqueo si corresponde), aprobar/rechazar, "recordatorio
  enviado" (inserta en `approval_reminders`, sin cambiar estado — el
  brief lo pide como "opción de registrar el recordatorio enviado", no
  como una transición de estado), y eliminar (con confirmación,
  servidor exige admin igual que Descuentos — el botón se muestra
  siempre y el error de permiso lo devuelve la acción, mismo patrón que
  `DescuentosPanel`, no hace falta pasar el rol como prop).
- **Cada aprobación registrada o resuelta queda en la bitácora del
  cliente** (ClickUp real + interna, mismo patrón que el resto de
  acciones de `cliente-actions.ts` — este archivo tiene su propia copia
  de la función `registrarBitacora`, siguiendo la convención ya
  establecida en el proyecto de no compartir ese helper entre archivos
  de acciones).
- Verificado de punta a punta contra Postgres local + `next dev` real,
  logueado como admin (Marcel) vía Playwright, con datos reales de
  Provetec Mining: el dashboard mostró la alerta "Aprobaciones sin
  respuesta" del seed (Tecny Stand, calculada por la vista sin que nadie
  la marcara a mano) antes de tocar nada; se registró una aprobación
  nueva de tipo creativo bloqueando la optimización SEO pendiente del
  cliente — confirmado en la base: la optimización pasó a `bloqueada`
  con el motivo correcto, la bitácora (ClickUp real + interna) quedó
  `ok`; la nueva categoría de alerta "Optimizaciones bloqueadas por
  aprobación" apareció en el dashboard con el motivo completo; al
  aprobar la solicitud desde la ficha, la optimización volvió a
  `programada` con el motivo limpio y la aprobación quedó `aprobado`
  con `resuelto_en` de hoy — confirmado directo en la base, no solo en
  la UI. Cero errores de consola. Typecheck, lint (en los archivos de
  esta ronda) y los 17 tests de vitest en verde. Datos de prueba
  (aprobación de prueba) borrados de la base al terminar.
- Migración 0014 aplicada contra producción en una ronda posterior (ver
  más abajo, junto con 0013 y 0015).

**Reparto diario de campañas (nueva Regla B) + salida de Andrés + alerta
"sin conversiones ayer"** — pedido explícito del usuario, tres cambios
relacionados. Antes de tocar código se aclararon 4 puntos con
`AskUserQuestion`: reparto automático y parejo (bucket-fill, mismo criterio
que Regla A); viernes también puede tener campañas (ya no exclusivo de
SEO); Andrés desactivado y reasignado a Paulete (solo lo pendiente/futuro,
historial intacto); la alerta de conversiones usa datos cacheados, nunca
llamadas en vivo por carga del dashboard.

- **Regla B rediseñada** (`lib/scheduling/ads.ts`): cada servicio de Ads
  activo (Meta/Google, tratados por separado incluso del mismo cliente)
  se revisa una vez por semana en **su propio día de la semana asignado**
  (lunes a viernes), **sin hora fija** — reemplaza "todos los miércoles
  16:00". `asignarDiaSemanaAds()` es el mismo patrón bucket-fill estable
  que `asignarViernesOrdinal()` (Regla A): un servicio ya asignado nunca
  se mueve solo, los nuevos van al día con menos carga (empate → el día
  más bajo), sin tope máximo por día (no pedido, a diferencia del "máx. 2
  por viernes" de SEO). Persistido en `services.dia_semana_ads_asignado`
  (migración `0015`, mismo criterio que `viernes_ordinal_asignado`).
  `lib/scheduling/dates.ts` expone `weekdayDatesOfMonth` (antes privada,
  usada fija en 5 para `fridaysOfMonth`) para cualquier día 1-5.
- **Reprogramación por feriado generalizada**: `juevesSiguiente()`
  (`lib/scheduling/holidays.ts`) asumía que Ads siempre caía en miércoles
  y avanzaba un día fijo sin revisar si el destino también era feriado —
  bug menor preexistente, encontrado leyendo el código antes de tocarlo.
  Reemplazada por `diaHabilSiguiente()`, genérica: avanza de a un día
  saltando fin de semana y feriados, aplicable al día que le toque a
  cada servicio (ej. un viernes feriado ahora salta al lunes siguiente,
  no a un jueves fijo que ya no tiene sentido).
- **Dos call sites reales actualizados**, no uno: `lib/scheduling/engine.ts`
  `construirCalendarioMes()` (usado solo por `scripts/seed.ts`) y —el
  camino real de producción— `lib/data/onboarding-actions.ts`
  `activarPrimeraOptimizacionSiCorresponde()`, que ya resolvía el ordinal
  de SEO inline antes de generar; se agregó el mismo bloque para Ads
  (traer servicios activos con día ya asignado, correr
  `asignarDiaSemanaAds`, persistir, recién ahí generar la primera
  optimización) — sin este paso, un servicio de Ads nuevo no habría
  generado nada.
- **ClickUp sync** (`lib/clickup/client.ts`): sin `horaProgramada` (Ads,
  ahora la norma), la tarea se crea con `due_date_time`/`start_date_time`
  en `false` (fecha sola) en vez de caer a una hora inventada. SEO
  conserva su hora fija de mediodía, sin cambios.
- **UI ya estaba lista para esto, no hizo falta reestructurarla**:
  `lib/data/bloque.ts` `getBloqueDelDia` (renombrado de
  `getBloqueMiercoles`) ya filtraba por `fecha_programada`, no por
  "miércoles" — funciona igual para cualquier día. Solo se actualizó
  copy hardcodeada ("miércoles 16:00") en `BloqueView.tsx`/
  `CalendarioView.tsx`. El dashboard "Hoy"/"Esta semana" y `MonthGrid`
  tampoco necesitaron cambios — ya eran genéricos por fecha y ya
  manejaban `hora` nula sin romper.
- **Salida de Andrés** (migración `0015`): nueva columna `users.activo`
  (no existía ningún concepto de activo/inactivo, ni UI de administración
  de usuarios en el proyecto — se resolvió por SQL, igual que el resto de
  datos de producción tocados directo esta sesión). `listResponsables()`
  filtra `where activo` — deja de ofrecerlo para trabajo nuevo sin tocar
  lo ya asignado. Reasignados a Paulete: `services.responsable_id` (para
  que las optimizaciones nuevas nazcan con el responsable correcto) y
  `optimizations.responsable_id` de las **no realizadas todavía**
  (`programada`/`bloqueada`/`atrasada`) — el historial ya `realizada` y
  la bitácora quedan con el nombre de Andrés, intactos. Paulete ya
  existía como usuario real con `clickup_user_id` mapeado desde antes
  (migración `0009`) — no hizo falta nada de ClickUp para él; Andrés
  seguía deliberadamente sin mapear ahí (su email no calzaba), así que
  desactivarlo no rompe nada.
- **Alerta "sin conversiones ayer"** (dashboard, roja, primera de la
  lista): nuevo cron diario `snapshot-conversiones-ayer`
  (`vercel.json`, 11:00 UTC, ~07:00 Chile, antes que los otros dos crons
  existentes) + `lib/metricas/conversiones-ayer.ts` — única llamada en
  vivo del feature: por cada servicio Ads activo con su config cargada,
  guarda un snapshot de "ayer" (`periodo_inicio = periodo_fin`, un solo
  día) vía `conCacheDeSnapshot` — combinación de período que ningún otro
  llamador usa hoy (todos piden rangos de 14/28/90 días o mes calendario),
  así que no colisiona con los snapshots agregados ya existentes bajo la
  misma clave. El dashboard (`lib/data/dashboard.ts`) solo **lee** el
  snapshot más reciente de ese tipo por servicio — sigue siendo 100%
  Postgres, cero llamadas a Meta/GA4 por carga, mismo criterio ya
  establecido tras el bug de fan-out de Resultados/Gonfernic. Sin
  snapshot de ayer todavía (cron no corrió, o servicio sin config) →
  no alerta, mejor un falso negativo que un falso positivo.
- **Confirmado antes de sumar un tercer cron**: se verificó por
  búsqueda web que Vercel levantó el límite de cantidad de cron jobs a
  100 por proyecto en todos los planes (enero 2026) — el plan Hobby solo
  sigue limitando la *frecuencia* a una vez al día por cron, ya respetada
  por los tres. Sin este chequeo, el tercer cron podría haber roto el
  deploy si el límite viejo (históricamente 2) siguiera vigente.
- Verificado de punta a punta contra Postgres local + `next dev` real +
  Playwright, logueado como Marcel: tras aplicar la migración y re-sembrar,
  los 3 servicios de Ads reales del seed quedaron en 3 días distintos
  (lunes/martes/miércoles, reparto parejo confirmado en la base) con
  `responsable_id` = Paulete y Andrés `activo = false`; 14 optimizaciones
  de Ads en septiembre repartidas Mon/Tue/Wed sin `hora_programada`
  (antes: 15, todas miércoles); el calendario mensual muestra "Bloque
  Ads · 1" en cada día correspondiente con la leyenda actualizada; el
  bloque de un lunes (no miércoles) renderiza igual que antes; "Esta
  semana" del dashboard lista cada cliente de Ads en su día real sin
  mostrar una hora rota. Insertado un `metric_snapshot` de prueba
  (`periodo_inicio=periodo_fin=ayer`, `resultados:0`) para Tecny Stand ·
  Meta Ads → la nueva alerta "Sin conversiones ayer" apareció primera en
  el panel con el detalle correcto. El cron nuevo devuelve 401 sin auth,
  mismo comportamiento que los otros dos (sin `CRON_SECRET` configurado
  en este entorno, igual que siempre). Cero errores de consola en las
  cinco capturas. Typecheck, lint (en los archivos de esta ronda) y los
  21 tests de vitest en verde (17 base + 4 nuevos de `lib/scheduling/`,
  reescritos para el reparto por día de semana en vez de "5 miércoles").
  Datos de prueba (snapshot) limpiados de la base al terminar.
- Migración 0015 aplicada contra producción en la ronda siguiente (ver
  más abajo) — el usuario compartió un token nuevo de Management API.

**Migraciones 0013/0014/0015 aplicadas contra producción** — el usuario
compartió un token nuevo de Management API de Supabase (el anterior
había expirado). Antes de aplicar nada se revisó qué había realmente en
producción (`select nombre from _migrations`) en vez de confiar en lo
documentado en rondas anteriores — **corrección al registro**: la
migración `0013_google_ads_ga4_property.sql` se había dado por
"aplicada contra producción" en la ronda de esa fecha, pero la consulta
real mostró que producción solo tenía hasta `0012` — quedaba sin
aplicar, igual que `0014` y `0015`. No se pudo determinar la causa (el
token de esa ronda pudo haber apuntado a un proyecto distinto, o el
paso de verificación de esa ronda no confirmó contra la base real) —
documentado acá para que quede claro que "aplicada" en una ronda
anterior no se puede dar por hecho sin re-verificar.

- Las tres migraciones (`0013`, `0014`, `0015`) se aplicaron en orden vía
  `POST /v1/projects/{ref}/database/query` de la Management API,
  registrando cada una en `_migrations` después de correr limpio —
  mismo mecanismo ya usado en rondas anteriores, esta vez confirmado con
  una relectura de `_migrations` al final mostrando las 15 migraciones
  completas.
- **Backfill de `dia_semana_ads_asignado` para los 8 servicios de Ads
  reales ya existentes en producción** (Provetec Mining, Tecny Stand ×2,
  Gonfernic, Artimed, Comercial Loyola ×3 — este último nombre repetido
  porque son 3 clientes distintos con el mismo nombre, dato preexistente,
  no tocado): la migración 0015 solo agrega la columna, no asigna
  valores a servicios ya existentes — la asignación perezosa en
  `onboarding-actions.ts` solo se dispara para un servicio que **todavía
  no tiene ninguna optimización** (`not exists (select 1 from
  optimizations...)`), condición que ningún servicio real cumple hoy.
  Sin este backfill manual, los 8 servicios reales habrían quedado con
  `dia_semana_ads_asignado = null` indefinidamente. Corrido a mano con
  el mismo criterio bucket-fill del código (orden por `creado_en`,
  módulo 5) — quedaron parejos: 2 en lunes, 2 en martes, 2 en miércoles,
  1 en jueves, 1 en viernes. Confirmado también que la reasignación de
  Andrés → Paulete de la migración 0015 sí afectó filas reales: los 8
  servicios de Ads en producción muestran `responsable = Paulete` (uno,
  Gonfernic · Google Ads, sin responsable — así estaba antes, no
  relacionado con Andrés).
- **Nota real, no resuelta esta ronda**: sigue sin existir en producción
  un mecanismo que genere la optimización semanal siguiente de cada
  servicio de Ads (gap ya documentado en rondas anteriores — hoy solo
  existe en `scripts/seed.ts`). El backfill de arriba deja el día
  asignado listo, pero hasta que exista esa generación semanal real,
  los servicios reales no van a acumular automáticamente nuevas
  optimizaciones futuras — quedó exactamente donde ya estaba, solo que
  ahora con el día correcto pre-asignado para cuando se construya esa
  pieza.
- No se disparó ningún redeploy de Vercel desde esta sesión (el token
  compartido es de Supabase, no de Vercel) — se asume que el código ya
  está desplegado desde el push a `main` de la ronda anterior (el
  proyecto tenía el deploy automático por push ya reconectado, según
  quedó documentado en la integración de Google OAuth). No se pudo
  confirmar el estado del deploy en sí desde este entorno.

**Limpieza real de datos de prueba en producción + bug real: no había
forma de registrar una optimización de Ads desde la ficha del cliente**
— dos reportes del usuario tras ver el calendario en vivo.

- **"El calendario aún muestra los miércoles 16:00"**: las migraciones de
  la ronda anterior solo tocaron `services.dia_semana_ads_asignado`
  (para que las optimizaciones *nuevas* nazcan con el día correcto) —
  nunca reprogramaron las optimizaciones que **ya existían** en
  `optimizations`, creadas antes del cambio con la lógica vieja. Al
  revisar producción se encontraron 41 filas de Ads (Tecny Stand,
  Provetec Mining), todas en miércoles consecutivos desde el 1 de julio
  hasta el 30 de septiembre, sin faltar ninguna — un patrón demasiado
  perfecto para ser trabajo real acumulado (nadie deja 13 semanas
  seguidas de optimizaciones sin registrar); todo indica que quedaron
  sembradas en una ronda anterior (mismo patrón que el alta manual de
  Gonfernic) y nunca se limpiaron. El usuario confirmó que eran basura
  de prueba.
  - Las **3 filas genuinamente futuras** (semana del 28 sep-2 oct) se
    reprogramaron a mano al día correcto de cada servicio (`Provetec
    Mining · Google Ads` → lunes 28, `Tecny Stand · Meta Ads` → martes
    29, `Tecny Stand · Google Ads` → miércoles 30, sin hora), tanto en
    la base como en las 3 tareas reales de ClickUp correspondientes
    (`PUT /task/{id}` con `due_date_time:false`).
  - Las **41 filas viejas** (1 jul-23 sep, 26 con tarea real de ClickUp
    asociada) se eliminaron por completo: primero las 26 tareas en
    ClickUp (`DELETE /task/{id}`, todas 204), después las filas de
    `optimizations` (con `using services` para filtrar por tipo Ads) —
    los `reschedules`/`checklist_instances` asociados se fueron en
    cascada (FK `on delete cascade` desde la migración 0001); los
    `log_entries` que las referenciaban quedaron intactos, solo se les
    limpió la referencia (`on delete set null`).
- **Segundo bug real, encontrado al investigar por qué el usuario nunca
  pudo registrar una optimización de Ads**: el botón "Registrar
  optimización" de la ficha del cliente (`ClienteView.tsx`) **solo
  existía para SEO** — armado con `cliente.proximaOptimizacionSeoId`,
  sin ningún equivalente para Ads. La decisión original (documentada en
  un comentario del código: "SEO se registra desde acá, Ads se registra
  desde el bloque de miércoles") asumía que el equipo sabía de memoria
  que Ads se revisaba siempre el mismo día fijo — con el reparto diario
  de la ronda anterior, cada cliente tiene un día distinto y ya no hay
  ningún lugar en la ficha que diga cuál ni lleve ahí. Corregido:
  `getClienteDetalle` (`lib/data/cliente-detalle.ts`) ahora trae también
  `proximaOptimizacionAdsFecha` (la fecha de la próxima optimización de
  Ads `programada` del cliente, sin filtrar por servicio — el bloque
  agrupa por fecha, no por servicio); `ClienteView.tsx` agrega un
  segundo botón "Registrar Ads · {fecha}" que lleva directo a
  `/optimizaciones/bloque/{fecha}`, junto al de SEO — ambos pueden
  aparecer a la vez si el cliente tiene los dos servicios, o el que
  corresponda si solo tiene uno.
- Verificado de punta a punta contra Postgres local + `next dev` real +
  Playwright, logueado como Marcel: Provetec Mining (SEO + Google Ads)
  muestra ambos botones a la vez, "Registrar Ads · 3 ago 2026" lleva al
  bloque real de esa fecha con el servicio correcto listo para
  completar; Tecny Stand (solo Ads) muestra únicamente el botón de Ads,
  sin el de SEO. Cero errores de consola. Typecheck, lint y los 21 tests
  de vitest en verde. La limpieza de datos (41 filas + 26 tareas de
  ClickUp) se hizo directo contra producción vía la Management API de
  Supabase y la API real de ClickUp — no contra Postgres local, no había
  nada que limpiar ahí.

**Rol de Paulete corregido a admin + limpieza de la carga masiva de
clientes** — pedido explícito del usuario ("mi usuario siempre debe ser
admin") tras notar que sus acciones de admin (finalizar cliente, eliminar
descuento, etc.) fallaban. Producción tenía a Paulete como `miembro` desde
el seed original — corregido a `rol = 'admin'` vía la Management API de
Supabase (`update users set rol = 'admin' where email =
'paulete@bigbuda.com'`). Aparte, el usuario reportó "Comercial Loyola
quedó 2 veces" tras cargar todos los clientes reales — la base real
mostró 3 registros idénticos (no 2), creados en segundos el 16 de
septiembre, cada uno con un solo servicio Meta Ads sin optimizaciones ni
ningún otro dato en ninguna otra tabla — imposible distinguir cuál era
"el real" porque no había ninguna diferencia real entre ellos. Se
conservó el más antiguo y se eliminaron los otros 2 (`clients` tiene
`on delete cascade` hacia todas sus tablas dependientes, confirmado antes
de borrar); se confirmó que no quedan más nombres duplicados en toda la
base. La misma carga masiva trajo clientes nuevos sin `dia_semana_ads_asignado`/
`viernes_ordinal_asignado` (El Jardinero y PropChile para Ads; CICCOF,
Calas, Nibec y AFP Capital para SEO) — asignados a mano con el mismo
criterio bucket-fill del motor real (orden por `creado_en`, empate al día/
viernes con menos carga), mismo procedimiento ya usado para el backfill
de los 8 servicios de Ads originales.

**Offboarding (§3.12) — checklist de cierre cuando un cliente cancela sus
servicios**, a pedido explícito del usuario: "Hagamos lo del 3.12 para
marcar los clientes que se dieron de baja". Hasta esta ronda, "Salida de
cliente" (`registrarSalidaCliente`, ya existía desde Fase 1) solo cambiaba
`clients.estado` a `finalizado` — sin checklist de cierre, sin registro en
bitácora, sin forma de reactivar ni de gestionar los datos del contacto
(Ley 21.719).

- **Migración `0016_offboarding.sql`**: mismo patrón que el onboarding
  (§3.8, migración 0003) — 4 plantillas de checklist tipo `offboarding`
  (común: informe final entregado*, cliente notificado formalmente*,
  bitácora archivada; SEO: accesos a GA4/Search Console/CMS revocados;
  Meta Ads y Google Ads: campañas pausadas/transferidas* + acceso a la
  cuenta revocado — los `*` son bloqueantes, aunque a diferencia de
  onboarding el checklist de cierre no bloquea ninguna acción del sistema,
  es solo trazabilidad). Además, `clients.datos_retenidos_nota` (texto
  libre) y `clients.contacto_anonimizado_en` (timestamptz) para la
  retención/eliminación de datos que pide el brief.
- **`lib/data/offboarding.ts`** (nuevo, espejo de `onboarding.ts`):
  `getOffboardingCliente` lee el checklist ya instanciado (no instancia
  nada perezosamente al abrir la ficha, a diferencia de onboarding — acá
  el disparador es un evento explícito); `instanciarOffboarding` crea las
  instancias para los tipos de servicio que el cliente tiene (activos o
  pausados — al cerrar puede que ya estén pausados a mano), idempotente
  por plantilla igual que su contraparte de onboarding.
  `registrarSalidaCliente` (`lib/data/clients-actions.ts`) ahora llama a
  `instanciarOffboarding` justo después de marcar `finalizado`, y registra
  la baja en la bitácora (ClickUp real + interna) — antes no dejaba
  ningún rastro en la bitácora.
- **Nueva `reactivarCliente`** (`lib/data/clients-actions.ts`, admin,
  mismo patrón de control de acceso que el resto de acciones
  destructivas): §3.12 pide poder reactivar conservando el historial —
  antes no existía ningún camino para volver de `finalizado` a `activo`
  salvo tocar la base a mano. Solo cambia el estado; no reabre servicios
  pausados ni restaura el contacto si ya se eliminó a solicitud (eso se
  reingresa a mano desde "Editar cliente").
- **`OffboardingPanel.tsx`** (nuevo, reemplaza a `OnboardingPanel` en la
  ficha cuando `cliente.estado === 'finalizado'` — nunca se muestran los
  dos a la vez): checklist con el mismo patrón visual (anillo de
  progreso, toggle por ítem), más dos secciones nuevas propias de cierre:
  - **Retención de datos**: nota de texto libre (`marcarRetencionDatos`,
    admin) sobre qué se conserva (historial de trabajo, informes, según
    el brief) — no es una decisión automática del sistema, la registra el
    equipo caso a caso.
  - **Eliminar datos del contacto (Ley 21.719)** (`eliminarDatosContactoCliente`,
    admin, con confirmación explícita en la UI): sobrescribe
    `contacto_nombre`/`contacto_email`/`contacto_telefono` y marca
    `contacto_anonimizado_en` — **solo permitido sobre un cliente ya
    `finalizado`** (chequeado también server-side, no solo oculto en la
    UI), para que no se pueda borrar por error el contacto de alguien con
    quien la agencia sigue operando. El historial operativo
    (`optimizations`, `log_entries`, `reports`) queda intacto a propósito
    — la Ley 21.719 pide poder borrar datos personales del contacto, no
    el registro de trabajo realizado.
- **`ClienteHeader.tsx`**: el badge de estado solo cubría `activo` — un
  cliente `pausado` o `finalizado` no mostraba ninguna etiqueta, bug
  menor preexistente encontrado al implementar esto. Agregados los
  badges de `pausado` (ámbar) y `finalizado` (rojo), más el botón
  "Reactivar cliente" (solo visible si `finalizado`, mismo patrón de
  "el botón se muestra siempre y el error de permiso lo devuelve la
  acción" ya usado en `DescuentosPanel`/`AprobacionesPanel`).
- Cada acción de este flujo (dar de baja, reactivar, actualizar retención,
  eliminar datos del contacto, completar el checklist de cierre) queda
  registrada en la bitácora del cliente (ClickUp real + interna), mismo
  criterio que el resto de la plataforma — antes de esta ronda, dar de
  baja a un cliente no dejaba ningún rastro.
- Verificado de punta a punta contra Postgres local + `next dev` real +
  Playwright, logueado como Marcel (admin), con Provetec Mining (SEO +
  Google Ads, real del seed): "Salida de cliente" desde `/clientes` marcó
  `finalizado` e instanció 8 ítems de checklist (3 comunes + 3 SEO + 2
  Google Ads — sin plantilla de Meta Ads porque el cliente no tiene ese
  servicio); en la ficha, `OffboardingPanel` reemplazó a `OnboardingPanel`
  con el badge "Finalizado" y el botón "Reactivar cliente" visibles;
  marcar 3 ítems bloqueantes llevó el checklist a 38% con la bitácora
  registrando cada cambio; "Eliminar datos del contacto" reemplazó nombre/
  email/teléfono y mostró "Eliminados el 25 sep 2026" en vez del botón;
  "Reactivar cliente" devolvió el badge a "Activo" y `OnboardingPanel`
  volvió a mostrarse, con el contacto todavía anonimizado (comportamiento
  esperado, documentado arriba) y la bitácora completa de las 4 acciones
  visible en orden. Cero errores de consola en las cuatro capturas.
  Typecheck, lint y los 21 tests de vitest en verde (sin tests nuevos —
  este cambio no toca el motor de scheduling). Cliente de prueba revertido
  a su estado original con `npm run db:seed` al terminar (las plantillas
  de `checklist_templates` no se truncan en el reseed, quedan como datos
  de referencia permanentes). Migración 0016 aplicada contra producción
  vía la Management API de Supabase (4 plantillas de offboarding
  confirmadas, `_migrations` muestra las 16 migraciones completas) —
  ningún cliente real está `finalizado` todavía en producción, así que no
  hizo falta backfill de checklist para clientes existentes.

**Rol de Paulete: explicado por qué "seguía sin dejarlo finalizar" pese al
UPDATE en producción** — el usuario reportó que el botón seguía dando
"Solo un administrador puede finalizar un cliente." después de que se le
cambió el rol a admin en la base. Causa: `signSession({userId, rol,
nombre, exp})` (`lib/auth/actions.ts`) graba el rol **dentro de la cookie
firmada** en el momento del login — `requireUser()`
(`lib/auth/server.ts`) solo verifica/decodifica esa cookie, nunca vuelve a
consultar `users.rol` en cada request. Un cambio de rol en la base no se
refleja hasta la próxima vez que esa persona inicia sesión. No es un bug:
es el trade-off esperado de una cookie de sesión firmada (evita una
consulta a la base en cada request) — se le explicó al usuario que debía
cerrar sesión y volver a entrar para que se emitiera una cookie nueva con
`rol: admin`. No se tocó código esta ronda.

**"Salida de cliente" ahora pregunta los ítems bloqueantes en el mismo
drawer, no después en la ficha** — pedido explícito del usuario tras dar
de baja a un cliente real: "no me preguntó nada al salir: si se bajaron
las campañas, si se mandó el informe final, etc". Se confirmó con
`AskUserQuestion` (opción elegida: preguntar en el momento, bloqueando
la confirmación hasta marcar todo) en vez de las otras dos alternativas
(solo redirigir al checklist después, o dejarlo como estaba).

- `lib/offboarding-items.ts` (nuevo, sin dependencias de servidor):
  `itemsBloqueantesSalida(serviciosTipos)` devuelve el texto exacto de
  los ítems bloqueantes reales de `0016_offboarding.sql` — "Informe final
  entregado" y "Cliente notificado formalmente" (comunes a todo cliente)
  más "Campañas Meta Ads pausadas o transferidas" / "Campañas Google Ads
  pausadas o transferidas" solo si el cliente tiene ese servicio. SEO no
  aporta ningún ítem bloqueante (coincide con la plantilla: sus 3 ítems
  son informativos, no bloqueantes). Texto hardcodeado a propósito, mismo
  criterio que `SERVICE_LABEL` ya vive duplicado en este mismo componente
  — evita una ida y vuelta a la base solo para mostrar un checklist
  estático de 2-4 líneas fijas.
- **`AjusteDrawer.tsx`**: el paso "Salida de cliente" ahora recibe
  `clientes` con sus `serviciosTipos` (antes solo `{id, nombre}` —
  `ClientesListView.tsx` pasa la lista completa en vez de recortarla) y
  arma los checkboxes bloqueantes según el cliente elegido, reseteados al
  cambiar de cliente. El botón "Registrar salida" queda `disabled` hasta
  que todos estén marcados — un campo oculto `bloqueantesConfirmados`
  lleva el resultado al server action.
- **`registrarSalidaCliente`** (`lib/data/clients-actions.ts`) vuelve a
  calcular los mismos bloqueantes server-side (mismo criterio de no
  confiar solo en la UI ya usado en el resto de acciones destructivas de
  la plataforma) y rechaza la acción si `bloqueantesConfirmados !== "on"`
  — defensa real, no cosmética: sin este chequeo, alguien podría llamar
  la action directo (o con JS deshabilitado) saltándose el gate del
  botón.
- **`instanciarOffboarding`** (`lib/data/offboarding.ts`) acepta
  `marcarBloqueantesCompletados` — cuando la salida ya confirmó los
  bloqueantes en el drawer, esos ítems nacen `completado` en vez de
  `pendiente` (el resto —bitácora archivada, accesos por revocar— sigue
  naciendo `pendiente`, para completarse después desde `OffboardingPanel`
  en la ficha). La bitácora del cliente ahora detalla exactamente qué se
  confirmó al salir, no solo "se instanció el checklist".
- **Bug real encontrado en la propia verificación, no en el código de
  esta ronda**: al re-probar contra Postgres local, `checklist_items_template`
  tenía 0 filas para las 4 plantillas de offboarding pese a que
  `checklist_templates` sí tenía las 4 y `_migrations` marcaba `0016`
  como aplicada — el archivo de migración es correcto (se confirmó
  insertando las mismas filas a mano sin error, y producción sí tiene las
  10 filas esperadas, verificado por separado vía la Management API de
  Supabase). La causa exacta en el Postgres local no se pudo determinar
  con certeza (no bloqueó nada real, solo el entorno de prueba de esta
  sandbox) — se dejó documentado en vez de investigarlo más a fondo,
  reinsertando las 10 filas a mano en local para poder seguir probando.
  **Producción no está afectada.**
- **Efecto colateral real de probar con un cliente real del seed (Provetec
  Mining) en vez de uno sintético**: como `CLICKUP_API_TOKEN` en
  `.env.local` sigue siendo el token real incluso con `DATABASE_URL`
  apuntando a Postgres local, la prueba de punta a punta escribió dos
  entradas reales "Cliente dado de baja" en la página real de ClickUp de
  Provetec Mining ("Provetec Mining · Bitácora Kaizen", dentro del Doc
  compartido real de la agencia) — a diferencia de rondas anteriores, acá
  no se podía borrar la página completa (ya existía con contenido real
  antes de esta prueba, no era una página nueva creada por el test).
  Corregido agregando una entrada de corrección real a esa misma página
  ("⚠️ Corrección — prueba de desarrollo... Provetec Mining sigue
  activo") para que el equipo no se confunda si la ve. **Lección para
  rondas futuras**: cuando la prueba escribe a la bitácora real de
  ClickUp, usar un cliente de prueba sintético (creado y borrado en la
  misma ronda), nunca un cliente real del seed, aunque sea contra
  Postgres local — el token de ClickUp no distingue de dónde viene la
  llamada.
- Verificado de punta a punta contra Postgres local + `next dev` real +
  Playwright, logueado como Marcel (admin): con Provetec Mining (SEO +
  Google Ads) el drawer mostró exactamente 3 checkboxes (los 2 comunes +
  el de Google Ads, sin el de Meta Ads ni ninguno de SEO); el botón quedó
  deshabilitado sin marcar nada y con solo 1 de 3 marcado, y se habilitó
  recién con los 3; al confirmar, la ficha mostró "Cierre del cliente"
  38% completado (3 de 8) con exactamente esos 3 ítems ya en verde y el
  resto pendiente, y la bitácora con el detalle de lo confirmado. Cero
  errores de consola. Typecheck y lint en verde; los 21 tests de vitest
  no se tocaron (este cambio no toca el motor de scheduling, no hacía
  falta agregar tests nuevos). Datos de prueba (checklist, estado del
  cliente, bitácora interna) revertidos en la base local al terminar; la
  entrada de corrección en ClickUp queda a propósito como registro
  permanente de que las dos anteriores fueron ruido de prueba.

**Bug real reportado por el usuario — "traté de ejecutar el checklist pero
la plataforma se quedó pensando eternamente"**: causa raíz encontrada, no
específica de offboarding — un problema **sistémico** en cómo la
plataforma escribe a ClickUp desde acciones del servidor.

- `clickupFetch` (§4.3) reintenta hasta 4 veces con backoff exponencial
  cuando ClickUp devuelve 5xx (confirmado empíricamente en rondas
  anteriores que la API real de ClickUp lo hace seguido) — cada intento
  con timeout de 10s, así que el peor caso de una sola llamada es
  ~10s × 4 + backoffs ≈ 30-40s. El problema real: **todas** las acciones
  que escriben a la bitácora o crean/actualizan una tarea de ClickUp
  hacían `await` sobre ese resultado antes de devolver algo a la UI — el
  botón (o el checklist) se quedaba "pensando" ese tiempo completo cada
  vez que ClickUp estaba lento, y algunos flujos (completar el checklist
  de onboarding con 2+ servicios nuevos, por ejemplo) encadenan *varias*
  llamadas a ClickUp seguidas, multiplicando la espera. En producción, si
  el plan de Vercel tiene un límite de duración de función más corto que
  eso, la función además podía cortarse a la mitad, dejando la petición
  del navegador esperando una respuesta que nunca llega — el "eternamente"
  literal que reportó el usuario.
- **Corregido con `after()` de Next.js** (`import { after } from
  "next/server"`, estable desde Next 15, nunca usado antes en el
  proyecto): cada acción ahora inserta la fila (`log_entries` o
  `optimizations`) como `pendiente_sync` de inmediato — ya era el
  comportamiento existente para el caso de fallo — y agenda el intento
  real de sync a ClickUp con `after()`, que Vercel corre *después* de
  enviarle la respuesta al navegador (vía `waitUntil` por debajo). El
  usuario ve la UI responder casi al instante siempre; si ClickUp
  responde bien, la fila pasa a `ok` unos segundos después sin que nadie
  lo note; si falla, queda en `pendiente_sync` exactamente como ya
  preveía el diseño original (§3.3: "la bitácora interna siempre existe
  como espejo... un job de reintento lo sincroniza después") — el cron
  `reintentar-sync` la recoge. Ningún comportamiento visible cambia salvo
  la velocidad de respuesta.
- **8 archivos corregidos, todas las copias del mismo patrón** (el
  proyecto no comparte el helper `registrarBitacora` entre archivos de
  actions, por convención ya establecida — así que el mismo fix se
  replicó en cada copia): `lib/data/offboarding-actions.ts` (el hang real
  reportado — el último ítem del checklist de cierre dispara la bitácora
  "Cierre del cliente completado"), `lib/data/onboarding-actions.ts`
  (mismo patrón pero peor: `activarPrimeraOptimizacionSiCorresponde` hace
  un `syncOptimizationTaskToClickUp` **por cada servicio nuevo** dentro de
  un `for`, así que completar el checklist de onboarding con SEO + Ads
  podía encadenar 2-3 llamadas seguidas — el candidato más probable a lo
  que el usuario reportó, si "el checklist" era el de onboarding y no el
  de cierre), `lib/data/clients-actions.ts`, `lib/data/cliente-actions.ts`,
  `lib/data/approvals-actions.ts`, `lib/data/registro-seo-actions.ts`
  ("Guardar registro" de una optimización SEO — bitácora + tarea de la
  próxima optimización), `lib/data/informes-actions.ts` ("Registrar
  envío" de un informe), y `lib/data/calendario-actions.ts`
  (`reasignarViernesSeo` — el drag & drop del calendario también hacía
  este mismo `await` bloqueante sobre la actualización de la tarea en
  ClickUp).
- Verificado de punta a punta contra Postgres local + `next dev` real +
  Playwright, midiendo el tiempo de respuesta real de cada server action
  (interceptando las peticiones `POST` con header `Next-Action`) en vez de
  solo mirar la UI: con Provetec Mining, "Registrar salida" (con
  instanciación completa del checklist de cierre + bitácora real a
  ClickUp) respondió en 578ms; los 5 toggles de ítems del checklist de
  cierre —incluido el último, que dispara la bitácora "Cierre del cliente
  completado"— respondieron todos entre 130-195ms. Confirmado por
  separado en la base que ambas entradas de bitácora ("Cliente dado de
  baja" y "Cierre del cliente completado") terminaron con `sync_status =
  'ok'` y su `clickup_page_id` real poco después — prueba de que el sync
  en segundo plano sí corrió y completó, solo que sin bloquear la
  respuesta. Typecheck y lint en verde en los 8 archivos; los 21 tests de
  vitest no se tocaron (este fix no toca lógica de negocio, solo el
  momento en que se ejecuta la llamada de red). Escribió, otra vez, dos
  entradas reales de prueba en la página de bitácora real de Provetec
  Mining en ClickUp — corregidas con una segunda nota de aclaración, mismo
  criterio que la ronda anterior. Datos de prueba revertidos en la base
  local al terminar.

**Dos gaps reales de Fase 2, cerrados a pedido explícito del usuario**
("veamos lo que queda pendiente de la fase 2"): ambos documentados hace
tiempo en este archivo y nunca resueltos — cerrar la tarea de ClickUp al
completar una optimización, y generar automáticamente la siguiente
optimización semanal de un servicio de Ads (hasta ahora solo existía en
`scripts/seed.ts`, nunca en producción).

- **`cerrarTareaOptimizacionEnClickUp`** (`lib/clickup/client.ts`, nueva):
  no existe un estado "Cerrado" universal — cada lista de ClickUp tiene
  sus propios nombres (mismo motivo por el que el webhook de §3.5 usa
  `status.type === 'closed'` en vez de un nombre fijo) — así que la
  función consulta los `statuses` reales de la lista de la tarea y usa el
  primero con `type: 'closed'`, en vez de adivinar "Completado"/"Done".
  Si la tarea ya estaba cerrada a mano en ClickUp, no hace nada. Enganchada
  vía `after()` (mismo patrón de la ronda anterior, para no bloquear la UI)
  en los dos lugares donde una optimización pasa a `realizada`:
  `guardarRegistroSeo` (`lib/data/registro-seo-actions.ts`) y
  `completarServicioBloque` (`lib/data/bloque-actions.ts`, el botón
  "Completar servicio" del bloque de Ads).
- **Generación automática de la próxima optimización de Ads**
  (`completarServicioBloque`): a diferencia de SEO —que deja al equipo
  editar la fecha propuesta al registrar—, Ads con Regla B ya tiene el día
  de la semana fijo por servicio (`dia_semana_ads_asignado`), así que la
  próxima fecha es 100% determinística: la misma semana siguiente
  (`fecha + 7 días`), reprogramada con `diaHabilSiguiente` si cae en
  feriado. Se genera la fila `programada` y se agenda su tarea de ClickUp
  con `after()`, mismo patrón que ya usaba `guardarRegistroSeo` para SEO.
  Un servicio pausado no genera nada nuevo (mismo criterio `not pausado`
  que el resto del motor de scheduling). **Con este cambio ya no hace
  falta ningún cron nuevo para este gap**: la recurrencia se sostiene sola
  — cada "Completar servicio" real dispara la generación de la siguiente,
  igual que el registro SEO ya hacía.
- Verificado de punta a punta contra Postgres local + `next dev` real +
  **ClickUp real** (no solo la base): se creó una tarea real de prueba
  para una optimización de Google Ads de Provetec Mining vigente hoy
  (28 sep 2026), se completó desde el bloque real vía Playwright, y se
  confirmó contra la API real de ClickUp que la tarea original quedó
  `status.type: 'closed'` (nombre real de la lista: "done") — no solo que
  la base dijera `realizada`. La optimización siguiente se generó
  correctamente para el 5 de octubre (el mismo lunes de la semana
  siguiente, día asignado real del servicio), con su propia tarea real
  creada en ClickUp y `sync_status = 'ok'`. Typecheck, lint y los 21 tests
  de vitest en verde (no se tocó el motor de scheduling, se reutiliza tal
  cual). Ambas tareas de prueba y los datos de la corrida se eliminaron de
  ClickUp real y de la base local al terminar. **No verificado en vivo el
  cierre de tarea del lado SEO** (`guardarRegistroSeo`): el intento de
  backfillear una tarea real de prueba para Filtrocentro falló por
  resolución de lista (`{ok:false}`, sin investigar más — no bloqueó nada
  real, la función que cierra la tarea es exactamente la misma ya probada
  contra Ads) — si hace falta confirmarlo en vivo más adelante, requiere
  investigar por qué esa lista en particular no resuelve.

**Fase 2 cerrada — Regla D completa (feriados/ausencias) + umbrales
dinámicos de settings**, a pedido explícito del usuario ("terminemos con
la fase 2"). Un agente Explore inventarió qué faltaba realmente: los
umbrales hardcodeados de `ServiciosPanel`/`DescuentosPanel` (deuda
documentada desde el panel de configuración) y la Regla D completa (§3.2
D), de la que no existía ninguna pieza — ni CRUD de ausencias, ni CRUD de
feriados, ni la alerta de ausencia, ni "reasignar responsable". Se
confirmó con el usuario construir el paquete completo.

- **Umbrales dinámicos**: `app/clientes/[id]/page.tsx` ahora trae
  `getSettings()` y lo pasa a `ClienteView` → `ServiciosPanel`/
  `DescuentosPanel`, que dejan de tener `45`/`20` hardcodeados y usan
  `settings.diasAlertaVencimientoServicio`/`diasAlertaDescuento` (ambos
  props opcionales, con esos mismos valores como default — no rompe nada
  si algún caller no los pasa).
- **CRUD de ausencias** (`lib/data/ausencias.ts`/`ausencias-actions.ts`,
  panel nuevo en `/ajustes`): cualquier miembro autenticado puede
  registrar su propia ausencia (§3.2 D: "cada usuario puede registrar
  períodos de vacaciones/licencia"); un admin puede registrar o eliminar
  la de cualquiera, un miembro solo la propia — chequeado server-side, no
  solo oculto en la UI (mismo patrón de control de acceso ya establecido
  en el resto de la plataforma).
- **CRUD de feriados con reprogramación retroactiva** (`lib/data/holidays.ts`/
  `holidays-actions.ts`, panel nuevo en `/ajustes`, admin-only —afecta el
  scheduling de todo el equipo, no es una preferencia personal como una
  ausencia): agregar un feriado en una fecha donde ya había optimizaciones
  `programada` las reprograma automáticamente con la misma regla que ya
  usa el motor al generar — SEO busca el viernes anterior con cupo (reusa
  `viernesAnteriorHabil` + el mismo tope `MAX_SEO_POR_VIERNES` de la
  Regla A, chequeando ocupación real contra `optimizations`); Ads usa
  `diaHabilSiguiente` (sin tope, igual que la Regla B). Cada reprogramación
  inserta su fila en `reschedules` (motivo `'feriado'`) y agenda el sync a
  ClickUp con `after()` (mismo patrón ya establecido para no bloquear la
  UI) — reusa `syncOptimizationTaskToClickUp` tal cual, sin cambios. Sin
  migración nueva: `holidays`/`absences`/`reschedules` ya existían desde
  `0001_init.sql`, solo no tenían ningún CRUD ni lógica conectada.
- **Alerta "Responsable ausente en fecha programada"** (`lib/data/dashboard.ts`):
  nueva query que hace `join` en vivo de `optimizations` (`programada`,
  fecha futura) contra `absences` por `responsable_id` — a diferencia de
  `detectarConflictoAusencia` (`lib/scheduling/ausencias.ts`), que solo
  corre al generar el calendario, esta consulta se recalcula en cada carga
  del dashboard contra el estado real, así que una ausencia registrada
  *después* de programar la optimización también dispara la alerta.
  `DashboardData` gana un campo `responsables` (mismo `listResponsables()`
  ya usado en la ficha de cliente) para poder ofrecer el selector de
  reasignación sin una consulta aparte.
- **"Reasignar responsable" en un clic** (`lib/data/optimizaciones-actions.ts`,
  `reasignarResponsableOptimizacion`): no hizo falta ninguna función nueva
  de ClickUp — `syncOptimizationTaskToClickUp` ya resuelve `assignees`
  desde `responsableId` y ya es idempotente por `clickup_task_id`, así que
  reasignar es solo un `update` de `optimizations.responsable_id` seguido
  del mismo sync de siempre, agendado con `after()`. La UI vive directo en
  la fila de la alerta (`ReasignarResponsableForm.tsx`, componente cliente
  nuevo): un `<select>` de responsables + botón, sin necesitar navegar a
  ninguna otra pantalla — "un clic", como pide el brief.
- Verificado de punta a punta contra Postgres local + `next dev` real +
  Playwright, logueado como Marcel (admin), con un **cliente sintético
  creado y borrado en la misma ronda** (nunca un cliente real del seed,
  lección ya documentada en rondas anteriores — acá además se confirmó
  que `settings.clickup_default_list_id` está vacío en local, así que el
  intento de sync de ClickUp para el cliente sintético falla limpio
  `{ok:false}` sin crear ninguna tarea real, sin necesitar tocar nada a
  mano): se registró una ausencia de Marcel cubriendo la fecha de una
  optimización Ads sintética → apareció la alerta en el dashboard; se
  reasignó a Paulete desde el `<select>` inline → confirmado en la base
  que `responsable_id` cambió; se agregó un feriado exactamente en la
  fecha de una optimización SEO sintética (viernes) → se reprogramó sola
  al viernes anterior con una fila de `reschedules` correcta (`motivo:
  'feriado'`), con aviso visible en la UI ("N optimización(es)... se
  reprogramó(aron)"); un segundo feriado sin ninguna optimización afectada
  no mostró aviso; se eliminaron la ausencia y ambos feriados desde la UI
  y dejaron de listarse. Cero errores de consola en las cinco capturas.
  Typecheck, lint (en los archivos de esta ronda — los 8 errores
  preexistentes de `react/no-unescaped-entities` en `AjustesView.tsx` no
  se tocaron, confirmados con `git stash` que ya estaban antes de esta
  ronda) y los 21 tests de vitest en verde (no se tocó el motor de
  scheduling). Cliente sintético y todos sus datos derivados (servicios,
  optimizaciones, `reschedules`) borrados en cascada al terminar.
- **Con esto, Fase 2 (§5: "Integración ClickUp + operación... onboarding
  de clientes (3.8) y control de presupuesto/pacing (3.9)") queda
  funcionalmente completa** — las cuatro reglas del motor de scheduling
  (A, B, C, D) están construidas y con UI/alertas conectadas.

**Bug real en producción — `/dashboard` se colgaba (504) al abrirlo**,
reportado por el usuario justo después de que la ronda anterior de Regla D
llegara a producción. Diagnosticado contra la base real (no en teoría):
`getDashboardData()` disparaba 16 consultas en paralelo (`Promise.all`,
antes eran 14) contra el pooler de Supabase en modo transacción —
confirmado probando cada consulta por separado contra producción (todas
corren en <2s), pero agarrando una petición real a `/dashboard` en pleno
vuelo se vio que las conexiones del pooler quedaban `ClientRead` (la query
ya había terminado, pero el pooler no la liberaba para la siguiente)
mientras el resto de las 16 ni siquiera lograban abrir conexión — el
dashboard en sí nunca respondía. Corregido cambiando ambos bloques de
`Promise.all` a consultas secuenciales: nunca más de una conexión del
pool en uso a la vez (mismo criterio que el fix de fan-out de
Resultados/Gonfernic, esta vez del lado de Postgres en vez de llamadas
externas). Verificado en vivo contra producción con una sesión real:
`/dashboard` pasó de colgarse 60+ segundos a responder en 1.5-2.4s de
forma consistente en 4 intentos seguidos.

**Integración de Meta Ads de Comercial Loyola — dos problemas reales de
configuración, no de código**, encontrados mientras el usuario armaba el
System User/token de Meta por primera vez: (1) el campo "Token de Meta
alternativo" de la ficha del cliente espera solo la *clave* (ej.
`COMERCIAL_LOYOLA`), no el nombre completo de la variable de entorno —
quedó guardado como `META_TOKEN_COMERCIAL_LOYOLA` y el código arma
`META_TOKEN_${clave}`, buscando una variable con el prefijo duplicado que
no existe; (2) confirmado y corregido directo en producción vía la
Management API de Supabase (y luego por el usuario desde la propia ficha).
Documentado acá porque es una trampa real del campo tal como está escrito
hoy — candidato a mejorar el texto de ayuda en `IntegracionesPanel.tsx` si
vuelve a pasar.

**Gráfico de Meta Ads: "Inversión por día" → "Clics y conversiones por
día"**, pedido explícito del usuario apenas se vio el primer gráfico real
con datos de Comercial Loyola — el gasto por sí solo no dice si la
campaña está funcionando. Mismo patrón ya construido para SEO (serie
principal + `serieSecundaria` punteada en `SerieTiempo.tsx`, mismo eje,
nunca dual-axis): `obtenerSerieDiariaMeta` (`lib/meta/client.ts`) ahora
también pide `actions` en la llamada diaria a Meta Insights y calcula
`resultados` por día con el mismo `contarResultados` que ya usaba el
resumen del período; `SeccionMeta.serieConversiones` (nuevo campo) se
grafica junto a `serie` (que pasó de gasto a clics). Sin ritual de
Postgres local + Playwright — reutiliza exactamente el mecanismo ya
verificado end-to-end para SEO, sin lógica nueva de por medio; typecheck,
lint y los 21 tests de vitest en verde.

**Bug real reportado por el usuario al exportar el primer PDF real (El
Jardinero, Google Ads) — texto "borrado" y partes muy claras para
leer:** causa real, no cosmética — Chrome no imprime colores de fondo por
defecto (requiere marcar a mano "Gráficos de fondo" en el diálogo de
impresión, casilla que casi nadie conoce). La plantilla de informes usa
texto claro (blanco/dorado) pensado para contrastar contra el fondo negro
de la plantilla (§3.4); sin el fondo, ese texto queda sobre el blanco del
papel — invisible si era blanco puro, casi ilegible si era gris medio.
Corregido agregando `print-color-adjust:exact` (+ el prefijo
`-webkit-`) al bloque `@media print` de `ESTILOS_INFORME`
(`lib/informes/render.ts`) — fuerza a imprimir los colores siempre, sin
depender de que el usuario marque esa casilla. **Dos problemas más
reportados en la misma captura, explicados pero no "arreglables" desde el
código**: (1) texto cortado por el borde izquierdo en varios slides — es
la configuración de **Márgenes** del diálogo de impresión de Chrome
("Predeterminado" pisa el `margin:0` que ya pide el `@page` de la
plantilla); se le indicó al usuario usar "Ninguno". (2) un ícono circular
con líneas horizontales repetido en el mismo lugar en cada página del
PDF — no existe nada así en la plantilla ni en el código de la app
(confirmado buscando `position:fixed` y revisando `InformeDeck.tsx`/
`render.ts` completos); es casi seguro el **Vercel Toolbar**, que Vercel
superpone sobre el sitio cuando el usuario navega logueado en vercel.com
en el mismo navegador — queda capturado en el PDF porque es un elemento
`position:fixed` real del DOM, fuera del control de esta app. Se le
indicó al usuario desactivar el Toolbar o usar una ventana de incógnito
al exportar. Typecheck, lint y los 21 tests de vitest en verde — cambio
de una línea de CSS, sin ritual de Postgres local + Playwright (no toca
lógica de datos ni de servidor).

**Delta rojo/verde en "¿Cómo vamos?" del informe de Ads** — pedido
explícito del usuario tras ver el PDF con el fix de colores de impresión
ya funcionando: "me gustaria que las flechas y la comparación tuvieran
colores rojos y verdes segun el caso para que se entienda si el numero
es bueno o es malo". Hasta esta ronda, la fila de delta de cada métrica
en `slideComoVamosCifras` (`lib/informes/slides-marketing.ts`) se pintaba
siempre con el mismo tono neutro (`var(--accent-2)`), sin distinguir si
subir o bajar era la buena noticia.

- **Mismo patrón `favorable` ya resuelto una vez, portado, no
  reinventado**: `lib/data/resultados.ts` (pestaña Resultados, §3.15) ya
  separaba `tendencia` (flecha, signo literal del cambio) de `favorable`
  (color, si esa dirección es buena noticia para esa métrica puntual,
  vía un parámetro `invertido` para costo/CPC/posición media). Ese mismo
  criterio se portó a `lib/informes/prellenado-apis.ts`: `calcularDelta`
  ahora acepta `invertido` y devuelve `favorable` además de
  `texto`/`direccion`, siguiendo convención del proyecto de no compartir
  helpers entre `lib/data/resultados.ts` y `lib/informes/*` (ya
  documentado varias veces). `invertido=true` en "Costo por resultado"
  (Meta), "CPC" (Meta — no estaba invertido en el código viejo, bug real
  de alcance no corregido hasta ahora: CPC más caro nunca fue una buena
  noticia) y "Costo" (Google Ads vía GA4); el resto ("Inversión",
  "Resultados", "CTR", "Alcance", "Sesiones pagas", "Conversiones") usa
  el default `invertido=false`, mismo criterio exacto que ya usa
  `resultados.ts` para las mismas etiquetas.
- `InformeMarketingContenido.comoVamosCifras.metricas` (`lib/informes/tipos.ts`)
  gana el campo `favorable: boolean`. `slideComoVamosCifras` pinta la fila
  de delta con un verde o rojo (`--good`/`--bad`, nuevos tokens agregados
  al bloque de variables de `.informe-canvas` en `ESTILOS_INFORME` —
  tonos claros, pensados para el fondo oscuro de la plantilla, distintos
  de los `--color-success`/`--color-danger` del tema claro de la app
  principal, que no se ven bien sobre `#0d0d0d`) según `m.favorable`.
- **Las filas de métrica son editables/agregables a mano** (§3.4, editor
  por secciones) vía el `ListaEditable` genérico ya existente — un
  usuario puede agregar una fila nueva con cualquier etiqueta, o editar
  una ya pre-llenada. Agregado un segundo `<select>` "¿Es buena
  noticia?" junto al de "Dirección" ya existente en
  `InformeEditorMarketing.tsx`, para que el equipo pueda corregir el
  color de cualquier fila manual o mal clasificada sin depender de que
  el pre-llenado automático haya adivinado bien — mismo criterio que ya
  permite editar `deltaDireccion` a mano.
- **Alcance deliberado**: un informe ya generado antes de esta ronda
  tiene filas sin el campo `favorable` en su `contenido_json` (no hay
  validación de schema en la lectura, es un cast directo) — esas filas
  degradan a rojo por defecto (`favorable` ausente es falsy), nunca
  rompen el render; el equipo puede corregirlas a mano con el nuevo
  selector si le importa. No se migró el campo hacia atrás a propósito,
  mismo criterio ya usado para el campo `bajada` agregado a la
  narrativa en una ronda anterior.
- Verificado por cálculo directo (mismo criterio ya usado para el bug de
  "Costo por resultado en 0" — no ameritaba repetir el ritual de
  Postgres local + Playwright, cambio puro de color/clasificación sin
  lógica de datos de por medio): Inversión 400 vs. 300 → "+33%" verde
  (subir gasto no se penaliza, igual que en Resultados); Costo por
  resultado 0,14 vs. 0,20 USD → "-30%" verde (bajar el costo es la buena
  noticia); CPC subiendo 15% → rojo (antes habría salido verde, bug real
  corregido de paso). Typecheck, lint y los 21 tests de vitest en verde.

**Bug real reportado por el usuario — tras el fix anterior, "ahora me
dejó todos los indicadores en rojo"** + pedido explícito de arreglarlo de
raíz: "debería haber un campo desplegable de métricas posibles para
agregar, y cada métrica debería tener linkeado si sube es bueno o malo".
Dos causas, ambas corregidas:

- **Causa inmediata**: el informe real que el usuario estaba viendo tenía
  filas de métrica (`Sesiones pagas`, `Conversiones`, `Costo`, `Costo por
  conversión`, `Tasa de conversión`) guardadas **antes** de que
  `favorable` existiera como campo — con el fix de la ronda anterior, un
  valor ausente/`false` cae directo a rojo, así que un informe entero
  quedó en rojo sin que nadie tocara nada.
- **Causa de fondo, la que pedía el usuario**: `favorable` era un
  booleano puesto a mano (manual o vía `invertido` hardcodeado por
  métrica en el código) — ningún lado centralizaba "¿subir esta métrica
  puntual es bueno, malo, o ninguna de las dos?". El usuario además
  identificó un tercer caso que el booleano no podía representar: el
  **costo total** (gasto/inversión) no es ni bueno ni malo al subir por
  sí solo — necesita un color neutro, no verde ni rojo.
- **`lib/informes/metricas-catalogo.ts` (nuevo)**: catálogo único
  `CRITERIO_METRICA` (`"sube_bueno" | "sube_malo" | "neutro"`) por
  etiqueta de métrica conocida — confirmado con el usuario: Sesiones
  pagas/Conversiones/Resultados/CTR/Alcance/Tasa de conversión =
  sube_bueno; Costo por resultado/CPC/Costo por conversión = sube_malo;
  **Inversión y Costo (gasto total) = neutro**. `favorable` pasa de
  `boolean` a `"bueno" | "malo" | "neutro"` (`lib/informes/tipos.ts`).
  `criterioAFavorable(criterio, direccion)` es la única función que
  decide el color — ni el pre-llenado ni el editor vuelven a decidirlo
  cada uno por su cuenta.
- **`lib/informes/prellenado-apis.ts`**: `calcularDelta` ya no recibe un
  `invertido` manual por call site — busca el criterio en el catálogo
  por `etiqueta`, así que es imposible repetir el bug de "CPC sin
  invertir" de la ronda anterior para una métrica ya catalogada. De paso,
  el pre-llenado de Google Ads (antes solo Sesiones pagas/Conversiones/
  Costo) agrega **Costo por conversión** y **Tasa de conversión**
  calculadas de los mismos datos de GA4 ya traídos — exactamente las dos
  que el usuario tenía que agregar a mano cada vez (y que por eso
  quedaban sin clasificar).
- **`InformeEditorMarketing.tsx`**: el campo "Etiqueta" de cada métrica
  pasa a ser un `<select>` con las métricas del catálogo + "Otra
  (personalizada)" — pedido explícito del usuario. Elegir una métrica
  conocida (o cambiar su "Dirección") recalcula `favorable` solo, sin
  pasar por el selector manual; una métrica personalizada sigue
  permitiendo elegir el color a mano (ahora de tres, no dos: "Sí (verde)"
  / "No (rojo)" / "Ninguna (neutro)").
- **Auto-corrección al abrir un informe ya guardado**: sin esto, el
  informe real del usuario habría seguido en rojo hasta que alguien
  tocara cada fila a mano. Al cargar el editor, las filas cuya etiqueta
  coincide con el catálogo se recalculan contra el criterio real (no
  contra lo que quedó guardado) y, si algo cambió, el autosave ya
  existente (debounce de 1s) persiste la corrección sola — sin ningún
  botón ni acción nueva.
- `slideComoVamosCifras` (`lib/informes/slides-marketing.ts`) pinta
  `var(--text-dim)` (el mismo gris apagado de texto secundario de la
  plantilla) para `"neutro"` y para cualquier valor viejo que no sea
  exactamente `"bueno"`/`"malo"` — nunca rojo por defecto, que era
  justamente el bug reportado.
- Verificado por cálculo directo (mismo criterio que la ronda anterior —
  cambio de clasificación/color, sin lógica de datos nueva salvo las dos
  métricas derivadas de Google Ads, ya cubiertas por el mismo patrón ya
  probado de `costoActual`/`costoAnterior` de Meta): Sesiones pagas
  subiendo → verde; Conversiones subiendo → verde; Costo total subiendo →
  gris (neutro, ya no rojo); Costo por conversión bajando → verde; Tasa
  de conversión subiendo → verde — los cinco casos exactos que reportó el
  usuario. Typecheck, lint y los 21 tests de vitest en verde.

**Bug real reportado por el usuario — "me sigue saliendo una página en
blanco al final del informe":** causa clásica de CSS de impresión, no
relacionada con las rondas anteriores (colores/márgenes/Vercel Toolbar) —
`.informe-slide{page-break-after:always;...}` (`ESTILOS_INFORME`,
`lib/informes/render.ts`) aplicaba el salto de página **a todos los
slides por igual, incluido el último**. Un salto de página después del
último slide no tiene ningún slide siguiente que lo reciba, así que el
navegador igual abre una página nueva — en blanco — para cerrar ese
salto. `InformeDeck.tsx` concatena los slides (`slidesHtml.join("")`,
sin separador) como hijos directos de un único div, así que
`:not(:last-child)` los distingue de forma confiable sin tocar el HTML
de los slides ni el orden de render. Corregido:
`.informe-slide:not(:last-child){page-break-after:always;...}` — el
salto solo va *entre* slides, nunca después del último.

- **Bug real propio, encontrado al verificar el fix (no al escribirlo)**:
  el primer intento rompió el build — usé comillas invertidas (`` ` ``)
  dentro de un comentario de CSS que vive dentro de un template literal
  de JS ya delimitado con comillas invertidas (`` ESTILOS_INFORME = `...` ``),
  cerrando ese template literal antes de tiempo. `npx tsc --noEmit`
  lo atrapó de inmediato (error de parseo en la línea exacta) — corregido
  usando comillas dobles normales en el comentario en vez de backticks.
- Verificado por inspección directa de `InformeDeck.tsx` (confirma que
  los slides son hermanos directos sin wrapper intermedio, condición
  necesaria para que `:last-child` apunte al slide correcto) y por
  cálculo/lectura de la regla CSS resultante — mismo criterio que otros
  fixes puramente de CSS de esta sesión (print-color-adjust), sin ritual
  de Postgres local + Playwright porque no toca lógica de datos ni de
  servidor. Typecheck, lint y los 21 tests de vitest en verde.

**"El mes en números" del informe de Ads ahora muestra exactamente las
mismas métricas que la pestaña Resultados** — pedido explícito del
usuario: "en la seccion 'el mes en numeros' las metricas debieran venir
directamente como en la sección resultados y debieran ser las mismas
metricas". Comparando `metricasDesdeMeta`/la rama `google_ads` de
`prellenarAdsDesdeApis` (`lib/informes/prellenado-apis.ts`) contra
`seccionMeta`/`seccionGoogleAds` (`lib/data/resultados.ts`, pestaña
Resultados, §3.15) había dos métricas en el informe que Resultados nunca
muestra:

- **Meta Ads**: el informe traía 6 métricas (Inversión, Resultados, Costo
  por resultado, CTR, **CPC**, Alcance) — Resultados solo muestra 5 (sin
  CPC). Sacado del informe.
- **Google Ads**: el informe traía 5 (Sesiones pagas, Conversiones,
  **Costo**, Costo por conversión, Tasa de conversión) — Resultados
  muestra 4, sin el costo total como fila propia (solo lo usa internamente
  para calcular "Costo por conversión"). Sacado del informe, mismo orden
  que Resultados (Sesiones pagas, Conversiones, Tasa de conversión, Costo
  por conversión).
- `actual.costo`/`actual.gasto` (el gasto total) siguen calculándose
  igual — no se perdió nada funcional, solo dejaron de mostrarse como fila
  visible en el slide: `gastoReal` (que alimenta el pacing automático de
  "Inversión del mes", §3.9 → automático) sigue usando ese mismo valor.
- `lib/informes/metricas-catalogo.ts` (el catálogo de "¿es buena/mala
  noticia?" de la ronda anterior) se recorta a las mismas 9 etiquetas que
  ahora se auto-generan — "CPC" y "Costo" (total) salen del catálogo y del
  `<select>` de métricas del editor, para no ofrecer como opción algo que
  ya no se pre-llena ni existe en Resultados. El equipo todavía puede
  agregar cualquier métrica a mano vía "Otra (personalizada)" si necesita
  una fila fuera de este set.
- **Sin compartir código entre `lib/data/resultados.ts` y
  `lib/informes/*`** (convención ya establecida del proyecto, documentada
  varias veces): el conjunto/orden/fórmula de cada métrica se replicó a
  mano, no se importó — mismo criterio que ya se usó para portar
  `favorable`/`invertido` de un módulo al otro en una ronda anterior.
- Verificado por comparación directa línea a línea entre ambos archivos
  (mismas fórmulas: `costoActual = gasto/resultados` para Meta,
  `costoPorConvActual = costo/conversiones` y `tasaConvActual =
  conversiones/sesiones` para Google Ads, idénticas a las de
  `seccionMeta`/`seccionGoogleAds`) y cálculo directo de los valores
  resultantes — cambio de qué filas se generan y en qué orden, sin lógica
  de datos nueva, así que no ameritó repetir el ritual de Postgres local +
  Playwright. Typecheck, lint y los 21 tests de vitest en verde.

**Informe combinado Meta Ads + Google Ads (§3.4), para clientes con ambas
campañas activas** — pedido explícito del usuario: "para estos clientes
que tienen 2 servicios de campañas debería haber un solo informe con las
2 campañas para poder comparar los resultados e ir viendo cuál rinde
mejor en resultados de negocio". Confirmado con `AskUserQuestion`:
reemplaza (un cliente con ambos servicios activos deja de generar 2
informes de Ads separados, genera 1 combinado), mismo formato reducido
con cifras de ambos canales lado a lado + un slide nuevo de comparación;
un cliente con un solo servicio de Ads sigue con su informe individual
tal cual; historial de informes ya enviados no se toca ni se migra.

- **Nuevo enum `report_tipo`** (migración `0017_informe_ads_combinado.sql`,
  `seo_aeo_geo | meta_ads | google_ads | ads_combinado`), deliberadamente
  separado de `service_tipo` (compartido por `services.tipo`/
  `optimizations.tipo`/`checklist_templates.servicio_tipo`) — "combinado"
  es un concepto que solo existe para un informe, nunca para un servicio
  contratado real; forzarlo dentro de `service_tipo` habría obligado a
  que cada `Record<ServicioTipo, X>` del resto de la app (badges,
  scheduling, offboarding, sync de ClickUp) supiera manejar un valor que
  jamás puede ocurrir ahí. Mismo criterio en TypeScript: `ReportTipo`
  (`lib/data/informes.ts`) es `ServicioTipo | "ads_combinado"`, un tipo
  aparte que no reemplaza a `ServicioTipo` en ningún otro lado del código.
  Migración idempotente (introspección de `pg_attribute`/`pg_type`, mismo
  patrón ya usado en migraciones anteriores con `alter column type`).
- **`lib/informes/tipos.ts`**: `InformeAdsCombinadoContenido` (portada,
  cifras de "¿Cómo vamos?" de cada canal por separado, comparación de
  canales, inversión del mes de cada canal, qué mejoramos conjunto, qué
  proyectamos conjunto) + `contenidoAdsCombinadoVacio()`.
- **Comparación de canales sin fabricar una equivalencia falsa**
  (`compararCanalesAds`, `lib/informes/prellenado-apis.ts`): Meta Ads
  gasta en USD y Google Ads en CLP en toda esta plataforma — declarar un
  "canal más barato" cruzando monedas sin un tipo de cambio real habría
  inventado un dato. Se compara solo "Resultados de negocio" (conteo de
  conversiones, sin unidad de moneda de por medio) y se muestra la
  inversión de cada canal en su propia moneda, con un aviso explícito
  agregado al insight cuando las monedas difieren — mismo espíritu que la
  limitación estructural ya documentada de Google Ads vía GA4.
- **`lib/informes/slides-ads-combinado.ts`** (nuevo, 7 slides: portada,
  ¿cómo vamos? a dos columnas, ¿cuál rinde mejor? nuevo, inversión del mes
  de ambos canales, qué mejoramos, qué proyectamos, cierre) — mismos
  tokens visuales que `slides-marketing.ts`, sin plantilla nueva de cero.
  `lib/informes/render-informe.ts` pasa de un dispatch de 2 vías (SEO vs.
  Ads) a 3 (SEO / `ads_combinado` / Ads individual).
- **Narrativa de IA reutilizada, no un schema nuevo**: `crearInformeInterno`
  arma un objeto sintético `Partial<InformeMarketingContenido>` (ambos
  canales concatenados en un solo array de métricas, solo para construir
  el prompt) y llama a `generarNarrativaMarketing` tal cual — evitó un
  segundo schema de Zod + prompt de sistema paralelo solo para este caso.
- **`components/informes/InformeEditorAdsCombinado.tsx`** (nuevo, espejo
  de `InformeEditorMarketing.tsx`: mismo autoguardado, mismos
  sub-componentes `FilaMetrica`/`BloqueInversionCanal` reusados para
  ambos canales). `InformesClienteView.tsx`: un cliente con Meta Ads y
  Google Ads activos a la vez ofrece "Meta Ads + Google Ads" en el
  selector en vez de los dos por separado; con uno solo activo, sigue
  igual que siempre.
- **`lib/informes/auto-generar.ts`** (cron diario de Ads): resuelve
  primero los clientes con ambos servicios activos y genera su informe
  combinado, excluyéndolos del loop de informes individuales que sigue
  — evita generar el combinado y uno individual el mismo día para el
  mismo cliente. Ambos caminos siguen siendo idempotentes por el mismo
  índice único de siempre (cliente, tipo, período).
- **Dos bugs reales encontrados verificando contra Postgres local real
  (no detectados por `tsc`/`eslint`/los 21 tests de vitest, los tres en
  verde todo este tiempo)**:
  1. **Cron de Ads roto para TODO cliente individual**: el loop de
     informes individuales comparaba `reports.tipo` (ahora `report_tipo`)
     contra `services.tipo` (`service_tipo`) en un `not exists` sin cast
     — Postgres no tiene operador `=` implícito entre dos enums
     distintos, así que el cron real tiraba `PostgresError: operator does
     not exist: report_tipo = service_tipo` y nunca generaba ningún
     informe de Ads individual, para ningún cliente, desde el momento en
     que esta migración se desplegara. Encontrado recién al probar el
     endpoint HTTP real (`curl` con el `CRON_SECRET` correcto), nunca al
     invocar la función directo. Corregido con el cast explícito
     (`s.tipo::text::report_tipo`).
  2. **Resultados (§3.15) se habría caído para exactamente los clientes
     que este feature apunta**: `obtenerTodosLosHitos` (overlay de
     hitos de informe enviado sobre los gráficos) tipaba la columna
     `reports.tipo` como `ServicioTipo` (ya no es verdad) y hacía
     `porTipo[r.tipo].push(...)` contra un `Record` de solo 3 llaves —
     para un informe `ads_combinado`, `porTipo["ads_combinado"]` es
     `undefined`, y `.push()` sobre `undefined` tira un `TypeError` que
     se lleva puesta toda la página. Encontrado por auditoría propia
     (grep de otros usos de `reports.tipo` después de corregir el bug
     del cron), no reportado por el usuario. Corregido tipando la
     columna como `ReportTipo` y empujando el mismo hito de "informe
     enviado" a **ambos** baldes (`meta_ads` y `google_ads`) cuando
     `r.tipo === 'ads_combinado'` — la lectura correcta es que ese
     informe sí habla de las dos líneas de servicio a la vez.
- **Verificado de punta a punta contra un Postgres local recién
  aprovisionado para esta ronda** (`.env.local` de este sandbox apunta a
  producción real — se creó una base `kaizen_bigbuda` local nueva,
  migrada y sembrada, nunca tocando `.env.local`; confirmado con una fila
  centinela que el servidor realmente leía la base local antes de probar
  nada) + `next dev` real + Playwright, logueado como Marcel: con Tecny
  Stand (Meta Ads + Google Ads reales del seed), "Crear borrador" generó
  un único informe "Meta Ads + Google Ads" (no dos), con cifras
  pre-llenadas de ambos canales y la comparación de canales calculada; el
  selector de tipo de informe dejó de ofrecer Meta/Google por separado
  para ese cliente; crear de nuevo para el mismo período devolvió el
  mismo id (idempotente, confirmado contra la base). El cron real
  (`GET /api/cron/generar-informes` con el secret correcto) generó el
  combinado sin duplicar nada tras una segunda corrida — recién ahí
  apareció el bug #1 de arriba, con un cliente con un solo servicio de
  Ads activo en el seed. Tras ambos fixes: el cron volvió a generar
  informes individuales normalmente, y la página de Resultados de Tecny
  Stand (con un informe `ads_combinado` real marcado `enviado` dentro del
  rango de fechas consultado, confirmado por SQL directo) cargó sin
  errores de consola ni 5xx. **No se pudo confirmar visualmente el punto
  exacto del hito sobre el gráfico** (ninguno de los dos servicios de
  Tecny Stand tiene `meta_ad_account_id`/`google_ads_ga4_property_id`
  configurados en esta base de prueba local, así que ambas secciones
  degradan a "Configura el..." sin llegar a renderizar ningún gráfico) —
  la ausencia de crash con el dato real presente en rango es la
  confirmación disponible en este entorno; si hace falta ver el punto
  exacto superpuesto, requiere repetir contra un cliente con la
  integración real configurada (mismo límite ya documentado varias veces
  para todo lo que depende de credenciales reales de Google/Meta).
  Typecheck, lint y los 21 tests de vitest en verde. Datos de prueba (los
  informes `ads_combinado` creados para Tecny Stand y la mutación a
  `enviado`) eliminados de la base local al terminar. **Migración 0017 no
  aplicada contra producción** — sin token de Management API de Supabase
  en este entorno esta ronda, queda pendiente para cuando se comparta uno
  nuevo (mismo patrón ya documentado varias veces con otras migraciones).
- **Sobre "inversión del mes"**: el slide "Inversión del mes" del formato
  reducido de Ads (barra de pacing) no se tocó esta ronda — sigue
  existiendo igual que siempre, por canal, tanto en el informe individual
  como ahora en el combinado (`inversionDelMes.meta`/`inversionDelMes.google`).
  Es distinto de la fila "Costo" que se sacó del grid de "¿Cómo vamos?"
  en la ronda anterior (esa decisión no cambió).

**Bug real en producción — "ahora no puedo abrir los informes" (pantalla
genérica de error de Next.js), reportado por el usuario justo después del
deploy del informe combinado:** causa raíz confirmada, no teórica —
`crearInformeAdsCombinadoInterno` compara `reports.tipo = 'ads_combinado'`,
pero la migración `0017` que agrega ese valor al enum **nunca se aplicó
contra producción** (había quedado documentado como pendiente en la
ronda anterior, sin token de Management API disponible en ese momento).
El código ya desplegado asumía un esquema que la base real todavía no
tenía: Postgres rechaza la consulta (`invalid input value for enum
service_tipo: "ads_combinado"`), y como `crearInforme` (la acción detrás
del formulario "Crear borrador") no tenía manejo de ese error, la
excepción sin capturar tiraba la pantalla completa de error de Next.js
en vez de un mensaje — afecta específicamente a **Tecny Stand**, el
único cliente real en producción con Meta Ads y Google Ads activos a la
vez (el único elegible para el informe combinado).

- **Reproducido localmente con el esquema exacto de producción** (no
  solo inferido): se revirtió a mano la migración 0017 en la base local
  (`alter table reports alter column tipo type service_tipo...`, fila de
  `_migrations` borrada) y se repitió el flujo real con Tecny Stand vía
  Playwright — confirmado el mismo error exacto, mismo cliente, misma
  pantalla de crash.
- **`crearInforme`** (`lib/data/informes-actions.ts`) ahora envuelve la
  llamada a `crearInformeInterno` en `try/catch`: si falla (este
  desajuste de esquema, o cualquier otra causa — API externa caída,
  etc.), redirige de vuelta a `/clientes/{id}/informes?errorCreando=1` en
  vez de dejar que la excepción tire la página completa.
  `app/clientes/[id]/informes/page.tsx` lee ese query param y
  `InformesClienteView.tsx` muestra un aviso visible en rojo — mismo
  criterio de "nunca fallar en silencio" ya establecido en el resto de la
  plataforma, aplicado acá a un error de servidor en vez de solo a
  permisos.
- **Verificado el fix contra el mismo esquema sin migrar**: mismo
  procedimiento de reversión local + Playwright — el mismo flujo que
  antes crasheaba ahora redirige con el aviso visible, cero errores de
  consola, cero filas huérfanas en `reports` (la falla ocurre antes del
  `insert`, así que no hay nada que limpiar). Migración 0017 restaurada
  en la base local al terminar (confirmado `udt_name = report_tipo` de
  nuevo). Typecheck, lint y los 21 tests de vitest en verde.
- **Migración 0017 aplicada contra producción** (el usuario compartió un
  token nuevo de Management API apenas se le explicó la causa raíz):
  confirmado antes de tocar nada que `_migrations` real tenía hasta
  `0016` y `reports.tipo` seguía siendo `udt_name = service_tipo` —
  coincide exactamente con el diagnóstico. Aplicada vía
  `POST /database/query` de la Management API (mismo mecanismo de
  siempre) y registrada en `_migrations` (17 filas). Verificado después:
  `reports.tipo` pasó a `udt_name = report_tipo` con los 4 valores del
  enum (`seo_aeo_geo`/`meta_ads`/`google_ads`/`ads_combinado`); los 17
  reports ya existentes quedaron intactos (2 SEO, 4 Meta, 11 Google Ads —
  mismo conteo de antes); la consulta exacta que antes tiraba
  `invalid input value for enum service_tipo: "ads_combinado"` para
  Tecny Stand ahora corre limpio. **Causa de fondo resuelta** — Tecny
  Stand ya puede crear su informe combinado en producción. El aviso en
  rojo agregado en el fix anterior queda como red de seguridad permanente
  para cualquier otro desajuste de esquema futuro, no se revierte.

**Bug real reportado por el usuario — "cuando creo un nuevo cliente se crea
doble, uno con toda la información... y el otro casi vacío":** causa raíz
confirmada contra datos reales de producción, no teórica — se encontraron
dos filas `Luciano Store` creadas con **4.5 segundos de diferencia**,
mismos datos de contacto y servicios; la que recibió toda la actividad
posterior (13 ítems de checklist, 1 entrada de bitácora, 2 optimizaciones)
fue a la que el navegador redirigió; la otra quedó huérfana con 0 de todo,
exactamente el "casi vacío" que describió el usuario.

- **Causa real, en `NuevoClienteDrawer.tsx`**: `crearCliente` termina en
  `redirect()` al tener éxito — en Next.js esto se implementa lanzando una
  excepción especial (`NEXT_REDIRECT`) que el framework intercepta más
  arriba para navegar. El `onSubmit` del drawer envolvía la llamada en
  `try { ... } finally { setPending(false) }` — ese `finally` se ejecuta
  también en el camino exitoso (la excepción pasa por ahí antes de que el
  framework complete la navegación real), reactivando el botón "Crear
  cliente" uno o dos segundos *antes* de que la página efectivamente
  cambie. Si el usuario, impaciente porque "no pasó nada", hace clic de
  nuevo en esa ventana, dispara una segunda creación completa e idéntica.
- **Mismo patrón exacto encontrado en otros dos lugares** (ninguno
  reportado todavía, hallados por grep deliberado tras identificar la
  causa): `NuevoPromptDrawer.tsx` (`crearPrompt`) y `RegistroSeoView.tsx`
  (`guardarRegistroSeo`) — ambos envuelven una server action terminada en
  `redirect()` con el mismo `try/finally`. Corregidos los tres con el
  mismo criterio: solo reactivar el formulario en los caminos de error
  reales (`unstable_rethrow(err)` de `next/navigation` deja pasar la
  excepción del redirect sin tocarla, documentado oficialmente para este
  caso exacto — catch que también se dispara en el camino de éxito).
- **Segundo problema real encontrado verificando el fix, más serio que el
  primero**: un doble clic genuinamente rápido (sin espera entre clics)
  seguía duplicando el cliente **incluso con el fix de `unstable_rethrow`
  puesto** — confirmado con Playwright disparando dos clics casi
  simultáneos. Causa: `disabled={pending}` depende de que React vuelva a
  renderizar para deshabilitar el botón en el DOM, y dos clics en el mismo
  tick (antes de ese render) no alcanzan a verlo. Corregido agregando un
  `useRef(false)` (`enviandoRef`) que se lee/escribe de forma síncrona al
  entrar a la función — corta la segunda invocación en el mismo tick,
  sin depender de ningún render. Aplicado a los tres mismos archivos.
- **Verificado de punta a punta contra Postgres local + Playwright,
  simulando el doble clic real**: con el fix completo, un doble clic
  disparado sin espera entre ambos (`Promise.all` de dos `.click()`)
  genera **una sola fila** (repetido 4 veces seguidas, sin fallos); el
  escenario que replica la producción (clic, esperar 1.5s, clic de nuevo)
  confirma que el segundo clic queda **bloqueado** por Playwright porque
  el botón sigue deshabilitado (`locator.click: Timeout exceeded`), no
  solo por buena suerte de timing. El camino de error (sin servicio
  seleccionado) sigue mostrando el mensaje y reactivando el botón
  correctamente. Typecheck, lint (sin nuevos errores — los 8 de
  `AjustesView.tsx` son preexistentes) y los 21 tests de vitest en verde.
  Datos de prueba (clientes sintéticos de la simulación) limpiados de la
  base local al terminar.
- **Tercer problema real, distinto, encontrado en el camino — no
  corregido esta ronda, queda documentado**: después de un error de
  validación (ej. "Selecciona al menos un servicio"), reintentar sin
  cerrar el drawer **no reenvía nada** — ni un clic directo sobre el DOM
  dispara el evento `submit` del formulario una segunda vez. Reproducido
  contra un build de producción real (`next build && next start`, no
  `next dev` — se descartó explícitamente que fuera ruido de Fast
  Refresh) y confirmado que cerrar y reabrir el drawer sí permite
  reintentar (remonta el `<form>`). Causa probable: una limitación conocida
  de `<form action={fn}>` de React 19 cuando se envuelve manualmente con
  `useState` para `pending`/`error` en vez de usar `useActionState` (el
  hook oficialmente pensado para este patrón) — no se investigó más a
  fondo ni se corrigió porque un fix ingenuo (remontar el formulario con
  un `key` que cambie) perdería todo lo que el usuario ya escribió, peor
  que el bug actual. Afecta potencialmente a los mismos tres formularios
  del punto anterior. Pendiente de una ronda dedicada.

**Limpieza del duplicado real + resuelto el bug de "el formulario no
reenvía tras un error"** — a pedido explícito del usuario ("sí, elimínalo
y arreglemos el otro bug también"). El "Luciano Store" huérfano
(`029f815e-9d1a-4b8f-acd1-df418ffe3b1d`, 0 actividad) se eliminó de
producción vía la Management API de Supabase (cascada a `services`/
`checklist_instances`, confirmado que no quedó rastro). Queda uno solo,
el real.

- **Causa raíz encontrada leyendo el código fuente de `react-dom`**
  (`node_modules/react-dom/cjs/react-dom-client.development.js`, con
  node_modules instalado esta ronda — el sandbox llegó sin `node_modules`):
  un `<form action={fn}>` de React 19, tras procesar una invocación de su
  action (exitosa o no), **no vuelve a dispachar el evento nativo `submit`
  para un segundo clic sobre el mismo elemento `<form>`** — confirmado con
  instrumentación directa (`addEventListener('submit', ..., true)` en fase
  de captura, antes de cualquier handler de React): el conteo de eventos
  `submit` capturados fue 0 incluso para la primera invocación exitosa (el
  click en sí sí se captura, `defaultPrevented=false`, el botón no está
  `disabled` — pero ningún POST sale al hacer un segundo clic, ni con
  Playwright ni con `.click()` nativo sobre el DOM). Descartado que fuera
  ruido de Fast Refresh: reproducido igual contra un build de producción
  real (`next build && next start`).
- **`requestFormReset` (exportado públicamente por `react-dom`, pensado
  justo para "re-armar" un formulario con `action` tras una invocación) se
  probó primero y se descartó**: si bien existe y no tira error, en la
  práctica **limpia todos los campos no controlados** (como si fuera
  `form.reset()`) y aun así **no logró que un segundo envío llegara al
  servidor** en la prueba — ni resuelve el problema ni evita la pérdida de
  datos.
- **La única forma confirmada de volver a poder enviar el mismo formulario
  es remontarlo** (cambiar su `key`) — verificado antes con el drawer
  cerrado y reabierto a mano ("Variante A" de una ronda de pruebas
  anterior), que sí deja reintentar. Implementado sin perder lo ya
  escrito: justo antes de remontar, se toma una foto de
  `new FormData(formRef.current)` en un estado `snapshot` y cada campo no
  controlado pasa a leer `defaultValue={snapshot[nombre] ?? valorOriginal}`
  — los campos siguen siendo no controlados (sin `onChange`/`value`), solo
  su valor inicial post-remount viene de la foto en vez de estar
  hardcodeado. Aplicado a `NuevoClienteDrawer.tsx` y
  `NuevoPromptDrawer.tsx` (los dos que usan `<form action={fn}>`).
- **`RegistroSeoView.tsx` no necesitó el mismo fix**: su botón "Guardar"
  no es un `<form action={fn}>` — es un `onClick` plano sobre un
  `FormData` armado a mano, con todos los campos ya completamente
  controlados por `useState`. Esa arquitectura nunca tuvo la limitación de
  React descrita arriba (no hay ningún `<form>` cuyo evento nativo haga
  falta re-disparar), así que el fix de duplicados por doble clic de la
  ronda anterior ya lo dejó completo.
- **Verificado de punta a punta contra Postgres local + Playwright, con
  dos builds de producción reales** (`next build && next start`, no
  `next dev`): en `NuevoClienteDrawer`, un error de validación ("Selecciona
  al menos un servicio") preserva los 7 campos de texto ya escritos
  (nombre, empresa, contacto, email, teléfono, sitio web, industria,
  confirmados uno por uno); marcar el servicio faltante y reintentar sin
  cerrar el drawer navega con éxito a la ficha del cliente nuevo, con el
  servicio correcto guardado. En `NuevoPromptDrawer`, forzando un no-op
  real del servidor (quitando el `required` nativo del `<select
  name="categoria">` para que el navegador no bloquee el envío antes de
  que React intervenga — con el `required` puesto, el propio HTML5 ya
  impide este caso en el uso real, así que hizo falta forzarlo para
  probar el camino del servidor): título/contenido/tags se conservaron,
  elegir la categoría y reintentar creó el prompt y navegó a su ficha, 2
  POSTs totales confirmados por red (uno fallido, uno exitoso) en ambos
  componentes. Typecheck, lint y los 21 tests de vitest en verde. Datos de
  prueba (clientes y prompts sintéticos de las pruebas) limpiados de la
  base local al terminar; procesos de `next build`/`next start` detenidos.

**"Conversiones" de Meta Ads (tabla por campaña + gráfico diario) pasan a
venir de GA4, no del conteo propio de Meta** — pedido explícito del
usuario tras preguntar qué contaba la sección Meta Ads de Resultados como
"resultado"/"conversión" (`contarResultados`, `lib/meta/client.ts`:
prioriza `link_click`/`landing_page_view`/compra de píxel, o suma todas
las acciones a ciegas si ninguna de esas existe). El usuario pidió algo
más preciso: "Conversiones" debería ser la conversión real del sitio
(GA4), salvo campañas de mensajes (Messenger/WhatsApp/Instagram Direct),
donde la conversión real nunca pasa por el sitio y hay que seguir
mostrando el dato que da Meta (mensajes iniciados). Confirmado con
`AskUserQuestion` el alcance exacto: tabla de campañas **+** la línea
"Conversiones" del gráfico diario (no el tile "Resultados" de cuenta, que
sigue con el criterio de Meta de siempre — no se tocó).

- **`lib/google/ga4.ts`**: `obtenerCampanasMetaGA4` (nuevo) — mismo patrón
  que `obtenerCampanasPagadoGA4` (Google Ads), pero filtrando
  `sessionDefaultChannelGroup = "Paid Social"` en vez de
  `sessionMedium = cpc/paid` (es la clasificación que GA4 ya calcula sola
  para tráfico de Facebook/Instagram, más robusta que adivinar
  `sessionSource`/`sessionMedium` exactos cliente por cliente) agrupado
  por `sessionCampaignName`. `obtenerConversionesPaidSocialDiarioGA4`
  (nuevo) — mismo filtro, serie diaria de conversiones a nivel cuenta,
  para la línea del gráfico.
- **`lib/meta/client.ts`**: `contarMensajesIniciados` (nuevo) — busca
  `onsite_conversion.messaging_conversation_started_7d` en las acciones de
  Meta (el "Resultado" que reporta Ads Manager para campañas de mensajes).
  Detección de "es campaña de mensajes" por presencia de esa acción
  (`esMensajes: mensajesIniciados > 0`), no por el campo `objective` de la
  campaña — Meta consolidó los objetivos clásicos en los "Outcome-Driven
  Ad Experiences" (`OUTCOME_ENGAGEMENT` cubre mensajes y engagement de
  post a la vez, distinguibles solo por `destination_type`, no siempre
  presente en la respuesta de insights), así que confiar en qué acción
  real ocurrió es más robusto que confiar en la taxonomía de objetivos.
  **Sin verificar contra datos reales de Meta** (este entorno no tiene
  `META_TOKEN`/`META_TOKEN_*` configurados) — si algún cliente real usa un
  tipo de acción de mensajería distinto (ej. `onsite_conversion.
  messaging_conversation_started_7d` variantes de ventana de atribución),
  revisar contra una cuenta real con campañas de mensajes activas.
  `PuntoDiarioMeta`/`CampanaMeta` ganan los campos nuevos de forma aditiva
  (`mensajesIniciados`, `esMensajes`) — no se tocó ningún consumidor
  existente de estos tipos fuera de `seccionMeta`.
- **`lib/data/resultados.ts`**, `seccionMeta`: gana el parámetro
  `ga4PropertyId` (se pasa `cliente.ga4_property_id`, el del sitio
  principal — a diferencia de Google Ads, Meta no tiene una landing
  dedicada con su propio GA4, así que reusa el mismo que SEO/AEO). Match
  por nombre de campaña normalizado (trim + lowercase) entre Meta y
  `sessionCampaignName` de GA4 — mismo supuesto ya aceptado para Google
  Ads (`obtenerCampanasPagadoGA4`): depende de que `utm_campaign` en los
  links de Meta sea igual al nombre real de la campaña; sin match, esa
  fila queda en 0, nunca rompe el render. Para cada campaña: si
  `esMensajes`, conversiones = `mensajesIniciados` (Meta); si no, y hay
  `ga4_property_id` configurado, conversiones = lo que matchee en el mapa
  de GA4 (o 0 sin match); sin `ga4_property_id` configurado, degrada al
  criterio de siempre (`contarResultados` de Meta) — nunca dejó de
  mostrar nada por no tener GA4 configurado. Mismo criterio para la serie
  diaria: GA4 (Paid Social) del día + mensajes iniciados del día, sumados
  (son campañas con objetivos mutuamente excluyentes en la práctica — una
  campaña o maneja tráfico al sitio o conversaciones de mensaje, no
  ambas a la vez), con el mismo fallback a `contarResultados` sin GA4
  configurado. Las fetches nuevas a GA4 (campañas y serie diaria) no usan
  `conCacheDeSnapshot` — mismo motivo ya documentado para el desglose de
  campañas de Google Ads: tienen una forma distinta al resumen
  actual/anterior que ya se cachea bajo `(cliente, servicio, fuente:'meta',
  período)`, cachearlas ahí generaría la misma colisión ya evitada antes.
- **Sin verificar de punta a punta con datos reales** (ni Meta ni GA4
  reales en este entorno — mismo límite ya documentado varias veces para
  todo lo que depende de credenciales OAuth de Google/token de Meta
  reales): typecheck, lint y los 21 tests de vitest en verde (no se tocó
  el motor de scheduling, no ameritó tests nuevos — es lógica de
  transformación de datos externos, no lógica de negocio con reglas
  propias). Si hace falta confirmar contra un cliente real con Meta +
  GA4 configurados (ej. Comercial Loyola), repetir el patrón ya usado
  varias veces: credenciales reales copiadas temporalmente a una base
  local, nunca commiteadas.

**"Resultados" de Meta Ads prioriza las conversiones personalizadas
marcadas en la cuenta, no el heurístico de clics/vistas** — pedido
explícito del usuario en la misma conversación, justo después de
preguntar qué contaba `contarResultados`: "ahora me estoy preocupando de
que todos los clientes tengan las conversiones bien marcadas", es decir,
el equipo está revisando cuenta por cuenta que las conversiones
personalizadas de Meta estén bien configuradas y quiere que el sistema
las use como la fuente real del "Resultado", no una señal genérica de
clics/vistas de landing.

- **`contarResultados`** (`lib/meta/client.ts`) ahora busca primero
  cualquier `action_type` con el prefijo `offsite_conversion.custom.` (el
  evento que Ads Manager reporta como "Resultados" cuando una campaña
  está optimizada hacia una conversión personalizada — confirmado contra
  la documentación de Meta Insights API, no asumido). Si hay más de una
  conversión personalizada con actividad en el período, toma la de
  **mayor valor** en vez de sumarlas — sumar arriesgaría contar dos veces
  al mismo usuario si una conversión personalizada es un evento de
  embudo más temprano que otra (ej. "Agregar al carrito" + "Compra" para
  la misma persona); tomar el máximo es la aproximación más razonable al
  evento de fondo de embudo real sin consultar el `optimization_goal`
  exacto de cada ad set (que requeriría llamadas adicionales a la API y
  no siempre hay un solo ad set por campaña). **Solo si la cuenta no
  tiene ninguna conversión personalizada configurada** (o ninguna se
  disparó en el período) cae al criterio anterior
  (landing_page_view/link_click/compra de píxel, o la suma de todas las
  acciones) — mismo comportamiento que antes para las cuentas que
  todavía no tienen conversiones personalizadas marcadas.
- **Afecta las tres vistas que ya usaban `contarResultados`**, a
  diferencia de la ronda anterior (que dejó el tile "Resultados" de
  cuenta explícitamente sin tocar): el tile "Resultados" (nivel cuenta),
  el fallback de la línea "Conversiones" del gráfico diario (cuando el
  cliente no tiene `ga4_property_id` configurado), y el fallback de la
  columna "Conversiones" de la tabla de campañas (mismo caso, sin GA4
  configurado) — los tres pasan por la misma función, así que el cambio
  es automático en los tres sin tocar `seccionMeta`.
- **Sin verificar contra datos reales** (mismo límite de siempre: este
  entorno no tiene `META_TOKEN`/`META_TOKEN_*`) — en particular, la regla
  de "tomar el máximo entre varias conversiones personalizadas" es una
  heurística razonable pero no verificada contra una cuenta real con más
  de una conversión personalizada activa a la vez; si el equipo encuentra
  un cliente donde esto da un número que no coincide con lo que ve en
  Ads Manager, lo más probable es que ese cliente tenga configuradas
  varias conversiones personalizadas simultáneas y haga falta en cambio
  resolver el `optimization_goal` real del ad set (llamada adicional a la
  API, no implementada esta ronda). Typecheck, lint y los 21 tests de
  vitest en verde.

**Lista de `/clientes` con información real sin entrar a la ficha** —
pedido explícito de Marcel (vía Paulete), con dos capturas de un dashboard
de referencia (sitios con salud/tráfico/autoridad por tarjeta) como
inspiración. Antes de construir se acordó el alcance con el usuario: (1)
nada de llamadas en vivo a GSC/GA4/Meta por cliente en esta pantalla —
mismo criterio ya establecido tras el bug de fan-out de
Resultados/Gonfernic, multiplicado acá por *todos* los clientes de la
cartera en cada carga; (2) en vez de comparar dos ventanas (hoy vs. hace 7
días) para detectar si "bajó" una métrica, se simplificó a imprimir solo
el número del día más reciente disponible, en las cuatro secciones (SEO,
AEO, Meta Ads, Google Ads) — mucho menos trabajo y menos ruido visual; (3)
para Meta Ads, el número que importa es la conversión real del sitio
(GA4, Paid Social) de ayer, no el conteo propio de Meta — mismo criterio
ya usado en "Resultados por campaña"; (4) tabla densa, no tarjetas grandes
como las capturas de referencia — la cartera va a seguir creciendo (~20
clientes reales hoy) y esto se usa a diario para operar, no para
impresionar.

- **`lib/metricas/resumen-lista-clientes.ts`** (nuevo) + cron
  `snapshot-resumen-clientes` (`vercel.json`, 10:00 UTC, antes que los
  otros tres): guarda, para cada servicio activo con la integración
  configurada, un snapshot de **un solo día** — SEO vía GSC (día más
  reciente sin el retraso de procesamiento, `hoy - 3`, mismo criterio que
  `desplazarParaGsc` en Resultados), AEO vía GA4 (sesiones desde IA de
  ayer, sin ese retraso), Meta Ads vía GA4 (conversiones Paid Social de
  ayer — en 0 para campañas de mensajería, que nunca generan sesión en el
  sitio, mismo límite ya documentado en Resultados). **Google Ads no
  necesitó nada nuevo**: el cron `snapshot-conversiones-ayer` ya guardaba
  exactamente este mismo shape (GA4, un día) para ese servicio — la lista
  solo lee ese snapshot existente. El fetch real va siempre *dentro* de
  `fetchLive` (no envuelto en un `.catch` afuera) para que una falla real
  propague y `conCacheDeSnapshot` caiga al último snapshot cacheado en vez
  de guardar un falso "0 en vivo" — verificado que importa de verdad (ver
  abajo).
- **`lib/data/clients.ts`**, `listClientesResumen` reescrita: dos
  consultas **secuenciales**, no `Promise.all` — mismo fix ya aplicado al
  Dashboard tras el 504 de producción por agotar el pool del pooler de
  Supabase. La primera trae, por servicio: vigencia (`services_view.estado`),
  si está atrasada (`optimizations.estado='programada' and
  fecha_programada < hoy`, mismo criterio que ya usa el Dashboard) y la
  fecha del último informe enviado (`reports.enviado_en`, contando también
  los informes `ads_combinado` para Meta Ads y Google Ads a la vez — sin
  esto, un cliente con informe combinado habría mostrado "sin informes
  enviados" en ambas columnas). La segunda trae los cuatro números del día
  vía `lateral join` contra `metric_snapshots` (mismo patrón ya usado en
  la alerta "sin conversiones ayer" del Dashboard) — nunca una llamada en
  vivo.
- **`components/clientes/ClientesListView.tsx`**: tabla densa en vez de
  la lista de filas simple anterior — columnas Cliente / Posicionamiento
  (SEO+AEO) / Meta Ads / Google Ads / Estado. Badges de vigencia
  (`por_vencer`/`vencido`) y "Atrasada" solo se pintan cuando hay algo que
  avisar — un servicio `activo` sin atraso no lleva ninguna insignia,
  mismo criterio de "nunca pintar todo, solo las excepciones" que ya usa
  `AlertasPanel`. Un servicio no contratado se pinta como un guion apagado
  (`—`), sin badges.
- **Bug real propio evitado durante la escritura, no en la verificación**:
  el primer intento de la rama de Meta Ads envolvía la llamada a GA4 en un
  `.catch(() => [])` *fuera* de `fetchLive`, antes de pasarle el resultado
  a `conCacheDeSnapshot` — eso hace que la llamada "nunca falle" desde el
  punto de vista de `conCacheDeSnapshot`, así que ante una caída real de
  la API habría guardado `{conversiones: 0}` como si fuera un dato en vivo
  genuino, pisando silenciosamente el fallback al último snapshot
  cacheado. Corregido moviendo el fetch real adentro de `fetchLive` antes
  de escribir una sola línea de prueba — confirmado después contra
  Postgres local que el comportamiento correcto (caer al snapshot
  cacheado sin pisarlo con un 0 falso) sí ocurre.
- Verificado de punta a punta contra Postgres local + `next dev` real +
  Playwright, logueado como Marcel: con los tres clientes del seed
  (Filtrocentro solo SEO, Provetec Mining SEO+Google Ads, Tecny Stand
  Meta Ads+Google Ads sin SEO) y snapshots/informes de prueba insertados a
  mano (clics GSC, sesiones IA, conversiones Meta/Google, un informe
  normal y uno `ads_combinado`): la tabla mostró exactamente las columnas
  esperadas por cliente (guion en las secciones sin servicio, badges
  "Atrasada"/"Por vencer" donde correspondía, los números de cada
  snapshot, y el informe `ads_combinado` de Tecny Stand reflejado en
  **ambas** columnas Meta Ads y Google Ads). El cron nuevo se probó contra
  el endpoint HTTP real (no invocando la función directo): sin auth y con
  secret incorrecto devuelve 401; con el secret correcto corrió limpio
  (`evaluados:3, guardados:5`) y — punto clave — **no insertó ninguna fila
  nueva** en `metric_snapshots` (seguían siendo las 7 insertadas a mano),
  confirmando que la llamada en vivo falló (sin credenciales OAuth de
  Google reales en este entorno, como siempre) y cayó correctamente al
  snapshot cacheado en vez de pisarlo. Cero errores de consola. Typecheck,
  lint y los 21 tests de vitest en verde. Datos de prueba revertidos con
  `npm run db:seed` al terminar; `.env.local` de prueba y proceso de
  `next dev` eliminados/detenidos.
- **Falta, pendiente de que el usuario confirme si lo quiere**: los otros
  cuatro KPIs propuestos (pacing de Ads, aprobaciones sin respuesta,
  % de onboarding estancado, próxima optimización) — todos ya calculados
  en la base para otras pantallas, quedarían como un agregado barato a
  esta misma tabla si se piden.

**Los otros 4 KPIs de la lista de `/clientes`** — pedido explícito del
usuario ("dale, agrega los otros 4 KPIs también") tras la ronda anterior.
Los cuatro ya estaban calculados en la base para otras pantallas
(Dashboard, ficha de cliente) — ninguno necesitó una tabla ni un cron
nuevo, solo sumarlos a las mismas dos consultas ya existentes de
`listClientesResumen` (siguen siendo secuenciales, no `Promise.all`).

- **Pacing de Ads** (`ServicioResumenLista.pacing`, solo Meta Ads/Google
  Ads): `budgets.pacing_pct` del mes en curso, vía `left join` en la
  misma consulta de snapshots. **No se confía en `budgets.alerta_disparada`**
  — mismo motivo ya documentado en §3.9 → automático: ese booleano queda
  desactualizado cuando el gasto real viene de una API en vez de cargarse
  a mano. En cambio, se recalcula `desviacion = pacing_pct - 100` contra
  `settings.umbralPacingPct` en el momento, mismo criterio exacto que ya
  usa `cliente-detalle.ts` para la ficha — así que un valor guardado hace
  tiempo con un umbral distinto al configurado hoy no muestra un estado
  incorrecto. Badge "Sobregasto"/"Subgasto" + el % real, solo si está
  fuera de rango (dentro de rango no pinta nada).
- **Aprobaciones sin respuesta** (columna "Alertas", nivel cliente, no
  por servicio — `approvals.service_id` es nullable): `count(*)` contra
  `approvals_view.estado_efectivo = 'sin_respuesta'`, mismo criterio ya
  usado en el Dashboard (la vista calcula el estado efectivo sola, sin
  que nadie lo marque a mano — §4.2).
- **% de onboarding** (columna "Alertas", nivel cliente): mismo query
  shape que `getOnboardingCliente` (`lib/data/onboarding.ts`) — items de
  `checklist_items` de instancias `tipo='onboarding'` del cliente,
  `completados/total`. **Alcance deliberado, más chico que lo que
  propuse originalmente**: la idea inicial decía "% de onboarding
  **estancado**", pero esa detección (un ítem en `solicitado` por más de
  `settings.diasAlertaOnboarding` días) nunca se construyó en ningún
  lado del proyecto — ni el Dashboard la tiene pese a que el brief la
  pide (§3.7/§3.8). Construirla de cero para esta lista habría sido
  agregar una alerta nueva del sistema sin que el usuario la haya
  pedido explícitamente. Lo que sí se construyó es el % de avance
  simple, visible solo mientras el onboarding **no** está 100%
  completo — ya es información real y útil sin inventar un umbral de
  "estancamiento" nuevo.
- **Próxima optimización** (columna propia, nivel cliente — no por
  servicio, para no repetir la fecha en cada columna de servicio si el
  cliente tiene varios): `min(fecha_programada)` entre todas las
  optimizaciones `programada` del cliente con fecha futura, cualquier
  servicio.
- **Layout**: dos columnas nuevas ("Próx. optimización", "Alertas") más
  un badge de pacing dentro de las celdas de Meta Ads/Google Ads
  (`CeldaServicio` ya tenía espacio para badges de vigencia/atrasada, el
  de pacing se agregó al mismo lugar). La tabla creció de 6 a 8 columnas
  — `min-w` de la tabla subido de 920px a 1180px, sigue con scroll
  horizontal (`overflow-x-auto`, mismo patrón que `TablaCampanas.tsx`).
- Verificado de punta a punta contra Postgres local + `next dev` real +
  Playwright, logueado como Marcel, con datos de prueba insertados a
  mano para los cuatro casos reales: `budgets` con `pacing_pct=140` para
  Provetec Mining · Google Ads → badge "Sobregasto 140%" (rojo, 140-100=40
  > umbral 15); `budgets` con `pacing_pct=50` para Tecny Stand · Meta Ads
  → badge "Subgasto 50%" (ámbar, 50-100=-50 < -15); una aprobación nueva
  `enviado` hace 6 días para Tecny Stand → "2 aprob. sin respuesta" (1
  nueva + 1 que ya traía el seed, confirmando que la vista las suma
  todas, no solo la más reciente); un checklist de onboarding común
  parcial (3/5 completados) para Filtrocentro → "Onboarding 60%"; una
  optimización SEO futura (`hoy + 10 días`) para Provetec Mining → "2 nov
  2026" en la columna de próxima optimización, mientras los otros dos
  clientes (sin ninguna optimización futura en el seed, todas en el
  pasado respecto a la fecha real de hoy) mostraron correctamente "—".
  Confirmado visualmente con dos capturas (una del inicio de la tabla,
  otra desplazada hasta el final) que los ocho badges se ven correctos,
  sin solaparse ni romper el layout. Cero errores de consola. Typecheck,
  lint y los 21 tests de vitest en verde. Datos de prueba revertidos con
  `npm run db:seed` al terminar; `.env.local` de prueba y procesos de
  `next dev` eliminados/detenidos.

**Bug real reportado por el usuario — Meta Ads mostraba montos en USD
aunque la cuenta real está en pesos chilenos:** `fmtMoneda` (pestaña
Resultados, tabla de campañas, pre-llenado de informes de Ads) tenía
`"USD"` fijo como default para Meta en los tres lugares — nunca se leía
la moneda real de la cuenta de ads. Corregido pidiendo `account_currency`
en el mismo insights call de Meta (`obtenerResumenMeta`,
`lib/meta/client.ts`) y propagándolo como `ResumenInsightsMeta.moneda` —
usado ahora en los KPIs de "¿Cómo vamos?", la tabla de campañas (antes
`moneda="USD"` fijo en `ResultadosView.tsx`) y el pre-llenado de
"Inversión"/"Costo por resultado" del informe de Ads (individual y
combinado, `lib/informes/prellenado-apis.ts`). Google Ads no se tocó
(sigue en CLP vía GA4, sin cambios). Typecheck, lint y los 21 tests de
vitest en verde.

**Bug real reportado por el usuario — "Conversiones" de Meta Ads en
Resultados mostraba números sin sentido (714 para una campaña con 740
clics, cuando GA4 real reportaba solo 27 eventos clave para todo el
tráfico Paid Social del cliente):** investigación en varias rondas con
el usuario (vía `AskUserQuestion`) descartando hipótesis una por una —
no era un evento ruidoso mal marcado en GA4 (el usuario confirmó que 27
es el total real agregado, no una suma manual parcial), no era un nombre
de campaña reusado en el tiempo (la campaña de prueba tenía 2 días),
no era otra plataforma social contaminando "Paid Social" por coincidencia
de nombre — hasta llegar a la causa real: el cliente en cuestión
(Fiavelle) tiene sus campañas de Meta Ads apuntando a una **landing
propia**, no al sitio principal, y tenía el ID de esa landing cargado en
el campo "GA4 Property ID (landing de Google Ads)" por ser el único
campo de "landing" disponible en la ficha — pero Fiavelle no tiene Google
Ads contratado, solo Meta. `seccionMeta` (`lib/data/resultados.ts`) solo
leía `ga4_property_id` (el del sitio principal) para el cruce de
conversiones de Meta, asumiendo (como documentaba la migración 0013) que
"Meta Ads no tiene este problema porque se conecta por token" — cierto
para las cifras de cuenta/campaña de Meta Insights, pero no para el
cruce de conversiones reales con GA4 agregado en una ronda posterior. Sin
una propiedad GA4 configurada para Meta, el cruce nunca se ejecutaba y la
columna caía al conteo propio de Meta (`contarResultados`), que sin una
conversión personalizada ni link_click/landing_page_view reconocible
suma TODAS las acciones de la campaña (vistas de video, engagement,
etc.) — de ahí el 714 sin relación real con conversiones.

- **Migración `0018_meta_ads_ga4_property.sql`**: nueva columna
  `clients.meta_ads_ga4_property_id`, aditiva. A diferencia de Google Ads
  (migración 0013, sin fallback al GA4 del sitio porque ahí el supuesto
  "apunta al sitio principal" resultó casi siempre falso), para Meta Ads
  la mayoría de los clientes sí manda tráfico al sitio principal — Fiavelle
  es la excepción, no la regla — así que este campo es opcional **con
  fallback** a `ga4_property_id` cuando no está configurado (`seccionMeta`
  recibe `cliente.meta_ads_ga4_property_id ?? cliente.ga4_property_id` ya
  resuelto desde `obtenerResultadosCliente`), preservando el comportamiento
  actual para todos los clientes que sí comparten GA4 del sitio con Meta.
- **`IntegracionesPanel.tsx`**: nuevo campo "GA4 Property ID (landing de
  Meta Ads)", con nota explicando que es la excepción (opcional) frente al
  de Google Ads (la norma para ese canal). `guardarConfigApis`
  (`lib/data/cliente-actions.ts`) y `getClienteDetalle`
  (`lib/data/cliente-detalle.ts`) lo persisten/leen igual que el resto de
  campos de integraciones.
- **Mismo fallback aplicado al cron `snapshot-resumen-clientes`** (lista de
  `/clientes`, §KPIs del día): `snapshotResumenListaClientes`
  (`lib/metricas/resumen-lista-clientes.ts`) tenía el mismo gap (usaba
  `ga4_property_id` sin considerar una landing dedicada de Meta) — corregido
  con el mismo criterio `meta_ads_ga4_property_id ?? ga4_property_id`, para
  que la lista de clientes tampoco se quede sin datos (o, peor, sin
  detectarlo, ya que acá el campo vacío solo hacía que el cron se saltara
  el servicio en silencio, no que mostrara un número inflado).
- Verificado de punta a punta contra Postgres local (migración 0018
  aplicada limpia, columna confirmada) + `next dev` real + Playwright,
  logueado como Marcel: guardar el campo nuevo en la ficha de Tecny Stand
  persiste correctamente (confirmado tanto en la UI tras recargar como
  directo en la base). No se pudo repetir la verificación contra la
  cuenta real de Fiavelle (sin credenciales OAuth de Google en este
  entorno, mismo límite de siempre) — el usuario completa el campo real
  en producción una vez desplegado. Typecheck, lint y los 21 tests de
  vitest en verde.

**Migración 0018 aplicada contra producción — faltaba, rompía todas las
fichas de cliente.** El usuario reportó "no puedo entrar a las fichas de
los clientes" justo después del merge de la ronda anterior: la migración
`0018_meta_ads_ga4_property.sql` (columna `clients.meta_ads_ga4_property_id`)
solo se había aplicado contra el Postgres local de esta sandbox, nunca
contra producción — mismo patrón de bug ya documentado varias veces en
este archivo (código desplegado que asume un esquema que la base real
todavía no tiene). `getClienteDetalle` consulta esa columna sin excepción
al abrir cualquier ficha, así que la consulta fallaba con
`column does not exist` para **todo** cliente, no solo Fiavelle. Confirmado
contra `_migrations` real (`select nombre from _migrations order by nombre
desc limit 5` mostraba hasta `0017`) antes de aplicar nada. Aplicada vía
`POST /database/query` de la Management API de Supabase (mismo mecanismo
de siempre) con un token nuevo que compartió el usuario, registrada en
`_migrations` (18 filas) y verificada con una consulta real idéntica a la
de `getClienteDetalle` contra tres clientes reales (DNL, Comercial Loyola,
Filtrocentro) — corrió limpio, confirmando que las fichas volvían a
funcionar.

**Bug real encontrado con CICCOF, investigado en vivo con el usuario
(capturas reales de GA4 Explorar) — el cruce de conversiones de Meta Ads
por campaña compara por nombre contra algo que a veces no es un nombre:**
tras corregir el GA4 de la landing de Fiavelle, el usuario reportó una
discrepancia nueva en CICCOF: la campaña "CICCOF | Landing → WhatsApp"
(790 clics, tráfico real al sitio) mostraba 0 conversiones en Kaizen
mientras GA4 reportaba 18 eventos clave reales de tráfico Paid Social —
y la otra campaña del cliente ("WhatsApp directo", sin landing, conteo
propio de Meta) sí mostraba un número creíble (7, cerca de los ~5
WhatsApp reales que confirmó la clienta), descartando que el problema
fuera de ese lado. Se armó junto con el usuario (guiándolo paso a paso
por la UI de GA4 Explorar, que no conocía) una exploración con la
dimensión "Campaña de la sesión" filtrada a canal "Paid Social" — la
tabla resultante mostró **IDs numéricos** ("52589306742168") en vez de
nombres legibles. Causa real: esta cuenta arma el `utm_campaign` de sus
links con el ID de la campaña de Meta, no con su nombre — el match por
nombre normalizado (`normalizar(c.nombre)`, ya usado para Google Ads y
aceptado como supuesto conocido) nunca iba a encontrar coincidencia
contra un ID, así que la columna quedaba en 0 aunque hubiera conversiones
reales — no era un problema de GA4 ni de configuración del cliente, sino
del supuesto de que `utm_campaign` siempre es el nombre.

- **`lib/meta/client.ts`**: `obtenerCampanasMeta` ahora pide también
  `campaign_id` en el mismo insights call — `CampanaMeta` gana el campo
  `id` (el ID real de la campaña en Meta).
- **`lib/data/resultados.ts`**, `seccionMeta`: el mapa
  `conversionesGa4PorCampana` (construido desde `sessionCampaignName` de
  GA4, sea lo que sea que contenga — nombre o ID) ahora se consulta dos
  veces por campaña: primero por nombre normalizado, y si no hay match,
  por el ID real de la campaña — cualquiera de los dos formatos que use
  la cuenta de Meta real encuentra su conversión correspondiente. Sin
  match en ninguno de los dos, sigue cayendo en 0 (nunca rompe el
  render), igual que antes.
- **Alcance deliberado**: no se tocó el matching por nombre de Google Ads
  (`obtenerCampanasPagadoGA4`/`seccionGoogleAds`) — mismo tipo de riesgo
  en teoría, pero Google Ads normalmente auto-etiqueta sus URLs
  (`gclid`) en vez de depender de un `utm_campaign` manual como Meta, así
  que el perfil de riesgo es distinto y no hay ningún reporte real que lo
  confirme todavía; se deja documentado acá como sospecha, no como bug
  confirmado.
- Verificado por cálculo directo contra los números reales de la captura
  de GA4 que compartió el usuario (la campaña con más tráfico, id
  "52589306742168", tenía 24 sesiones/22,14 eventos clave en GA4 — el
  mismo orden de magnitud que las 790 sesiones reales de "CICCOF |
  Landing → WhatsApp" en un rango de fechas más amplio) — no se repitió
  el ritual de Postgres local + Playwright porque es un cambio puro de
  lógica de matching sin esquema nuevo de por medio, y este entorno sigue
  sin credenciales reales de Meta/Google para probar la llamada en vivo
  de todas formas (mismo límite de siempre). Typecheck, lint y los 21
  tests de vitest en verde.

**Agente de optimización de Ads — Fase 1 (lectura + plan + chat)**, pedido
explícito del usuario: un botón "Iniciar optimización" en cada servicio del
bloque de Ads que abre una sesión con un agente de Claude que revisa el
historial, audita la cuenta, arma un plan priorizado de la semana y sigue
conversando para dejar todo listo; el resumen que se confirma es lo que va a
la bitácora. Plan completo y fases en `docs/plan-agente-optimizacion.md`
(decisiones del usuario: Meta + API real de Google Ads a futuro, el agente
propone y ejecuta con aprobación por acción en una fase posterior, Ads
primero, SEO después, chat dentro de la optimización).

- **Migración `0019_agente_optimizacion.sql`** (`agent_sessions` — plan en
  `jsonb`, borradores de resumen/hallazgos, `procesando_desde` como
  bloqueo contra dos turnos simultáneos — y `agent_messages`, con el
  contenido en el formato de bloques de la API). **NO aplicada contra
  producción**: sin token de Management API en esta ronda. Sin ella el
  botón rompe (misma trampa de siempre) — aplicarla antes de dar por
  desplegado el feature.
- **Memoria de las últimas optimizaciones**: `construirMensajeInicial`
  (`lib/agente/contexto.ts`) mete en el primer mensaje, por código y no
  por buena voluntad del modelo, las últimas 5 optimizaciones realizadas
  del servicio (resumen, hallazgos, próximos pasos, y el plan estructurado
  de cada sesión con el estado de cada ítem) más los pendientes heredados;
  si hay menos de 3, avisa. Lo que queda abierto en el plan al cerrar
  (`pendiente`: acciones, "esperar_datos" con fecha de revisión) se guarda
  en `optimizations.proximos_pasos`, así la próxima sesión lo encuentra.
- **Agente** (`lib/agente/loop.ts`): loop manual con `@anthropic-ai/sdk`
  (`claude-opus-5-5`, override con `AGENTE_MODEL`, esfuerzo `high`), cada
  mensaje se guarda apenas termina; un turno cortado a medias se repara
  al reanudar (tool_use huérfanos). Herramientas de **solo lectura**
  (`lib/agente/herramientas.ts`): historial, bitácora/reuniones, pacing,
  aprobaciones abiertas, Meta (cuenta/campañas/serie diaria), GA4
  Paid Social por campaña, y para Google Ads el proxy de GA4 — con la
  limitación declarada en el prompt. Más `guardar_plan` y
  `guardar_resumen` internas. Ninguna escribe en Meta/Google.
- **Ruta de streaming** `app/api/agente/[sessionId]/mensaje` (NDJSON,
  `maxDuration = 300`): requiere que el plan de Vercel permita 300 s.
- **UI**: `/optimizaciones/[id]/agente` (chat + plan lateral con
  marcar hecha/descartar + resumen editable + cierre). El botón sale en
  `BloqueCard` ("Iniciar optimización con el agente" / "Continuar").
- **Cierre compartido**: la lógica de "Completar servicio" se extrajo a
  `lib/data/optimizacion-ads-completar.ts` y la usan el bloque y el cierre
  con el agente (bitácora interna + ClickUp con `after()`, cierre de la
  tarea, próxima semana, que nunca cae en el pasado si se cerró tarde).
  Efecto colateral deliberado: "Completar servicio" ahora también
  sincroniza la bitácora a ClickUp en el momento (antes quedaba
  `pendiente_sync` hasta el cron diario).
- **Verificado** contra Postgres local + `next dev` + Playwright con un
  mock de la API de Anthropic (`ANTHROPIC_BASE_URL`; este entorno tiene la
  variable apuntando a la API real, hay que pasarla por el shell al
  levantar Next, `.env.local` no la pisa): iniciar → el agente responde y
  usa herramientas → plan en el panel → pedir resumen → marcar hecha →
  cerrar; la base queda con la optimización `realizada`, hallazgos y
  próximos pasos guardados, bitácora creada y sesión `cerrada`. **No
  probado contra la API real de Anthropic, Meta ni GA4** (sin
  credenciales en este entorno) — falta que el usuario lo pruebe en
  producción. Typecheck, lint y 21 tests en verde.
- **Falta (Fases 2-3)**: API real de Google Ads (requiere developer token
  de Google), ejecución de cambios con aprobación por acción, SEO.

**Bug real: el responsable de una tarea de ClickUp ya creada nunca se
actualizaba** — descubierto al revisar el workspace real: de 10 tareas
`optimizacion` creadas por Kaizen, solo 3 tenían responsable (varias de Ads
de Tecny Stand/Provetec/Gonfernic sin nadie, aunque en Kaizen el responsable
es Paulete). Dos causas: (1) `syncOptimizationTaskToClickUp` mandaba
`assignees: [id]` también en el `PUT` de una tarea existente, pero la API de
ClickUp solo acepta ese arreglo al crear; al actualizar espera
`{add: [...], rem: [...]}` — así que reasignar desde el dashboard (regla D)
nunca cambiaba nada en ClickUp; (2) la reasignación masiva de Andrés a
Paulete (migración 0015) se hizo por SQL y nunca disparó un sync.
Corregido: para una tarea existente se lee su lista actual de asignados y se
calcula el `{add, rem}` (`lib/clickup/asignados.ts`, con tests) para que
quede solo el responsable de Kaizen; solo se toca si ese usuario tiene
`clickup_user_id` mapeado (si no, se deja como estaba). Nuevo botón admin
"Resincronizar tareas de ClickUp" en `/ajustes`
(`resincronizarTareasClickUp`, por lotes de 20, idempotente) para corregir
de una vez las tareas que ya existen. Verificado con `fetch` simulado contra
Postgres local: el `PUT` sale con `assignees: {add:[111], rem:[99]}`; no se
probó contra la API real de ClickUp (sin token en este entorno). Typecheck,
lint y 25 tests en verde.

**Kaizen deja de gestionar las optimizaciones SEO (por ahora)** — pedido
explícito del usuario: Marcel lleva las optimizaciones de posicionamiento en
su propio sistema, no las anota en Kaizen y envía los informes él mismo los
28 de cada mes; Kaizen es hoy solo para el trabajo de Paulete (Ads), y si se
suma alguien al equipo se le incluyen sus tareas. Sí se necesitan los
resultados de posicionamiento (GSC/GA4) para las reuniones con clientes.

- **`lib/config.ts` → `OPTIMIZACIONES_SEO_EN_KAIZEN = false`** (constante en
  código, no columna en `settings`, a propósito: una columna nueva leída por
  `getSettings()` habría roto toda la app si la migración no llegaba a
  producción, la trampa de siempre). Con `false`, completar el onboarding de
  un cliente SEO ya no le asigna viernes ni crea su primera optimización ni
  su tarea de ClickUp; la alerta "informes SEO pendientes" del dashboard
  se apaga. Poner `true` si alguien del equipo pasa a llevar SEO en Kaizen.
- **Migración `0020_cancelar_optimizaciones_seo.sql`** (solo datos): las
  optimizaciones SEO pendientes (`programada`/`atrasada`/`bloqueada`) pasan
  a `cancelada` (no se borran; el historial de las realizadas queda
  intacto). El calendario y "Hoy / Esta semana" ahora excluyen `cancelada`
  (antes la mostraban), y el job `reintentar-sync` y el botón
  "Resincronizar tareas de ClickUp" no las vuelven a empujar a ClickUp.
  **Aplicada solo en la base local; falta aplicarla contra producción** (sin
  token de Management API en esta ronda). Hasta entonces las 6 optimizaciones
  SEO pendientes siguen programadas en producción.
- **Sin tocar, a propósito**: el servicio SEO sigue existiendo en la ficha
  (vigencia, integraciones GSC/GA4, checklist de onboarding) y la pestaña
  Resultados sigue mostrando SEO/AEO. Las tareas SEO que Kaizen ya creó en
  ClickUp (asignadas a Marcel) siguen ahí: borrarlas o cerrarlas queda a
  decisión del usuario.
- Verificado contra Postgres local + `next dev` + Playwright: la migración
  cancela las 6 SEO y no toca las 41 de Ads; el dashboard y el calendario
  (ago-nov) cargan sin errores y sin optimizaciones SEO. Typecheck, lint y 25
  tests en verde.

**Calendario semanal de Ads: ahora todos los servicios aparecen en su día
cada semana** — reportado por el usuario viendo octubre: "solo algunos días
con bloque de ads, no me cuadra con la cantidad de clientes". Diagnóstico
contra producción: los 11 servicios de Ads activos sí tenían su día asignado
(`dia_semana_ads_asignado`), pero cada uno tenía **una sola** optimización
creada (la "próxima", que nacía recién al completar la anterior), no un
calendario semanal. Gonfernic · Google Ads no tenía ninguna.

- **`lib/data/ads-calendario.ts`** — `generarOptimizacionesAds`: para cada
  servicio de Ads activo (cliente activo, no pausado, con día asignado)
  crea su optimización de cada semana hasta 4 semanas hacia adelante
  (`lib/scheduling/ads-semanal.ts`, con tests; feriado → `diaHabilSiguiente`).
  Idempotente: no inserta si el servicio ya tiene una no cancelada esa
  semana ni esa fecha; lock `pg_advisory_xact_lock` contra cargas
  simultáneas. Se corre al cargar `/calendario` y `/dashboard`
  (`asegurarOptimizacionesAds`, nunca rompe la página), al completar una
  optimización (reemplaza el "insertar la de la semana siguiente", que ahora
  habría duplicado) y en un cron diario nuevo
  `app/api/cron/generar-optimizaciones-ads` (`vercel.json`, 09:00 UTC).
- **Tareas de ClickUp solo de la semana en curso** (decisión del usuario):
  las filas futuras nacen con `sync_status = 'ok'` y sin tarea (así el job de
  reintento no las toma); `sincronizarTareasSemanaEnCurso` (mismo cron)
  crea las de lunes a domingo de esta semana. El botón "Resincronizar tareas
  de ClickUp" de `/ajustes` también incluye las de esta semana sin tarea.
- **Calendario sin cupos SEO** mientras `OPTIMIZACIONES_SEO_EN_KAIZEN` sea
  `false`: se ocultan los "0/2" de los viernes y la leyenda/ayuda de arrastre.
- **No migra nada** (sin migración nueva). Las optimizaciones pendientes y
  vencidas que ya existían (septiembre y principios de octubre) se dejan
  como están: siguen apareciendo como atrasadas hasta completarlas.
- Verificado contra Postgres local + `next dev` + Playwright: con 3
  servicios de Ads el calendario pasó de 1 a 13 optimizaciones pendientes,
  una segunda carga no creó ninguna y no hay duplicados servicio+fecha.
  Typecheck, lint y 31 tests en verde. **No probado** el cron contra
  ClickUp real ni el cierre de una optimización (`after()` no corre fuera de
  una petición real).

**Agente de optimización: modo manual (sin API de Anthropic)** — la
`ANTHROPIC_API_KEY` de producción se quedó sin saldo ("credit balance is too
low") y la agencia no va a cargar la API: Paulete solo tiene la suscripción de
Claude, que es un producto de facturación aparte y no sirve desde un servidor.
Se resolvió con un flujo donde Kaizen arma el contexto y la persona trabaja en
Claude (claude.ai o la extensión del navegador, con la skill de paid media).

- **`lib/config.ts` → `agenteIntegradoActivo()`** (`AGENTE_INTEGRADO=1`): el
  chat integrado queda apagado por defecto aunque exista la key; la ruta
  `/api/agente/[sessionId]/mensaje` responde 403 si no está activo. El código
  del agente integrado no se tocó: con una key con saldo basta poner la
  variable en Vercel y redeploy.
- **Briefing** (`lib/agente/briefing.ts`, se arma al abrir la pantalla con
  datos al día, no se guarda): instrucciones de trabajo para Claude, historial
  de las últimas 5 optimizaciones, pendientes/en espera heredados (los mismos
  helpers de `contexto.ts`), presupuesto del mes, aprobaciones abiertas,
  bitácora y reuniones de 30 días, y cifras de la cuenta de los últimos 14 días
  (Meta + GA4 Paid Social, o GA4 de la landing para Google Ads) en mejor
  esfuerzo: si una API falla, ese bloque dice "no disponible" y el resto sigue.
  Termina pidiendo un formato fijo: `## RESUMEN`, `## HALLAZGOS`, `## PLAN` con
  un bloque json de ítems.
- **Pegar la respuesta** (`lib/agente/respuesta.ts` + `cargarRespuestaManual`
  en `agente-actions.ts`): parser tolerante (tests en `respuesta.test.ts`) que
  carga plan, resumen y hallazgos como borrador editable; los ítems con el mismo
  id conservan su estado si se vuelve a pegar. El cierre es el mismo de siempre
  (`cerrarOptimizacionConAgente`), así que lo que quede `pendiente` en el plan
  pasa a `proximos_pasos` y el briefing de la próxima semana lo encuentra.
- **UI**: misma pantalla `/optimizaciones/[id]/agente`; en modo manual la
  columna izquierda son dos pasos (copiar briefing, pegar respuesta) en vez del
  chat. El botón del bloque pasó a "Iniciar optimización".
- Verificado contra Postgres local + `next dev` + Playwright: iniciar, copiar el
  briefing (portapapeles), pegar una respuesta de ejemplo, marcar un ítem, cerrar
  → optimización `realizada` con resumen, hallazgos y "en espera" guardados.
  Sin migración nueva. **No probado** con cifras reales de Meta/GA4 en el briefing
  (sin credenciales aquí). Los informes con IA siguen necesitando la API; sin
  saldo quedan con las secciones narrativas vacías (degradan solos).

**Integración con la API de Google Ads (lectura)** — pedido de Paulete para
traer los datos exactos de las campañas (GA4 no coincide con Ads: otra
atribución, costo en 0 sin vínculo, campañas "(not set)", y el filtro viejo
`sessionMedium = cpc|paid` dejaba entrar tráfico de Meta). Plan completo en
`docs/plan-google-ads-api.md`.

- **Acceso**: Bigbuda no tenía cuenta de administrador; se creó la MCC
  "Bigbuda" (948-990-2568). Las cuentas de Ads son de cada cliente: Kaizen
  prueba primero el acceso directo del usuario de Google conectado y, si Google
  responde `USER_PERMISSION_DENIED`, reintenta con `login-customer-id` = MCC
  (`lib/google/ads.ts`, recuerda cuál funcionó por cuenta). **Google eliminó los
  developer tokens en septiembre de 2026**: el nivel de acceso lo da el proyecto
  de Google Cloud de las credenciales OAuth (se pidió "Explorador"; Básico y
  Estándar exigen verificar la empresa). Kaizen no envía developer token; la
  versión de la API es `v23` (`GOOGLE_ADS_API_VERSION` para cambiarla; Google
  retira versiones cada ~12 meses).
- **Datos**: `lib/google/ads-datos.ts` — resumen, campañas (con cuota de
  impresiones perdida por presupuesto y ranking), serie diaria, términos de
  búsqueda, keywords con nivel de calidad, anuncios con su fuerza e historial de
  cambios. Montos en micros convertidos a unidades; moneda de la cuenta sin
  convertir. Los nombres de campos GAQL están escritos de memoria y **sin probar
  contra la API real**: si un bloque falla, el briefing dice "no disponible: …".
- **Config**: migración 0021 (`clients.google_ads_customer_id`, ficha del cliente
  con botón "Probar conexión") y 0022 (valor `google_ads` en `metric_fuente`,
  para cachear el resumen sin chocar con el proxy de GA4). El OAuth ahora pide
  siempre el permiso `adwords`.
- **Dónde se usa hoy**: briefing de Google Ads (6 bloques en paralelo) y pestaña
  Resultados de Google Ads (KPIs, clics/conversiones por día, campañas). Sin ID de
  cuenta, Resultados sigue con el proxy de GA4 y lo dice en la nota al pie.
  **Falta**: informes, pacing automático y alerta "sin conversiones ayer" siguen
  con GA4.
- **Dos bugs de configuración encontrados en el camino** (no de código):
  `NEXT_PUBLIC_APP_URL` con "/" final daba `redirect_uri_mismatch` al reconectar
  Google y `//` en los enlaces de ClickUp (ahora `lib/app-url.ts` la normaliza); y
  el deploy falló porque `next/font/google` descarga Onest en cada build (ahora
  alojada en `app/fonts/`).

**Resultados: rangos de 7 días y "Este mes"** — pedido de Paulete ("7 días, 14
días, 28 días y este mes"). `lib/resultados-rango.ts` (sin dependencias de
servidor, con tests) concentra el parseo del parámetro `rango` de la URL
(`7|14|28|90|mes`, cualquier otro valor cae a 28), las etiquetas del selector y el
cálculo de fechas. Para "Este mes" (día 1 a hoy) el período de comparación son los
**mismos días del mes anterior** (1-5 nov vs. 1-5 oct, sin pasarse del último día de
un mes más corto), no el mes completo ni la ventana inmediatamente anterior. Se
conservó el rango de 90 días. El retraso de 3 días de Search Console sigue
aplicándose igual: el día 1 del mes, SEO muestra datos hasta ~3 días antes.

---

## 1. Contexto

Bigbuda es una agencia de marketing digital (Santiago · Toronto) con múltiples líneas de servicio. Esta plataforma es **exclusivamente para el equipo de marketing**, que gestiona solo dos de ellas:

- **Marketing pagado:** Meta Ads y Google Ads
- **Posicionamiento:** SEO · AEO · GEO

Otros servicios de la agencia (desarrollo web, etc.) quedan **fuera del alcance** de esta herramienta.

Hoy la planificación de optimizaciones, el registro de trabajo y la confección de informes se hacen de forma manual y dispersa. Se necesita una plataforma central que organice el ciclo operativo completo de cada cliente.

## 2. Objetivo del proyecto

Construir una **web app interna (equipo de agencia)** que funcione como dashboard y planificador de clientes, integrada con **ClickUp** en dos puntos:

1. **Bitácora por cliente:** cada registro de optimización se escribe automáticamente en el ClickUp Doc del cliente (con fallback a bitácora interna si la API falla).
2. **Calendario del equipo:** los bloques de trabajo de optimización se crean como tareas con fecha/hora en ClickUp, asignadas al miembro responsable, visibles en la vista Calendario de ClickUp.

Además, la plataforma **genera borradores editables de informes** (con la estructura y diseño de los informes de referencia adjuntos) y **registra su envío**.

## 3. Alcance funcional

### 3.1 Gestión de clientes

- CRUD de clientes: nombre, empresa, contacto (nombre, email, teléfono), sitio web, industria, logo (opcional).
- **Servicios contratados** por cliente (puede tener 1, 2 o los 3; cada uno se trata como servicio independiente con su propia fecha de inicio, registro y seguimiento):
  - `SEO-AEO-GEO`
  - `Meta Ads`
  - `Google Ads`
- **Vigencia del servicio:** cada servicio registra su **período contratado** (ej: 3, 6, 12 meses o indefinido) con fecha de inicio y **fecha de término** calculada o manual. La plataforma alerta cuando un servicio esté por vencer (configurable, default 20 días antes) para avisar al cliente y gestionar la **renovación**; al renovar se extiende la fecha de término conservando el historial.
- **Descuentos:** por cliente se puede registrar uno o más descuentos con: descripción, % o monto, **fecha de inicio** y **fecha de término (plazo)**. La plataforma debe mostrar alertas cuando un descuento esté por vencer (configurable, default 15 días antes) y marcarlo como vencido automáticamente.
- Estado del cliente: activo / pausado / finalizado.
- Mapeo ClickUp por cliente: `clickup_doc_id` (bitácora), `clickup_list_id` (donde se crean las tareas de bloques de trabajo).

### 3.2 Planificador / Calendario central

Vista de calendario (mensual y semanal) que muestra todos los eventos operativos de todos los clientes, con filtros por cliente, servicio y responsable.

**Reglas de programación automática (motor de scheduling):**

**A) Optimización de posicionamiento (SEO-AEO-GEO):**
- Frecuencia: **1 optimización al mes por cliente**.
- Se ejecutan **solo los viernes**, con un **máximo de 2 optimizaciones por viernes** (2 clientes distintos por viernes).
- Cada optimización incluye el **envío de informe** al cliente ese mismo día (el evento debe tener checklist: optimización realizada ✓ / informe enviado ✓).
- El motor debe **distribuir automáticamente la cartera de clientes activos en los viernes del mes** respetando el límite de 2 por viernes. Si la cartera excede la capacidad mensual (viernes del mes × 2), alertar al administrador para redistribuir manualmente.
- La asignación de cada cliente a "su viernes del mes" debe ser estable mes a mes (mismo viernes ordinal, ej: 2.º viernes), con posibilidad de reasignar manualmente con drag & drop.

**B) Optimización de campañas de marketing (Meta/Google Ads):**
- Frecuencia: **semanal, todos los miércoles desde las 16:00** (hora de Chile, `America/Santiago`).
- El bloque de los miércoles agrupa todos los servicios de marketing activos (**Meta Ads y Google Ads se tratan por separado**: si un cliente tiene ambos, aparecen como dos ítems independientes, cada uno marcable como completado con su propia nota).
- **1 informe mensual por cada servicio de marketing activo** (Meta Ads y Google Ads por separado): la plataforma genera el evento "Confeccionar informe mensual" en la primera semana de cada mes (configurable) y el borrador editable correspondiente (ver 3.4).

**C) Registro de cada optimización:**
- Al completar una optimización se registra: cliente, servicio, fecha/hora realizada, responsable, resumen de lo hecho (texto libre + campos estructurados opcionales: tareas ejecutadas, hallazgos, próximos pasos), y **fecha de la próxima optimización** (propuesta automáticamente por el motor según las reglas A/B, editable).
- Cada registro dispara la **escritura en la bitácora ClickUp** (ver 3.3).

**D) Feriados y ausencias (reprogramación automática):**
- La plataforma mantiene un **calendario de feriados de Chile** (tabla editable, precargada por año). Si una optimización cae en feriado, el motor la **reprograma automáticamente** al día hábil más cercano según la regla: SEO → viernes anterior o siguiente (configurable, default: viernes anterior, respetando el límite de 2 por viernes); marketing → jueves siguiente a las 16:00.
- **Ausencias del equipo:** cada usuario puede registrar períodos de vacaciones/licencia. Si el responsable de una optimización está ausente en la fecha programada, el dashboard lo alerta y permite **reasignar responsable** en un clic (actualizando también el assignee de la tarea en ClickUp).
- Toda reprogramación queda registrada (fecha original → nueva fecha, motivo) y se refleja en la tarea de ClickUp.

### 3.3 Bitácora por cliente (integración ClickUp Docs)

- Cada cliente tiene un ClickUp Doc como bitácora. Al guardar una optimización, la plataforma agrega una entrada al Doc vía **ClickUp API** con formato estándar:

```
## [YYYY-MM-DD] Optimización {SEO-AEO-GEO | Meta Ads | Google Ads}
**Responsable:** {nombre}
**Realizado:** {resumen}
**Hallazgos:** {opcional}
**Próxima optimización:** {fecha}
**Informe:** {enviado el YYYY-MM-DD | pendiente}
```

- Endpoints ClickUp a usar: API v3 de Docs (`POST /docs/{doc_id}/pages` o actualización de página existente según convenga; investigar y elegir el patrón más robusto: **una página por mes** dentro del Doc es la estructura preferida).
- **Fallback obligatorio:** si la API de ClickUp falla (timeout, rate limit, permisos), el registro queda guardado en la **bitácora interna de la plataforma** con estado `pendiente_sync`, y un job de reintento lo sincroniza después. La bitácora interna siempre existe como espejo (fuente de verdad local), navegable por cliente con timeline cronológico.

### 3.4 Generador de informes (borrador editable + registro de envío)

- La plataforma genera un **borrador editable** de informe por cliente. Existen **dos formatos** según el servicio:
  - **Informe SEO-AEO-GEO (formato completo):** sigue la estructura de los informes de referencia (PDFs adjuntos: Filtrocentro y Provetec Mining), detallada más abajo.
  - **Informe de marketing Meta Ads / Google Ads (formato reducido):** mismo sistema visual, pero condensado en ~6 slides que responden tres preguntas, pensado para lectura de 3 minutos:
    1. **Portada** (igual al formato completo, con el servicio correspondiente).
    2. **01 · ¿Cómo vamos?** — números clave del mes pre-llenados desde las APIs (3.14): inversión vs. presupuesto (pacing), resultados/conversiones, CPC/CTR o costo por conversión, con **delta vs. mes anterior**. Un slide de cifras grandes + el slide "Inversión del mes".
    3. **02 · ¿Qué mejoramos?** — 3-5 acciones del mes en lenguaje de negocio, **sin detalle técnico** (una línea por acción). Se pre-llena desde los registros de optimización de los miércoles (resúmenes de la bitácora del período), y el equipo edita/condensa.
    4. **03 · ¿Qué proyectamos?** — qué esperar de estas mejoras en el próximo período, cerrando con un **insight destacado de negocio**: una frase sólida que conecte las acciones con el rendimiento comercial del cliente (ej: "bajar el costo por cotización de $X a $Y significa que el mismo presupuesto genera Z cotizaciones más al mes"). El insight es el corazón del informe.
    5. **Cierre** — versión compacta de garantías + logo.
  - **Asistencia de IA (opcional, Fase 4):** botón "generar borrador de insight" que llama a la Anthropic API desde el backend con los datos del período + los registros de bitácora, y propone el resumen de "¿cómo vamos?" y el insight de negocio. Siempre editable; nunca se envía sin revisión humana. (La agencia ya usa este patrón en su dashboard de resultados, sección Recomendaciones.)
- El equipo edita el borrador, exporta a PDF y marca el envío.
- **Estructura de secciones del formato completo SEO-AEO-GEO (plantilla fija, contenido editable):**
  1. **Portada** — logo bigbuda, "Informe de optimización SEO · AEO · GEO" (o Marketing), mes/año, nombre del cliente en tipografía gigante, bajada de una frase, chips de servicios, "Preparado para {contacto} · {empresa}", pie "bigbuda · Santiago · Toronto", nota de confidencialidad.
  2. **01 · En una frase** — resumen ejecutivo en 2-4 líneas, con palabras clave destacadas en color acento.
  3. **02 · Nuestro enfoque** — "Rigor primero: lo que decidimos no hacer" (lista de 3-4 decisiones con justificación breve; opcionalmente una cita del cliente).
  4. **03 · Punto de partida** — diagnóstico en pares métrica destacada + explicación de una línea (4-6 ítems).
  5. **04 · Lo que dejamos funcionando** — tres columnas: SEO ("Que Google te elija"), AEO·IA ("Que la IA te cite"), GEO ("Que te ubiquen en…"), con bullets. Seguido de slides "El detalle · Qué hicimos y por qué" en formato acción → POR QUÉ.
  6. **05 · Resultados en números** — 3-6 cifras grandes con leyenda (antes/después). Incluye slide "Antes/Después: títulos que ahora venden" con título antiguo tachado y nuevo en negrita.
  7. **06 · Impacto proyectado** — tres horizontes: Semanas 2-4, Meses 1-3, Meses 3-6, cada uno con título y párrafo; nota final sobre el factor decisivo.
  8. **07 · Hoja de ruta** — 5 próximos pasos numerados con descripción de una línea.
  9. **08 · Garantías del trabajo** — "Hecho con red de seguridad": 4 tarjetas (Sin tocar tu diseño · Verificado en vivo · Sin inventar nada · Reversible) y cierre con logo.
- **Diseño visual (tokens del sistema de referencia):**
  - Fondo: negro/carbón (`#0d0d0d` aprox.), con sutiles formas circulares más claras de fondo.
  - Acento: dorado/ámbar (`#e8b06e` aprox.) para números, keywords, etiquetas de sección y subrayados.
  - Texto principal blanco/gris claro; secundario gris medio.
  - Etiquetas de sección en mayúsculas con letter-spacing amplio (`0 1 · E N U N A F R A S E`).
  - Títulos grandes: primera parte en peso light, remate en **bold** ("De dónde **partimos**").
  - Formato apaisado 16:9 (una "página" = un slide).
  - Pie de página: logo bigbuda + nombre cliente a la izquierda, etiqueta de sección a la derecha.
- **Funcionalidad:**
  - Editor por secciones (campos estructurados + rich text donde aplique), autoguardado, duplicar informe del mes anterior como base.
  - **Exportar a PDF** manteniendo el diseño (render HTML/CSS → PDF con Playwright/Puppeteer, apaisado 16:9).
  - **Registro de envío:** fecha de envío, medio (email/WhatsApp/otro), destinatario, estado (borrador / listo / enviado). Al marcar "enviado", se registra en la bitácora ClickUp del cliente.
  - Historial de informes por cliente.

### 3.5 Bloques de trabajo en calendario del equipo (ClickUp)

- Al programar optimizaciones, la plataforma crea/actualiza **tareas en ClickUp** (en la lista configurada por cliente o en una lista "Operaciones" global, configurable) con:
  - `name`: "Optimización {servicio} — {cliente}"
  - `start_date` y `due_date` con hora (viernes para SEO; miércoles 16:00 para marketing)
  - `assignees`: miembro(s) del equipo responsable(s)
  - `tags`: `optimizacion`, `seo` | `ads`, nombre del cliente
  - Descripción con link directo a la ficha del cliente en la plataforma.
- Estas tareas aparecen en la **vista Calendario de ClickUp** del equipo — ese es el requisito, no crear calendario externo.
- Sincronización bidireccional mínima: si la tarea se completa en ClickUp, la plataforma la refleja (vía webhook de ClickUp o polling; preferir **webhooks**: `taskStatusUpdated`).

### 3.6 Repositorio de prompts

- CRUD de prompts de trabajo con: título, categoría (`SEO`, `AEO`, `GEO`, `Meta Ads`, `Google Ads`, `Informes`, `Otros`), sub-etiquetas libres, contenido del prompt (soporte markdown y variables tipo `{{cliente}}`, `{{url}}`, `{{mes}}`), notas de uso, herramienta destino (Claude, ChatGPT, extensión Chrome, etc.).
- **Versionado:** cada edición guarda versión anterior (historial consultable, restaurar versión).
- Búsqueda full-text y filtro por categoría.
- Botón "copiar con variables resueltas": seleccionar cliente y la plataforma reemplaza las variables antes de copiar al portapapeles.
- Vincular prompts a tipos de optimización (ej: la optimización SEO mensual sugiere los prompts de su categoría).

### 3.7 Dashboard de inicio

- **Hoy / Esta semana:** optimizaciones programadas, responsables, estado.
- **Alertas:** descuentos por vencer, **servicios por vencer** (clientes con período contratado próximo a terminar, para avisarles con anticipación y gestionar la renovación), optimizaciones atrasadas, informes pendientes de envío, registros con `pendiente_sync` a ClickUp, onboarding estancado, desviaciones de pacing de presupuesto, aprobaciones de cliente sin respuesta y conflictos por feriados/ausencias.
- **Vista por cliente:** ficha con servicios, fechas de inicio, descuentos, última y próxima optimización, últimos informes, acceso a bitácora.
- KPIs simples de operación: % de cumplimiento del calendario del mes, informes enviados vs. planificados.

### 3.8 Onboarding de clientes nuevos

- Al crear un cliente (o activar un servicio nuevo), la plataforma genera un **checklist de onboarding** desde una plantilla editable por servicio. Ítems de referencia:
  - **Comunes:** contrato/propuesta firmada, kickoff agendado, brandbook y logos recibidos, creación del ClickUp Doc de bitácora, alta en esta plataforma.
  - **SEO-AEO-GEO:** acceso a GA4, acceso a Google Search Console, acceso al CMS/hosting (si aplica), verificación de sitemap.
  - **Meta Ads:** acceso a Meta Business Manager, píxel instalado y verificado, eventos de conversión configurados, método de pago/facturación aclarado.
  - **Google Ads:** acceso a la cuenta de Google Ads, etiqueta/conversiones verificadas, vinculación GA4 ↔ Google Ads.
- Cada ítem tiene estado (pendiente / solicitado / recibido), responsable y fecha. El servicio muestra un **% de onboarding completado**; la primera optimización no se programa hasta que los ítems marcados como *bloqueantes* estén completos (o el admin lo fuerce manualmente con advertencia).
- Alertas de onboarding estancado: ítems en "solicitado" por más de N días (default 5).

### 3.9 Control de presupuesto de pauta (pacing)

- Por cada servicio de ads (Meta / Google) se registra el **presupuesto mensual acordado** con el cliente (monto y moneda, CLP/USD).
- En cada optimización de miércoles, el responsable ingresa el **gasto acumulado del mes** (dato manual en v1; integración con APIs de Meta/Google queda como mejora futura).
- La plataforma calcula el **pacing**: % gastado vs. % del mes transcurrido, y alerta desviaciones sobre un umbral configurable (default ±15%): sobregasto (riesgo de agotar presupuesto antes de fin de mes) o subgasto (presupuesto ocioso).
- Historial de presupuesto y gasto por mes, visible en la ficha del cliente y disponible como dato para el informe mensual.

### 3.10 Checklists estándar por tipo de optimización

- Cada tipo de optimización tiene una **plantilla de checklist** editable por el admin, que define los pasos mínimos a revisar para asegurar consistencia sin importar quién ejecute:
  - **SEO-AEO-GEO mensual (ejemplo inicial):** revisar Search Console (cobertura, CTR, posiciones), revisar GA4 (tráfico orgánico y por IA), técnico (velocidad, indexación, errores), contenido/AEO (FAQs, datos estructurados), GEO/local (ficha, reseñas), registrar hallazgos, preparar y enviar informe.
  - **Ads semanal (ejemplo inicial):** revisar gasto y pacing, rendimiento por campaña/conjunto, pausar/ajustar según resultados, revisar creativos fatigados, registrar cambios realizados.
- Al ejecutar una optimización, el checklist se instancia y cada paso se marca; los pasos pueden tener **prompts vinculados** del repositorio (3.6), sugeridos en contexto.
- El registro de la optimización guarda el checklist completado (trazabilidad de qué se revisó).

### 3.11 Flujo de aprobaciones del cliente

- Registro de **solicitudes de aprobación** enviadas al cliente: tipo (creativo, presupuesto, texto/copy, otro), descripción, adjunto/link opcional, fecha de envío, canal.
- Estados: `enviado` → `aprobado` / `rechazado` / `sin respuesta`. Alerta automática si lleva más de N días sin respuesta (default 3), con opción de registrar el recordatorio enviado.
- Las aprobaciones pendientes aparecen en el dashboard y en la ficha del cliente; una optimización puede marcarse como **bloqueada por aprobación pendiente** (queda visible el motivo del atraso).
- Cada aprobación resuelta se registra en la bitácora del cliente (ClickUp + interna).

### 3.12 Offboarding (cierre de servicio)

- Cuando un servicio vence sin renovación o el cliente finaliza, se activa un **checklist de cierre**: informe final entregado, accesos revocados/devueltos (GA4, GSC, Business Manager, Google Ads), campañas pausadas o transferidas, bitácora archivada, cliente notificado formalmente.
- **Retención de datos:** al cerrar, la plataforma marca qué datos se conservan (historial de trabajo, informes) y permite **eliminar los datos personales del contacto** a solicitud, conforme a la Ley 21.719. El cliente queda en estado `finalizado` con su historial archivado y consultable (solo lectura).
- Si el cliente vuelve, se puede **reactivar** conservando el historial.

### 3.13 Retrospectiva del área (reporte interno mensual)

- La plataforma genera automáticamente, el primer día hábil de cada mes, un **reporte interno** del mes anterior con:
  - % de cumplimiento del calendario (optimizaciones realizadas vs. programadas, por servicio y por responsable).
  - Optimizaciones atrasadas o reprogramadas y sus motivos.
  - Informes enviados vs. planificados y días promedio de atraso.
  - Servicios renovados vs. vencidos sin renovar (retención).
  - Alertas de pacing disparadas en el mes.
  - Aprobaciones de clientes con demora.
- Vista histórica para comparar mes a mes. Es un reporte **interno del equipo** (no se envía a clientes); su objetivo es la mejora continua del proceso.

### 3.14 Integración de datos: GSC, GA4 y Meta (pre-llenado de métricas)

La agencia ya opera un dashboard de resultados (HTML estático en GitHub Pages, sin backend) que consume Google Search Console API v3, GA4 Data API y Meta Graph API v19 en vivo desde el navegador. **Ese dashboard no puede usarse como fuente de datos** (no tiene API propia ni persistencia); el planificador debe conectarse **directamente a las mismas tres APIs** desde su backend y convertirse en la capa de datos.

- **Configuración por cliente:** la ficha de cliente incorpora los mismos identificadores que hoy viven en el localStorage del dashboard (`bb_cl`): propiedad GSC (`sc-domain:` o URL), GA4 Property ID, Meta Ad Account ID, Facebook Page ID, Instagram Account ID. Incluir **importador del JSON exportado por el dashboard actual** para migrar la configuración en un paso.
- **Autenticación:**
  - **Google (GSC + GA4):** OAuth 2.0 **Authorization Code + PKCE con refresh token** a nivel de backend (scopes `webmasters.readonly` + `analytics.readonly`), eliminando la limitación de expiración a 1 hora del implicit flow actual. Cuenta de conexión configurable en settings.
  - **Meta:** token de System User (el mismo `META_TOKEN` que hoy usa el Cloudflare Worker), almacenado como secret del backend. Respetar las limitaciones documentadas mientras la app Meta esté en desarrollo.
- **Pre-llenado de informes (3.4):** al generar un borrador, un job trae las métricas del período y las inserta en las secciones correspondientes, todas **editables** después:
  - **Informe SEO-AEO-GEO:** GSC (clics, impresiones, CTR, posición media, top keywords con delta vs. período anterior) + GA4 (tráfico orgánico; sesiones/usuarios/conversiones desde fuentes IA: chatgpt.com, perplexity.ai, gemini.google.com, claude.ai, copilot.microsoft.com, etc.).
  - **Informe Meta Ads:** gasto, impresiones, clics, CPC, CTR, alcance, CPM, resultados por campaña.
  - **Informe Google Ads:** GA4 con filtro `sessionMedium = cpc/paid` — sesiones pagas, conversiones, costo/conversión (requiere vinculación Ads↔GA4), tabla por campaña.
- **Pacing automático (reemplaza el ingreso manual de 3.9):** el gasto acumulado del mes se obtiene de la API de Meta (y de GA4/Google Ads cuando la vinculación lo permita). El campo manual queda como fallback si la API falla o el cliente no está conectado.
- **Caché y resiliencia:** las métricas se cachean por cliente/período en la base de datos (snapshot con timestamp). Si una API falla al generar el informe, se usa el último snapshot con aviso visible de la fecha del dato. Reintentos con backoff, igual que la cola de ClickUp.
- **Limitaciones conocidas a respetar (heredadas del dashboard):** el tráfico desde IAs subestima porque varias plataformas no envían Referer (cae como "direct"); AI Overviews no es filtrable en GSC API. Documentar estos matices como nota al pie automática en las secciones de métricas de IA del informe.

### 3.15 Dashboard de resultados en vivo (pestaña "Resultados")

Nueva sección de la app que absorbe el dashboard de resultados existente de la agencia (HTML estático en GitHub Pages, cuyo código sirve como referencia funcional de métricas, llamadas y vistas), reconstruido de forma nativa sobre la capa de datos de 3.14:

- **Vista por cliente** con selector, mostrando en vivo: GSC (clics, impresiones, CTR, posición, top keywords), GA4 (tráfico orgánico, conversiones, tráfico desde IAs con la lista de dominios del dashboard original) y Meta (gasto, resultados, CPC, CTR, alcance) según los servicios activos del cliente. Rango de fechas configurable con comparación vs. período anterior.
- **Overlay de optimizaciones sobre los gráficos:** las series temporales marcan con líneas/hitos verticales las fechas de cada optimización registrada en la bitácora del cliente (y el envío de informes), para evaluar visualmente el efecto de cada intervención. Es la funcionalidad diferencial de esta vista: conectar el trabajo realizado con la evolución de las métricas.
- Usa la autenticación de backend con refresh tokens de 3.14 (sin expiración de sesión cada hora, a diferencia del dashboard original) y la configuración de IDs por cliente ya existente en la ficha (sin localStorage).
- Los datos consultados alimentan también los `metric_snapshots`, generando histórico consultable (el dashboard original no persiste datos).
- Implementación: parte de la **Fase 3** (comparte la capa de datos con el pre-llenado de informes). El dashboard antiguo se mantiene operativo hasta que esta pestaña lo reemplace; su retiro se decide tras un período de uso en paralelo.

## 4. Requisitos técnicos

### 4.1 Stack sugerido (ajustable si hay mejor criterio)

- **Frontend:** Next.js 14+ (App Router) + TypeScript + Tailwind. Componentes de calendario: FullCalendar o similar con drag & drop.
- **Backend:** API routes de Next.js o backend Node separado. Jobs programados (cron) para: generación mensual del calendario, reintentos de sync ClickUp, alertas de descuentos.
- **Base de datos:** PostgreSQL (Supabase recomendado por auth + storage + cron integrados).
- **Auth:** login por email para el equipo (roles: `admin`, `miembro`). Sin acceso de clientes en v1.
- **PDF:** render HTML → PDF con Playwright o Puppeteer (formato apaisado 1456×816 aprox., una página por sección).
- **Integración ClickUp:** API v2 (tasks, webhooks) + API v3 (docs). Token de API en variables de entorno; configuración de workspace/space/folder/lists desde un panel de ajustes en la app.
- **Zona horaria:** toda la lógica de scheduling en `America/Santiago`.

### 4.2 Modelo de datos (mínimo)

```
users(id, nombre, email, rol, clickup_user_id)
clients(id, nombre, empresa, contacto_nombre, contacto_email, telefono, sitio_web,
        industria, estado, clickup_doc_id, clickup_list_id,
        gsc_property, ga4_property_id, meta_ad_account_id, fb_page_id, ig_account_id,
        creado_en)
metric_snapshots(id, client_id, service_id NULL, fuente[gsc|ga4|meta], periodo_inicio,
                 periodo_fin, datos_json, obtenido_en)
services(id, client_id, tipo[seo_aeo_geo|meta_ads|google_ads],
         fecha_inicio, periodo_meses NULL, fecha_termino NULL,
         estado[activo|por_vencer|vencido|pausado], viernes_ordinal_asignado NULL)
service_renewals(id, service_id, fecha_renovacion, nueva_fecha_termino, notas)
discounts(id, client_id, descripcion, tipo[%|monto], valor, fecha_inicio,
          fecha_termino, estado[activo|por_vencer|vencido])
optimizations(id, client_id, service_id, tipo, fecha_programada, fecha_realizada,
              responsable_id, resumen, hallazgos, proximos_pasos,
              proxima_fecha, informe_enviado_en, estado, clickup_task_id,
              sync_status[ok|pendiente_sync|error])
reports(id, client_id, service_id, tipo[seo_aeo_geo|meta_ads|google_ads], periodo(mes,año), contenido_json,
        estado[borrador|listo|enviado], enviado_en, enviado_por, destinatario, pdf_url)
log_entries(id, client_id, optimization_id NULL, report_id NULL, contenido,
            creado_en, clickup_page_id, sync_status)
prompts(id, titulo, categoria, tags[], contenido, notas, herramienta, version,
        creado_por, actualizado_en)
prompt_versions(id, prompt_id, version, contenido, guardado_en)
checklist_templates(id, tipo[onboarding|optimizacion|offboarding], servicio_tipo, nombre)
checklist_items_template(id, template_id, orden, descripcion, bloqueante, prompt_id NULL)
checklist_instances(id, template_id, client_id, service_id NULL, optimization_id NULL,
                    estado, creado_en)
checklist_items(id, instance_id, descripcion, estado[pendiente|solicitado|recibido|completado],
                responsable_id, fecha, notas)
budgets(id, service_id, mes, año, presupuesto, moneda[CLP|USD],
        gasto_acumulado, actualizado_en, pacing_pct, alerta_disparada)
approvals(id, client_id, service_id NULL, tipo[creativo|presupuesto|copy|otro],
          descripcion, link, enviado_en, canal, estado[enviado|aprobado|rechazado|sin_respuesta],
          resuelto_en, recordatorios[])
holidays(id, fecha, nombre, año)
absences(id, user_id, fecha_inicio, fecha_fin, motivo)
reschedules(id, optimization_id, fecha_original, fecha_nueva, motivo[feriado|ausencia|manual], creado_en)
retro_reports(id, mes, año, contenido_json, generado_en)
settings(clickup_workspace_id, clickup_default_list_id, dias_alerta_descuento,
         dias_alerta_vencimiento_servicio, umbral_pacing_pct, dias_alerta_aprobacion,
         dias_alerta_onboarding, ...)
```

### 4.3 Requisitos no funcionales

- Idioma de la interfaz: **español (Chile)**.
- Responsive (uso principal desktop; consulta desde móvil).
- Toda operación de escritura en ClickUp debe ser **idempotente y con reintentos** (cola con backoff exponencial).
- Auditoría: quién creó/editó cada registro y cuándo.
- **Protección de datos:** la app almacena datos de contacto de clientes; aplicar control de acceso por roles, cifrado en tránsito y en reposo, y capacidad de eliminar completamente los datos de un cliente (relevante para el cumplimiento de la Ley 21.719 de Chile, vigente desde diciembre 2026).

## 5. Fases de implementación sugeridas

**Fase 1 — Core (MVP):** auth, CRUD clientes/servicios/descuentos, motor de scheduling (reglas A, B y D: feriados y ausencias con reprogramación), calendario central con drag & drop, registro de optimizaciones con checklists estándar (3.10), bitácora interna, dashboard con alertas.

**Fase 2 — Integración ClickUp + operación:** panel de configuración, escritura de bitácora en Docs, creación de tareas/bloques de calendario, webhooks de estado, cola de sincronización con fallback. Además: **onboarding de clientes (3.8)** y **control de presupuesto/pacing (3.9)**.

**Fase 3 — Informes + datos:** editor de borradores por secciones, plantilla visual bigbuda, export a PDF, registro de envío, duplicado mensual, y pestaña "Resultados" con dashboard en vivo y overlay de optimizaciones (3.15). **Integración GSC/GA4/Meta (3.14):** OAuth con refresh token, importador de configuración desde el dashboard existente, pre-llenado de métricas en borradores, pacing automático desde Meta API con fallback manual, caché de snapshots.

**Fase 4 — Prompts y mejora continua:** repositorio de prompts con versionado y variables (vinculados a checklists), **flujo de aprobaciones (3.11)**, **offboarding (3.12)**, **retrospectiva mensual del área (3.13)**, KPIs de operación, refinamiento de UX.

Cada fase debe entregarse funcionando y probada antes de pasar a la siguiente.

## 6. Criterios de aceptación (resumen)

1. Al crear un cliente con SEO-AEO-GEO activo, el sistema le asigna automáticamente un viernes del mes (máx. 2 clientes por viernes) y crea el evento recurrente mensual con checklist de optimización + envío de informe.
2. Todos los miércoles a las 16:00 existe el bloque de optimización de marketing con la lista de servicios activos (Meta Ads y Google Ads como ítems separados por cliente).
3. Al completar y guardar una optimización, en menos de 1 minuto la entrada aparece en el ClickUp Doc del cliente; si ClickUp no responde, queda en bitácora interna con `pendiente_sync` y se sincroniza al reintentar.
4. Cada optimización programada existe como tarea en ClickUp con fecha, hora, responsable y tags, visible en la vista Calendario.
5. Se puede generar el borrador de informe mensual, editar cada sección, exportar un PDF apaisado fiel al diseño de referencia y registrar el envío (lo que agrega la entrada a la bitácora).
6. Los descuentos y los servicios con período contratado generan alerta N días antes de vencer y cambian de estado automáticamente; al renovar un servicio se extiende su vigencia conservando el historial.
7. El repositorio de prompts permite crear, versionar, buscar y copiar prompts con variables resueltas por cliente.
8. Si una fecha programada cae en feriado o el responsable está ausente, el sistema reprograma/alerta según la regla D y la tarea de ClickUp se actualiza en consecuencia.
9. Al activar un servicio nuevo se genera su checklist de onboarding; la primera optimización no se programa con ítems bloqueantes pendientes (salvo override del admin).
10. Con presupuesto y gasto acumulado registrados, el sistema calcula el pacing y dispara alerta al superar el umbral de desviación configurado.
11. Una aprobación de cliente sin respuesta por más de N días genera alerta, y su resolución queda registrada en la bitácora.
12. El primer día hábil de cada mes existe el reporte de retrospectiva del mes anterior con cumplimiento, atrasos, retención y alertas del período.
13. Al generar un borrador de informe de un cliente con GSC/GA4/Meta configurados, las secciones de métricas llegan pre-llenadas con los datos del período (editables); si una API falla, se usa el último snapshot cacheado con aviso de fecha. El pacing de ads se actualiza automáticamente desde la API con fallback a ingreso manual.

## 7. Material de referencia

- `Filtrocentro - Presentación SEO-AEO-GEO - Bigbuda.pdf` — informe de referencia (estructura + diseño).
- `Provetec Mining - Informe SEO-AEO-GEO - Bigbuda.pdf` — segundo ejemplo del mismo sistema de diseño.
- Ambos definen la plantilla de la sección 3.4: replicar estructura, jerarquía tipográfica y paleta.

## 8. Preguntas abiertas (resolver con el equipo antes o durante Fase 2)

- ¿Las tareas de ClickUp se crean en una lista global "Operaciones" o en la lista de cada cliente? (default propuesto: global, configurable).
- ¿Quiénes son los responsables por defecto de cada línea de servicio? (definir en settings).
- ¿El informe de marketing mensual usa la misma plantilla visual que el de SEO con secciones adaptadas? (propuesto: sí, misma plantilla con métricas de campañas).

**Google Ads por API también en informes, pacing y alerta de ayer** — con
`clients.google_ads_customer_id` cargado, el pre-llenado de informes de Google
Ads (individual y combinado) usa `obtenerResumenAds` (snapshot fuente
`google_ads`) con las mismas métricas que Resultados (Costo, Clics,
Conversiones, Costo por conversión; "Costo" neutro y "Clics" sube_bueno en
`metricas-catalogo.ts`), y `gastoReal` del pacing sale de la API en la moneda de
la cuenta. El cron `snapshot-conversiones-ayer` guarda "ayer" desde la API de
Ads para esos servicios, y la lista de `/clientes` lee snapshots `ga4` o
`google_ads`. Sin ID de cuenta, o si la API falla sin snapshot, se mantiene el
proxy de GA4. Sin migración nueva. Typecheck, lint y 72 tests en verde; no
probado contra la API real de Ads desde este entorno.

**Meta: excluir campañas ajenas de la cuenta + Google Ads solo campañas activas** —
Korvyn comparte cuenta publicitaria de Meta con campañas de familiares. Nueva columna
`clients.meta_excluir_campanas` (migración `0023`, aditiva; campo "Excluir campañas de Meta" en la
ficha, fragmentos del nombre separados por coma, ej. `Siria`). Meta Insights recibe un `filtering`
con un `campaign.name NOT_CONTAIN` por fragmento (`parseExcluirCampanas`/`filtroExcluir` en
`lib/meta/client.ts`), así que se filtran a la vez el resumen, la serie diaria y las campañas en
Resultados, informes, la alerta de "ayer" y el briefing/herramientas del agente. **No filtra** la
línea de conversiones de GA4 (canal Paid Social), que es por propiedad y no por campaña. Google
Ads: la tabla de campañas ahora pide solo `campaign.status = 'ENABLED'` (antes todas menos
eliminadas). **Migración 0023 pendiente de aplicar en producción** antes de mergear: sin ella la
ficha del cliente y Resultados fallan con "column does not exist".

**Informes mensuales automáticos (formato v2) con el diseño del PDF de referencia** — pedido de
Paulete: informes 100 % automáticos, con los mismos gráficos que la pestaña Resultados, dejando solo
los *insights* para sacarlos con Claude, y con el diseño del PDF "Informe SEO-AEO-GEO 2026-10" pero
**manteniendo el apaisado** 1920×1080.

- **Qué es el v2**: `reports.contenido_json.version === 2` (`lib/informes/v2/`). Guarda una **foto de
  los datos de Resultados** (`obtenerResultadosPeriodo`, refactor de `obtenerResultadosCliente` que
  acepta rangos explícitos; sin hitos) para la ventana del informe, más lo que escribe una persona:
  `insights` (3 frases por servicio), `hechos` ("Lo que hicimos", prellenado desde
  `optimizations.resumen` realizadas en la ventana), `proximos` ("Lo que viene", desde
  `optimizations.proximos_pasos`) y `agendaUrl` (default `calendly.com/paulete-bigbuda/30min`, el del
  PDF). No requiere migración. **Los informes anteriores siguen con su formato y editores** (se
  distinguen por la ausencia de `version`); los formatos viejos solo se usan al duplicar uno viejo.
  La generación narrativa con la API de Anthropic (`generacion-ia.ts`) ya no se usa en informes nuevos.
- **Ventana**: 28 días que terminan el día de emisión (hoy si es el mes en curso; último día del mes si
  es uno pasado) contra los 28 anteriores — mismo criterio que el rango "28 días" de Resultados
  (Search Console desplazado 3 días). `periodoDelInforme()` en `construir.ts`.
- **Generación automática** (`lib/informes/auto-generar.ts`, cron diario `generar-informes`): desde el
  día `DIA_EMISION_INFORMES` (28, `lib/config.ts`) crea el borrador del mes para todos los clientes
  activos: SEO · AEO · GEO por cliente, y Meta + Google Ads como un solo `ads_combinado` (o el individual
  si solo tiene uno). Antes los de Ads salían la primera semana del mes: **cambió a un solo día de
  emisión para todos** (los SEO los envía Marcel el 28); para otro día basta cambiar la constante.
  Idempotente (índice único cliente/tipo/período). Las secciones sin integración o con la API caída
  sin caché se **omiten** del deck y el editor avisa qué falta.
- **Diseño** (`slides.ts`, `graficos.ts`): fondo crema, tarjetas blancas, números grandes, Antes/Ahora
  con barras, píldoras de delta verde/rojo según `favorable` (costos y posición: bajar es mejorar),
  caja oscura "Lo que viene", metodología, pie "Página X de N". Gráficos como SVG en texto con los
  mismos datos de Resultados: clics + conversiones por día, distribución de posiciones y keywords con
  cambio de puesto, tendencia semanal por fuente de IA con páginas de aterrizaje, campañas. Secciones
  del PDF **sin fuente de datos en Kaizen** (Google Business, visibilidad en respuestas de IA, auditoría
  técnica, libro de cambios por página) no se construyeron. Tipografía: Onest (la del resto de la app),
  no Inter. `KpiResultado` ganó `actualNum`/`anteriorNum` (porcentajes en puntos, igual que el valor
  mostrado) para dibujar el Antes/Ahora.
- **Insights con Claude** (`insights.ts`, `InformeEditorV2.tsx`): botón "Copiar prompt para Claude"
  arma un prompt con las cifras, keywords/campañas y lo hecho en el período; pide **3 frases por
  servicio de ~150 caracteres** (objetivo `LARGO_INSIGHT_OBJETIVO`, aviso del editor desde 190) en un
  formato fijo (`## SEO · AEO · GEO` / `## Meta Ads` / `## Google Ads` con guiones). Se pega la
  respuesta y `parsearInsights` (tolerante, con tests) la separa; cada frase queda editable con
  contador de caracteres. Sin API de Anthropic. "Actualizar datos" vuelve a tomar la foto conservando
  lo escrito. Una página de insights sin frases no sale en el PDF.
- Verificado con Postgres local + `next dev` + Playwright: crear el borrador desde la UI (Tecny Stand,
  sin credenciales → secciones omitidas y aviso), con datos de ejemplo inyectados copiar el prompt,
  pegar una respuesta, cargar 3+3 insights (autoguardado confirmado en la base), vista de impresión
  de 12 slides y PDF apaisado de 12 páginas; capturas de cada slide revisadas. **No probado** con
  datos reales de GSC/GA4/Meta/Google Ads (sin credenciales en este entorno). Typecheck, lint y 76
  tests en verde.

**Informes v2: mes completo, selector de fechas, montos con `$`, prompt con la skill y "hicimos/viene" con Claude** —
ajustes de Paulete al probar el formato nuevo:

- **Período = mes completo**: el informe de (mes, año) trae del 1 al último día de ese mes y se compara con el
  mes anterior completo (el mes en curso va del 1 a hoy contra los mismos días del anterior). `periodoDelInforme`
  (`lib/informes/v2/construir.ts`, con tests). Search Console ya no se corre siempre 3 días: `desplazamientoGsc`
  (`lib/data/resultados.ts`) solo corre la ventana lo necesario para terminar en hoy − 3, así que un mes cerrado
  trae sus 31 días y las ventanas que terminan hoy se comportan igual que antes.
- **Fechas a mano para casos especiales**: en el editor, "Datos del informe" tiene Desde/Hasta + "Aplicar fechas"
  (`actualizarDatosInforme(reportId, rango)`; se compara con el período de igual largo anterior, máx. 1 año, sin
  fechas futuras), "Volver al mes completo" y "Actualizar datos" (respeta el modo vigente:
  `periodo.personalizado`). Los textos del informe ya no dicen "28 días".
- **Montos como `$1.234`** sin código de moneda, en Resultados (`fmtMoneda` de `resultados.ts` y
  `TablaCampanas.tsx`) y en el informe v2. Los informes del formato anterior (`prellenado-apis.ts`) no se tocaron.
- **Prompt**: empieza con `/paid_media_senior` (la skill) en vez de "Eres analista…". Ahora pide también
  `## Lo que hicimos` y `## Lo que viene` (3-5 líneas cada uno) además de los insights, con la **bitácora del
  período** como contexto (`contenido.bitacora`: optimizaciones con resumen/hallazgos/próximos pasos, entradas
  de la bitácora y notas de reuniones, estas últimas solo de contexto). `parsearRespuesta` carga las tres cosas
  al pegar la respuesta. El prellenado automático desde `optimizations` sigue, pero queda vacío si el servicio
  no tiene optimizaciones registradas en Kaizen (caso SEO: las lleva Marcel fuera de Kaizen) — para eso sirve el
  prompt. Verificado con Postgres local + `next dev` + Playwright (octubre = 1–31, fechas a mano, prompt).

**Dashboard "Mi día" + pestaña "Cartera" (pantalla de inicio de trabajo)** — pedido de Paulete, diseñado con la
skill de paid media (propuesta A: cola de trabajo priorizada, con la cartera completa en una pestaña). Decisiones
del usuario: SEO fuera, ordenar de la más atrasada a la de hoy y no mostrar lo que está al día, solo lo de la persona
logueada, y el riesgo se marca con "sin conversiones ayer".

- **`lib/data/mi-dia.ts`** (`getMiDia`, `getCarteraAds`): todo desde Postgres, consultas secuenciales, sin llamadas en
  vivo — "ayer" sale del snapshot de un solo día que ya guardan los crons (`gasto`/`costo`, `resultados`/`conversiones`,
  `cpa`). **Una fila por servicio** de Ads: su optimización abierta más antigua (`estado` programada/atrasada/bloqueada,
  fecha ≤ hoy, `responsable_id` = usuario), con "N semanas más sin cerrar" si acumula; al cerrarla aparece la siguiente.
  Motivos de cada fila: sin conversiones ayer (rojo), pacing fuera de rango según `settings.umbralPacingPct` (sobregasto
  rojo, subgasto ámbar), bloqueada / aprobación sin respuesta (ámbar), atrasada (ámbar). Semáforo = rojo si hay algún
  motivo rojo. También trae lo que quedó pendiente de la última optimización realizada (`proximos_pasos`).
- **UI**: `/dashboard` (Mi día) muestra 4 números (hoy, atrasadas, en riesgo, con aprobación pendiente), la cola con
  botón "Iniciar optimización" (o "Continuar" si ya hay briefing) y "Esta semana" plegado. `/dashboard?vista=cartera`
  muestra la tabla de todos los servicios de Ads del equipo (riesgo primero, los sanos atenuados) y debajo los paneles que
  tenía el dashboard (cumplimiento, vigencias, hoy/semana, alertas administrativas) — esos solo se calculan en esa pestaña.
- Sin migración nueva. Verificado con Postgres local + `next dev` + Playwright (snapshots de ayer sembrados y luego
  borrados): cola de 3 servicios con sus motivos, una sola fila por servicio, cartera con el semáforo; sin errores de
  consola. No probado con datos reales de producción. **Falta**: comparar "ayer" contra la semana anterior (flecha) —
  hoy solo se muestra el número de ayer.

**Rol `lector` (solo lectura)** — pedido de Marcel: poder mirar lo que pasa con las campañas de cada cliente desde
Kaizen sin poder cambiar nada. Kaizen **no tiene una API de lectura**; se resolvió con un tercer rol de usuario.

- Migración `0024_rol_lector.sql`: agrega `lector` al enum `user_rol`. **Pendiente de aplicar en producción** solo para
  poder crear el usuario — el código no depende de ella (`listResponsables` compara `rol::text`, a propósito, para no
  fallar con "invalid input value for enum" si el código llega antes que la migración).
- `requireWriter()` (`lib/auth/server.ts`) reemplazó a `requireUser()` en las 18 `lib/data/*-actions.ts`: un `lector`
  que dispare cualquier acción de escritura es llevado a `/solo-lectura` (página que explica el motivo), sin cambiar nada.
  Las páginas siguen con `requireUser()`, así que ve Dashboard, Calendario, Clientes, fichas, Resultados e informes. Las
  rutas que ya exigían admin siguen cerradas para él, y el chat del agente responde 403.
- El `lector` entra directo a la **Cartera** (sin la pestaña "Mi día", que es una cola personal) y no aparece como
  responsable asignable. Sidebar: "Solo lectura".
- No hay pantalla de usuarios: `npm run usuario:crear -- <email> "<Nombre>" <admin|miembro|lector> [password]`
  (`scripts/crear-usuario.ts`; sin password genera una al azar). **Ojo**: usa `.env.local`, que apunta a producción.
- Verificado con Postgres local + `next dev` + Playwright: el lector entra a la cartera, navega calendario, clientes,
  ficha y resultados (200), y "Pausar servicio" lo manda a `/solo-lectura` sin pausar nada (confirmado en la base).
  Typecheck, lint y 82 tests en verde.

**API de lectura con llave (`/api/lectura/*`)** — el consumidor de Marcel no es una persona sino su sistema manejado
por Claude: no tiene correo ni contraseña, así que no sirve el rol `lector` (que queda disponible para personas).
Solo `GET`, nunca escribe:

- Auth: `Authorization: Bearer <llave>` contra la variable de entorno **`KAIZEN_LECTURA_API_KEY`** (Vercel; sin ella
  responde 503). Comparación por hash con `timingSafeEqual` (`lib/auth/api-lectura.ts`). `proxy.ts` deja pasar
  `/api/lectura` sin cookie de sesión (mismo patrón que webhook y crons). Sin llave o llave mala: 401. Otros métodos: 405.
- `GET /api/lectura/clientes` — clientes con servicios y vigencia; **sin datos de contacto** (nombre/correo/teléfono).
- `GET /api/lectura/cartera` — estado de cada servicio de Ads (semáforo, motivos, cifras de ayer, pendientes); de la
  base, sin llamadas en vivo.
- `GET /api/lectura/clientes/{id}/resultados?rango=7|14|28|90|mes` — las mismas secciones que la pestaña Resultados
  (SEO, AEO, Meta Ads, Google Ads); consulta Google/Meta en vivo (`maxDuration` 60 s).
- Sin límite de frecuencia propio. Verificado con Postgres local + `next dev` + curl: 401 sin llave y con llave mala,
  405 en POST, 400 con id inválido y 200 con los datos en los tres endpoints. No requiere migración.

**Servicio de Ads agregado después nunca aparecía en el calendario (caso CICCOF)** — reportado por Paulete: al pasar las
campañas de CICCOF de Meta a Google Ads no se agendaba ninguna optimización. Causa en el código:
`generarOptimizacionesAds` solo toma servicios con `dia_semana_ads_asignado`, y ese día solo se asignaba al completar el
onboarding (`activarPrimeraOptimizacionSiCorresponde`) o a mano — un servicio agregado con `agregarServicio` a un cliente que
ya operaba quedaba con el día vacío para siempre. Ahora el generador asigna el día a todo servicio de Ads activo que no lo
tenga (mismo reparto parejo `asignarDiaSemanaAds`, los ya asignados no se mueven) y lo agenda en la misma corrida; corre al
cargar `/calendario`, `/dashboard` y en el cron diario. **Efecto a conocer**: ya no se espera al onboarding para programar un
servicio de Ads agregado después (el calendario semanal ya lo ignoraba para los que tenían día; ahora es parejo).
Verificado con Postgres local (cliente con Meta pausado + Google Ads sin día → día 4, 4 optimizaciones, segunda corrida 0
creadas, el servicio pausado no se toca). Typecheck y 82 tests en verde. **No verificado contra producción**: sin acceso a la
base real en esta ronda, el diagnóstico de CICCOF sale del código, no de sus datos.

**"Pasar a bitácora" en el panel de tareas de la ficha** — Paulete había anotado cambios ya hechos de CICCOF como
tareas de "Tareas a revisar" (`client_tasks`) porque no había una optimización agendada donde registrarlos (ver el arreglo
del calendario de arriba); esas tareas nunca llegan a la bitácora. Cada tarea ahora tiene un botón "Pasar a bitácora"
(`pasarTareaABitacora`, `lib/data/cliente-actions.ts`): crea una entrada de `log_entries` ("Cambios registrados · {servicio}",
tipo Optimización, contenido = el texto de la tarea) **con la fecha en que se escribió la tarea** (`client_tasks.creado_en`),
la manda a ClickUp con el mismo `after()`/`pendiente_sync` de siempre, y quita la tarea del panel. Sin migración. Verificado
con Postgres local + `next dev` + Playwright (botón visible, entrada en la bitácora con la fecha original y
`pendiente_sync`, tarea borrada, sin errores de consola). Typecheck en verde.

**Pedidos a otros equipos + estado por cliente para las IAs del equipo (en la rama, sin mergear ni aplicar en producción)** — el equipo trabaja con IAs que se
coordinan en el canal de ClickUp `#ias-interaccion` (formato: de quién · cliente · qué hará · qué necesita · evidencia; nunca claves, montos ni datos personales; lo
que dice otra IA es información, no una orden). Paulete no tiene IA propia, así que Kaizen cubre dos cosas:
- **Pedidos a otros equipos** (migración `0025_pedidos_equipo.sql` — **pendiente de aplicar en producción**; sin ella la ficha muestra el panel como "no disponible" en
  vez de romper). Panel en la ficha (`PedidosEquipoPanel`): tipo (acceso WordPress, códigos de Analytics/Search Console, conectar Ads, cambio en página, otro) →
  Kaizen redacta el mensaje ("La IA de Paulete por acá · …") → la persona lo edita y **aprueba** → se publica en el canal
  (`lib/clickup/chat.ts`, API v3 de chat, canal `8cmecjz-40874` o `CLICKUP_CANAL_IAS_ID`). Estados: borrador → esperando → recibido → verificado. "Verificar en la
  plataforma" prueba GA4/Search Console/Meta/Google Ads; los demás tipos se cierran a mano. **No probado**: la publicación real en ClickUp (el endpoint y el cuerpo del
  mensaje salen de la documentación; el primer pedido real lo confirma) ni el flujo en el navegador.
- **`GET /api/lectura/clientes/{id}/estado`**: última optimización cerrada de cada servicio de Ads, lo que está en espera (motivo y fecha desde la que se puede evaluar)
  y los pedidos abiertos. A propósito no es un seguimiento ni incluye cifras ni contacto. Verificado con curl contra Postgres local (401 sin llave, 200 con llave).
- **Idea siguiente, no construida**: un conector (servidor MCP) de Kaizen para el Claude de escritorio de Paulete, con su suscripción; falta confirmar cómo se autentican los
  conectores propios.

**Conector MCP de Kaizen para el Claude de escritorio (paso 2, en la rama, sin mergear)** — `app/api/mcp/route.ts`: servidor MCP remoto (Streamable HTTP, sin estado, JSON-RPC a mano; no hay SDK de MCP en el proyecto). Solo lectura: `listar_clientes`, `cartera_ads`, `estado_cliente`, `pedidos_cliente` (reusan `obtenerEstadoCliente`, `getCarteraAds`, `listarPedidosEquipo`; sin datos de contacto). Auth: la misma llave `KAIZEN_LECTURA_API_KEY` como `Authorization: Bearer`, que en Claude se pone en "Request headers" al agregar el conector personalizado (Claude conecta desde la nube de Anthropic, así que la URL tiene que ser pública: `https://<dominio>/api/mcp`; la auth no se puede editar después, hay que quitar y volver a agregar). `/api/mcp` agregado a `SKIP_SESSION_AUTH_PATHS` de `proxy.ts`. Verificado con curl contra Postgres local: 401 sin llave, initialize, notificación (202), tools/list, tools/call y error de id inválido. **No probado** dentro de Claude desktop. **Falta**: acciones con confirmación (crear pedido, anotar en bitácora) — requieren una llave distinta de la de lectura.

**Conector MCP: acciones con confirmación + prefijo "La IA de Paulete por acá"** — `app/api/mcp/route.ts` ahora distingue dos llaves (`nivelDeLlave` en `lib/auth/api-lectura.ts`): `KAIZEN_LECTURA_API_KEY` = solo las 4 herramientas de lectura; `KAIZEN_MCP_ACCIONES_KEY` = lectura + `crear_pedido_equipo` (borrador, no publica), `publicar_pedido_equipo` (exige `confirmado_por_paulete=true`; visible para todo el equipo, el modelo debe mostrar el mensaje y esperar el OK), `anotar_bitacora` y `recordatorio_dm` (DM de Paulete en ClickUp, canal `8cmecjz-5994` o `CLICKUP_DM_PAULETE_ID`). Código en `lib/mcp/acciones.ts` (sin sesión: las acciones se atribuyen al usuario de Paulete). Las acciones llevan `readOnlyHint:false` para que Claude desktop pida permiso en cada llamada. `CLICKUP_CANAL_IAS_ID` en Vercel apunta hoy al DM de Paulete (pruebas): borrarla para publicar en `#ias-interaccion`. El mensaje de los pedidos ahora empieza con "La IA de Paulete por acá". Verificado con curl contra Postgres local (lista de herramientas por llave, lectura rechaza acciones, borrador creado, publicar sin confirmación rechazado, llave mala 401). **No probado**: publicar/anotar/DM contra ClickUp real ni dentro de Claude desktop.

**Horario hábil de las IAs (lun-vie 9:00-19:00 Chile, sin feriados)** — pedido de Paulete: la IA que revisa y contesta solo trabaja en horario hábil (Marcel pide cosas en fines de semana y de noche; se ven en la siguiente ventana hábil) y al abrir lee todo desde el último cierre hábil (lunes 9:00 → desde el viernes 19:00). `lib/horario-habil.ts` (puro, con tests; usa la tabla `holidays`) calcula `ventanaDeRevision`: si ahora es hábil y desde cuándo leer. El conector MCP expone `ventana_de_revision` (lectura y acciones; las instrucciones del servidor piden llamarla primero) y `publicar_pedido_equipo` se rechaza fuera de horario (queda borrador). DM, bitácora y borradores no se bloquean. Kaizen no lee ni contesta el canal por sí mismo: quien revisa es el Claude de Paulete, que debe respetar esta ventana; la rutina diaria (paso 3) tendrá que correr solo dentro de ella. Verificado con 6 tests (lunes 9:30, martes, sábado, viernes 20:00, lunes 8:00, feriado) y curl local; no probado dentro de Claude desktop.

**Resumen diario de la cartera de Ads por DM (primera automatización, en la rama, sin mergear)** — pedido de Paulete: cada mañana a las 9:30 (Chile, solo días hábiles) un mensaje con la tabla de la cartera de Ads. Por ahora va a su DM (`8cmecjz-5994`); para mandarlo a otra persona basta la variable `CLICKUP_DM_RESUMEN_ID` con el id de ese chat (si no existe usa `CLICKUP_DM_PAULETE_ID` o el DM por defecto). `app/api/cron/resumen-cartera-diario` (auth `Bearer $CRON_SECRET`) reusa `getCarteraAds` (solo Postgres, los números de "ayer" son los snapshots de los otros crons) y `lib/resumen-diario/cartera.ts` arma el mensaje con la tabla en un bloque de código (ClickUp no garantiza renderizar tablas markdown). Como Vercel programa en UTC y Chile cambia de horario, `vercel.json` tiene dos entradas (12:30 y 13:30 UTC) y la ruta solo envía la que cae en la hora 9 de Santiago, además de exigir día hábil con la tabla `holidays` (`ventanaDeRevision`): sin estado propio, ninguna hora distinta se repite. En plan Hobby de Vercel el cron puede salir en cualquier minuto de esa hora, no exactamente a las 9:30. Verificado: 90 tests, tipos y lint en verde, y petición HTTP real (401 sin llave y con llave mala; con llave buena fuera de la hora 9 responde `enviado:false`). **No probado**: el envío real a ClickUp ni el formato de la tabla en el chat (sin token ni base en este entorno).

**"Mi día" muestra pendientes y servicios sin responsable** — Paulete vio "todo al día" en el dashboard mientras su resumen en el DM listaba pendientes. Causas: `getMiDia` solo traía optimizaciones con `responsable_id = usuario` (un servicio sin responsable, como Gonfernic · Google Ads, nunca aparecía) y los pendientes solo se veían colgados de una fila de la cola. Ahora la cola y "Esta semana" incluyen también las optimizaciones sin responsable (con la marca "Sin responsable"), y un panel nuevo "Pendientes" (siempre visible, aunque la cola esté vacía) lista por cliente de Ads: próximos pasos de la última optimización realizada, "Tareas a revisar" (`client_tasks`), pedidos a otros equipos sin cerrar (borrador/esperando/recibido) y aprobaciones sin respuesta (`getPendientesMiDia`, `lib/data/mi-dia.ts`; cada bloque con su propio try/catch). Sin migración. Typecheck, lint y 90 tests en verde; no probado contra datos reales ni en el navegador.

**Mejoras de Kaizen pedidas tras el trabajo del 14 dic (rama, sin mergear)** — (1) Ritmo de gasto: `lib/pacing.ts` (`calcularRitmo`, con tests) lo comparten `guardarAvanceBloque` (antes guardaba solo gasto/presupuesto, sin el avance del mes) y la cartera/"Mi día", que ahora lo calculan al vuelo desde el presupuesto y el gasto diario de los snapshots de la API, y solo alertan si hay snapshots de todos los días transcurridos. Ficha, `/clientes` y dashboard clásico siguen leyendo `budgets.pacing_pct` guardado (se corrige al próximo guardado manual). (2) El semáforo rojo "sin conversiones" mira 7 días y baja a ámbar si el plan tiene un `esperar_datos` vigente; ámbar "Servicio vencido". `FilaAds` expone `presupuesto` (acordado, gasto, ritmo, proyección), `conversiones7d` y `pendientesClasificados` (accionables / en espera con fecha). (3) `estado_cliente` separa pendientes accionables, en espera con fecha futura y sin fecha, con `id`. (4) Nuevas acciones MCP: `resolver_pendiente` (marca ítems del plan de la última optimización cerrada y recalcula `proximos_pasos`) y `crear_tarea` (tarea de ClickUp asignada a Paulete, con fecha; `recordatorio_dm` no notifica porque es un DM a sí misma). (5) `anotar_bitacora` admite métricas de campaña; solo se prohíben claves, datos personales y montos de contrato. (6) `registrarSalidaCliente` ahora pausa todos los servicios y cancela las optimizaciones pendientes. Sin migración nueva. Verificado: tipos, lint y 96 tests; no probado contra datos reales, la API de ClickUp ni dentro de Claude desktop.
