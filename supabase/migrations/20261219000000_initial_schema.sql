-- =============================================================================
-- RSVP — Esquema de base de datos (Supabase / PostgreSQL)
-- MVP: invitación web por evento con confirmación (RSVP) por link único.
-- Stack: Next.js + Supabase + Vercel. Envío manual por wa.me.
--
-- Qué incluye este archivo:
--   1. Tipos (enums) y extensiones
--   2. Tabla eventos (con configuración de fechas editable por evento)
--   3. Tabla invitaciones (mapea 1:1 con la plantilla de Excel del cliente)
--   4. Tabla asistentes (nombres opcionales de quienes asisten)
--   5. Tabla historial_cambios (bitácora de cada cambio de una invitación)
--   6. Tabla notificaciones (avisos al dashboard: cancelaciones tardías, etc.)
--   7. Reglas en la BD: tope de lugares + protección de concurrencia
--   8. Funciones RPC para el invitado (ver, confirmar, declinar, cancelar)
--   9. Cierre automático diario con pg_cron (23:59 hora centro de México)
--  10. Row Level Security (RLS): Luis opera; el invitado entra solo por RPC
--
-- Orden de ejecución: este archivo se corre completo, de arriba a abajo, en el
-- SQL Editor de Supabase. Es idempotente en lo razonable (usa IF NOT EXISTS y
-- CREATE OR REPLACE donde aplica).
--
-- Zona horaria: todas las fechas con hora se guardan como timestamptz (UTC por
-- dentro). Las fechas límite se fijan a las 23:59:59 hora de América/Ciudad de
-- México. Ciudad de México ya no usa horario de verano (desde 2022, UTC-6 fijo).
-- =============================================================================


-- =============================================================================
-- 1. EXTENSIONES Y TIPOS
-- =============================================================================

-- pgcrypto: gen_random_uuid() y gen_random_bytes() para los códigos de link.
create extension if not exists pgcrypto;

-- pg_cron: tarea programada de cierre diario (disponible en Supabase).
create extension if not exists pg_cron;

-- Estado de un evento dentro del dashboard de Luis.
do $$ begin
  create type public.estado_evento as enum (
    'borrador',   -- en preparación, aún no se envía
    'activo',     -- invitaciones en circulación / periodo de confirmación
    'cerrado',    -- pasó la fecha límite; ya se ejecutó el cierre automático
    'archivado'   -- evento terminado; datos por depurar
  );
exception when duplicate_object then null; end $$;

-- Tipo de invitación: decide cómo se muestra el nombre y el trato (tú/ustedes).
do $$ begin
  create type public.tipo_invitacion as enum ('familia', 'individual');
exception when duplicate_object then null; end $$;

-- Estado de una invitación (ciclo de vida del RSVP).
do $$ begin
  create type public.estado_invitacion as enum (
    'pendiente',     -- creada, aún no se envía por WhatsApp
    'enviada',       -- link entregado, sin respuesta todavía
    'confirmada',    -- el invitado confirmó 1+ lugares
    'declinada',     -- el invitado marcó "No podremos asistir"
    'sin_respuesta', -- el plazo cerró sin respuesta (cierre automático)
    'cancelada'      -- canceló su asistencia (incluye cancelación tardía)
  );
exception when duplicate_object then null; end $$;

-- Quién originó un cambio registrado en el historial.
do $$ begin
  create type public.origen_cambio as enum (
    'invitado',   -- desde el link único (página pública)
    'dashboard',  -- acción manual de Luis
    'sistema'     -- tarea automática (cierre de plazo)
  );
exception when duplicate_object then null; end $$;

-- Tipo de evento registrado en el historial de una invitación.
do $$ begin
  create type public.tipo_cambio as enum (
    'creacion',
    'envio',
    'confirmacion',
    'cambio_lugares',
    'declinacion',
    'cancelacion',
    'reactivacion',
    'cierre_automatico'
  );
exception when duplicate_object then null; end $$;

-- Tipo de notificación mostrada en el dashboard.
do $$ begin
  create type public.tipo_notificacion as enum (
    'cancelacion_tardia',  -- canceló después de la fecha límite
    'cierre_ejecutado'     -- resumen tras cerrar el plazo de un evento
  );
exception when duplicate_object then null; end $$;


-- Utilidad: trigger genérico para mantener updated_at al día.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;


-- Genera un código único corto para el link de la invitación
-- (p. ej. boda-ana-diego.com/i/k7Qp2xZ9). Base62, imposible de adivinar.
create or replace function public.rsvp_generar_codigo(p_longitud int default 10)
returns text
language plpgsql
volatile
as $$
declare
  v_alfabeto constant text := 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  v_resultado text := '';
  v_idx int;
  i int;
begin
  for i in 1..p_longitud loop
    v_idx := 1 + (get_byte(gen_random_bytes(1), 0) % 62);
    v_resultado := v_resultado || substr(v_alfabeto, v_idx, 1);
  end loop;
  return v_resultado;
end;
$$;


-- =============================================================================
-- 2. EVENTOS  (un renglón por boda / XV / fiesta)
--    Incluye la configuración de fechas editable por evento.
-- =============================================================================

create table if not exists public.eventos (
  id                uuid primary key default gen_random_uuid(),

  -- Dueño/operador del evento (Luis). Se usa en todas las políticas RLS.
  owner_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,

  -- Datos del evento
  nombre            text not null,                 -- "Boda Ana & Diego"
  nombres_anfitriones text not null,               -- "Ana y Diego" (para los mensajes)
  fecha_evento      timestamptz not null,          -- fecha y hora del evento
  lugar             text,                          -- nombre del venue
  direccion         text,
  maps_url          text,

  -- Publicación / link del invitado
  slug              text unique,                   -- subdominio o ruta: "boda-ana-diego"

  -- --- Configuración de fechas (panel "Fechas del evento" en el dashboard) ---
  -- Cada fecha es LIBRE: en el dashboard es un selector de calendario que Luis
  -- fija a la medida (puede ser 1 día antes, 1 año antes, lo que necesite). NO
  -- hay distancias mínimas ni máximas impuestas entre fechas. El sistema solo
  -- PRELLENA sugerencias al crear el evento (ver trigger rsvp_sugerir_fechas),
  -- calculadas desde fecha_evento, y Luis sobreescribe cualquiera cuando quiera.
  -- La única regla es de orden lógico: el cierre no puede ser posterior al evento.
  dias_gracia             int,                      -- opcional: solo alimenta la sugerencia del cierre; el valor que manda es cierre_confirmaciones
  fecha_envio             date,                     -- cuándo se empiezan a mandar invitaciones
  inicio_confirmaciones   timestamptz,              -- desde cuándo se aceptan confirmaciones
  cierre_confirmaciones   timestamptz,              -- FECHA LÍMITE (23:59 hora centro). Rige el cierre automático.
  entrega_lista_festejados date,                    -- cuándo se entrega la lista final a los festejados

  -- Marca de que el cierre automático ya se ejecutó para este evento
  -- (idempotencia de la tarea diaria).
  cierre_procesado  boolean not null default false,

  -- Personalización de mensajes (texto base con huecos {lugares}, {familia},
  -- {anfitriones}, {fecha_limite}). jsonb por flexibilidad.
  textos_mensajes   jsonb not null default '{}'::jsonb,

  -- Diseño de la plantilla: colores, fotos, imagen OG de vista previa.
  diseno            jsonb not null default '{}'::jsonb,
  og_image_url      text,

  -- Aviso de privacidad (LFPDPPP). Responsable de datos = Luis (operador).
  aviso_privacidad  text,

  estado            public.estado_evento not null default 'borrador',

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint eventos_dias_gracia_valido
    check (dias_gracia is null or dias_gracia between 0 and 3650),
  -- Única regla de orden lógico entre fechas: el cierre no puede ser posterior
  -- al evento (no se puede confirmar asistencia después de la fiesta). No se
  -- impone ninguna otra distancia mínima o máxima; las demás fechas son libres.
  constraint eventos_cierre_antes_del_evento
    check (cierre_confirmaciones is null or cierre_confirmaciones <= fecha_evento)
);

comment on table public.eventos is 'Un evento (boda/XV/fiesta) operado por Luis. Incluye configuración de fechas editable.';
comment on column public.eventos.cierre_confirmaciones is 'Fecha límite a las 23:59 hora centro de México. La tarea diaria cierra los plazos vencidos.';
comment on column public.eventos.cierre_procesado is 'true cuando el cierre automático ya marcó "sin_respuesta" las invitaciones de este evento.';

create index if not exists idx_eventos_owner  on public.eventos (owner_id);
create index if not exists idx_eventos_estado on public.eventos (estado);
-- Soporta la consulta de la tarea diaria: eventos vencidos sin procesar.
create index if not exists idx_eventos_cierre_pendiente
  on public.eventos (cierre_confirmaciones)
  where cierre_procesado = false;

create trigger trg_eventos_updated_at
  before update on public.eventos
  for each row execute function public.set_updated_at();


-- --- Sugerencia automática de fechas al crear el evento --------------------
-- Rellena SOLO los campos de fecha que vengan nulos, calculándolos desde
-- fecha_evento. Si Luis ya capturó una fecha, se respeta. En UPDATE no toca
-- nada: Luis edita libremente desde el panel.
create or replace function public.rsvp_sugerir_fechas()
returns trigger
language plpgsql
as $$
declare
  v_fecha_local date := (new.fecha_evento at time zone 'America/Mexico_City')::date;
begin
  -- Regla de sugerencia (basada en la experiencia de Luis, también mostrada
  -- como toast en el dashboard): cerrar 3 meses antes del evento y abrir una
  -- ventana de 2 meses para confirmar antes de ese cierre.
  if new.dias_gracia is null then
    new.dias_gracia := 90;  -- ~3 meses
  end if;

  if new.cierre_confirmaciones is null then
    -- Cierre = fecha del evento menos los días de gracia, a las 23:59:59 hora centro.
    -- (date - int = date, así el texto no arrastra una hora previa.)
    new.cierre_confirmaciones :=
      ((v_fecha_local - new.dias_gracia)::text || ' 23:59:59')
      ::timestamp at time zone 'America/Mexico_City';
  end if;

  if new.inicio_confirmaciones is null then
    -- Ventana de 2 meses antes del cierre.
    new.inicio_confirmaciones := new.cierre_confirmaciones - interval '2 months';
  end if;

  if new.fecha_envio is null then
    -- El envío arranca al abrir la ventana (~5 meses antes del evento).
    new.fecha_envio := (new.inicio_confirmaciones at time zone 'America/Mexico_City')::date;
  end if;

  if new.entrega_lista_festejados is null then
    new.entrega_lista_festejados := v_fecha_local - interval '1 week';  -- lista completa 1 semana antes
  end if;

  return new;
end;
$$;

create trigger trg_eventos_sugerir_fechas
  before insert on public.eventos
  for each row execute function public.rsvp_sugerir_fechas();


-- Recalcula las fechas sugeridas a partir de fecha_evento y dias_gracia.
-- Útil si Luis quiere "volver a los valores sugeridos" desde el dashboard.
create or replace function public.rsvp_recalcular_fechas(p_evento_id uuid)
returns public.eventos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_evento public.eventos;
  v_fecha_local date;
begin
  select * into v_evento from public.eventos where id = p_evento_id for update;
  if not found then
    raise exception 'evento_no_encontrado';
  end if;
  if v_evento.owner_id <> auth.uid() then
    raise exception 'no_autorizado';
  end if;

  v_fecha_local := (v_evento.fecha_evento at time zone 'America/Mexico_City')::date;

  -- Misma regla que el trigger: cierre 3 meses antes (días de gracia), ventana
  -- de 2 meses para confirmar, envío al abrir la ventana, lista 1 semana antes.
  update public.eventos set
    cierre_confirmaciones = ((v_fecha_local - coalesce(v_evento.dias_gracia,90))::text || ' 23:59:59')::timestamp at time zone 'America/Mexico_City',
    inicio_confirmaciones = ((v_fecha_local - coalesce(v_evento.dias_gracia,90))::text || ' 23:59:59')::timestamp at time zone 'America/Mexico_City' - interval '2 months',
    fecha_envio = ((((v_fecha_local - coalesce(v_evento.dias_gracia,90))::text || ' 23:59:59')::timestamp at time zone 'America/Mexico_City' - interval '2 months') at time zone 'America/Mexico_City')::date,
    entrega_lista_festejados = v_fecha_local - interval '1 week'
  where id = p_evento_id
  returning * into v_evento;

  return v_evento;
end;
$$;


-- =============================================================================
-- 3. INVITACIONES  (un renglón por familia o persona; mapea con el Excel)
--
--  Mapeo con la plantilla de Excel del cliente:
--    Nombre a mostrar*      -> nombre_mostrar
--    Tipo* (Familia/Indiv.) -> tipo
--    Lugares máximos* (1-20)-> lugares_maximos
--    Teléfono (10 dígitos)* -> telefono
--    Código de país (opc.)  -> codigo_pais   (vacío = 52)
--    ¿Tiene WhatsApp? (opc.)-> tiene_whatsapp (No => envio_manual = true)
--    Notas (opcional)       -> notas
-- =============================================================================

create table if not exists public.invitaciones (
  id                uuid primary key default gen_random_uuid(),
  evento_id         uuid not null references public.eventos(id) on delete cascade,

  -- Código del link único. Reemplaza usuario/contraseña: quien lo tiene, confirma.
  codigo_unico      text not null unique default public.rsvp_generar_codigo(),

  -- Datos de la plantilla de Excel
  nombre_mostrar    text not null,                      -- "Familia Pérez" / "Laura Gómez"
  tipo              public.tipo_invitacion not null,
  lugares_maximos   int not null,
  telefono          text,                               -- 10 dígitos (sin lada)
  codigo_pais       text not null default '52',         -- vacío en Excel => 52
  tiene_whatsapp    boolean not null default true,
  envio_manual      boolean not null default false,     -- true cuando no tiene WhatsApp / extranjero
  notas             text,

  -- Estado del RSVP
  lugares_confirmados int not null default 0,
  estado            public.estado_invitacion not null default 'pendiente',

  enviada_at        timestamptz,                        -- cuándo se envió el link
  respondida_at     timestamptz,                        -- última vez que el invitado respondió

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  -- --- REGLA 1: el tope de lugares vive en la base de datos ---------------
  -- Nunca se puede confirmar más del máximo, ni un número negativo.
  constraint inv_lugares_maximos_rango
    check (lugares_maximos between 1 and 20),
  constraint inv_lugares_confirmados_rango
    check (lugares_confirmados >= 0 and lugares_confirmados <= lugares_maximos),
  -- Una invitación individual tiene exactamente 1 lugar máximo.
  constraint inv_individual_un_lugar
    check (tipo <> 'individual' or lugares_maximos = 1),
  constraint inv_telefono_10_digitos
    check (telefono is null or telefono ~ '^[0-9]{10}$')
);

comment on table public.invitaciones is 'Una invitación por familia/persona. Mapea 1:1 con la plantilla de Excel del cliente.';
comment on constraint inv_lugares_confirmados_rango on public.invitaciones is
  'REGLA 1 del MVP: los lugares confirmados nunca superan el máximo. Se valida de forma atómica.';

create index if not exists idx_inv_evento        on public.invitaciones (evento_id);
create index if not exists idx_inv_evento_estado on public.invitaciones (evento_id, estado);
-- codigo_unico ya tiene índice único por la restricción UNIQUE.

create trigger trg_inv_updated_at
  before update on public.invitaciones
  for each row execute function public.set_updated_at();


-- =============================================================================
-- 4. ASISTENTES  (nombres opcionales de quienes asisten dentro de una invitación)
--    Al banquete le importa el desglose adulto/niño y restricción alimentaria.
-- =============================================================================

create table if not exists public.asistentes (
  id               uuid primary key default gen_random_uuid(),
  invitacion_id    uuid not null references public.invitaciones(id) on delete cascade,
  nombre           text,
  tipo_persona     text check (tipo_persona in ('adulto','nino')),
  restriccion_alimentaria text,
  created_at       timestamptz not null default now()
);

create index if not exists idx_asistentes_invitacion on public.asistentes (invitacion_id);


-- =============================================================================
-- 5. HISTORIAL DE CAMBIOS  (bitácora por invitación: qué cambió y cuándo)
-- =============================================================================

create table if not exists public.historial_cambios (
  id               uuid primary key default gen_random_uuid(),
  invitacion_id    uuid not null references public.invitaciones(id) on delete cascade,
  tipo             public.tipo_cambio not null,
  origen           public.origen_cambio not null,
  estado_antes     public.estado_invitacion,
  estado_despues   public.estado_invitacion,
  lugares_antes    int,
  lugares_despues  int,
  detalle          jsonb,
  created_at       timestamptz not null default now()
);

create index if not exists idx_hist_invitacion on public.historial_cambios (invitacion_id, created_at);


-- =============================================================================
-- 6. NOTIFICACIONES  (avisos al dashboard de Luis)
--    MVP: cancelaciones tardías y resumen de cierre. Las notificaciones viven
--    en el dashboard (no se mandan por fuera).
-- =============================================================================

create table if not exists public.notificaciones (
  id               uuid primary key default gen_random_uuid(),
  evento_id        uuid not null references public.eventos(id) on delete cascade,
  invitacion_id    uuid references public.invitaciones(id) on delete set null,
  tipo             public.tipo_notificacion not null,
  mensaje          text not null,
  leida            boolean not null default false,
  created_at       timestamptz not null default now()
);

create index if not exists idx_notif_evento     on public.notificaciones (evento_id, created_at desc);
create index if not exists idx_notif_no_leidas  on public.notificaciones (evento_id) where leida = false;


-- =============================================================================
-- 7-8. FUNCIONES RPC PARA EL INVITADO (página pública por link único)
--
--  El invitado NO tiene cuenta ni acceso directo a las tablas. Entra solo por
--  estas funciones SECURITY DEFINER, que reciben el codigo_unico del link.
--  Todas bloquean la fila (FOR UPDATE) para que dos confirmaciones del mismo
--  link a la vez, o un reenvío, nunca sumen de más (protección de concurrencia).
-- =============================================================================

-- Ver la invitación (lo que carga la página al abrir el link).
-- Devuelve solo lo necesario para pintar la pantalla.
create or replace function public.rsvp_ver_invitacion(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  select jsonb_build_object(
    'nombre_mostrar',       i.nombre_mostrar,
    'tipo',                 i.tipo,
    'lugares_maximos',      i.lugares_maximos,
    'lugares_confirmados',  i.lugares_confirmados,
    'estado',               i.estado,
    'evento', jsonb_build_object(
      'nombre',                e.nombre,
      'nombres_anfitriones',   e.nombres_anfitriones,
      'fecha_evento',          e.fecha_evento,
      'lugar',                 e.lugar,
      'direccion',             e.direccion,
      'maps_url',              e.maps_url,
      'cierre_confirmaciones', e.cierre_confirmaciones,
      'textos_mensajes',       e.textos_mensajes,
      'diseno',                e.diseno,
      'og_image_url',          e.og_image_url
    ),
    'plazo_abierto', (now() <= e.cierre_confirmaciones)
  )
  into v
  from public.invitaciones i
  join public.eventos e on e.id = i.evento_id
  where i.codigo_unico = p_codigo;

  if v is null then
    raise exception 'invitacion_no_encontrada';
  end if;
  return v;
end;
$$;


-- Confirmar (o cambiar) lugares. Dentro del plazo puede reducir, aumentar
-- (hasta el máximo) o reconfirmar cuantas veces quiera. Opcionalmente registra
-- los nombres de asistentes (reemplaza la lista anterior).
create or replace function public.rsvp_confirmar(
  p_codigo      text,
  p_lugares     int,
  p_asistentes  jsonb default null   -- [{"nombre":..,"tipo_persona":..,"restriccion_alimentaria":..}, ...]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv   public.invitaciones;
  v_cierre timestamptz;
  v_estado_antes public.estado_invitacion;
  v_lugares_antes int;
  a jsonb;
begin
  -- Bloquea la fila: serializa confirmaciones simultáneas del mismo link.
  select i.* into v_inv
  from public.invitaciones i
  where i.codigo_unico = p_codigo
  for update;

  if not found then
    raise exception 'invitacion_no_encontrada';
  end if;

  select cierre_confirmaciones into v_cierre
  from public.eventos where id = v_inv.evento_id;

  -- Después de la fecha límite no se acepta confirmar ni modificar (solo cancelar).
  if now() > v_cierre then
    raise exception 'plazo_cerrado';
  end if;

  -- Validación de rango (la restricción CHECK es la red de seguridad final).
  if p_lugares < 1 or p_lugares > v_inv.lugares_maximos then
    raise exception 'lugares_fuera_de_rango';
  end if;

  v_estado_antes  := v_inv.estado;
  v_lugares_antes := v_inv.lugares_confirmados;

  update public.invitaciones set
    lugares_confirmados = p_lugares,
    estado = 'confirmada',
    respondida_at = now()
  where id = v_inv.id;

  -- Reemplaza la lista de asistentes si se envió.
  if p_asistentes is not null then
    delete from public.asistentes where invitacion_id = v_inv.id;
    for a in select * from jsonb_array_elements(p_asistentes) loop
      insert into public.asistentes (invitacion_id, nombre, tipo_persona, restriccion_alimentaria)
      values (
        v_inv.id,
        a->>'nombre',
        a->>'tipo_persona',
        a->>'restriccion_alimentaria'
      );
    end loop;
  end if;

  insert into public.historial_cambios
    (invitacion_id, tipo, origen, estado_antes, estado_despues, lugares_antes, lugares_despues)
  values
    (v_inv.id,
     case when v_estado_antes = 'confirmada' then 'cambio_lugares'::public.tipo_cambio
          else 'confirmacion'::public.tipo_cambio end,
     'invitado', v_estado_antes, 'confirmada', v_lugares_antes, p_lugares);

  return jsonb_build_object('estado','confirmada','lugares_confirmados',p_lugares);
end;
$$;


-- Declinar ("No podremos asistir"). Permitido solo dentro del plazo.
create or replace function public.rsvp_declinar(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invitaciones;
  v_cierre timestamptz;
  v_estado_antes public.estado_invitacion;
  v_lugares_antes int;
begin
  select i.* into v_inv from public.invitaciones i
  where i.codigo_unico = p_codigo for update;
  if not found then raise exception 'invitacion_no_encontrada'; end if;

  select cierre_confirmaciones into v_cierre from public.eventos where id = v_inv.evento_id;
  if now() > v_cierre then raise exception 'plazo_cerrado'; end if;

  v_estado_antes := v_inv.estado;
  v_lugares_antes := v_inv.lugares_confirmados;

  update public.invitaciones set
    estado = 'declinada', lugares_confirmados = 0, respondida_at = now()
  where id = v_inv.id;

  insert into public.historial_cambios
    (invitacion_id, tipo, origen, estado_antes, estado_despues, lugares_antes, lugares_despues)
  values (v_inv.id, 'declinacion', 'invitado', v_estado_antes, 'declinada', v_lugares_antes, 0);

  return jsonb_build_object('estado','declinada');
end;
$$;


-- Cancelar asistencia. Se permite dentro y DESPUÉS del plazo (cortesía).
-- La cancelación es definitiva. Si ocurre después de la fecha límite y la
-- invitación estaba confirmada, genera una NOTIFICACIÓN de cancelación tardía
-- en el dashboard (afecta banquete y mesas).
create or replace function public.rsvp_cancelar(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invitaciones;
  v_cierre timestamptz;
  v_tardia boolean;
  v_estado_antes public.estado_invitacion;
  v_lugares_antes int;
begin
  select i.* into v_inv from public.invitaciones i
  where i.codigo_unico = p_codigo for update;
  if not found then raise exception 'invitacion_no_encontrada'; end if;

  select cierre_confirmaciones into v_cierre from public.eventos where id = v_inv.evento_id;

  v_estado_antes := v_inv.estado;
  v_lugares_antes := v_inv.lugares_confirmados;
  v_tardia := (now() > v_cierre) and (v_estado_antes = 'confirmada');

  update public.invitaciones set
    estado = 'cancelada', lugares_confirmados = 0, respondida_at = now()
  where id = v_inv.id;

  insert into public.historial_cambios
    (invitacion_id, tipo, origen, estado_antes, estado_despues, lugares_antes, lugares_despues, detalle)
  values (v_inv.id, 'cancelacion', 'invitado', v_estado_antes, 'cancelada', v_lugares_antes, 0,
          jsonb_build_object('tardia', v_tardia));

  if v_tardia then
    insert into public.notificaciones (evento_id, invitacion_id, tipo, mensaje)
    values (v_inv.evento_id, v_inv.id, 'cancelacion_tardia',
            v_inv.nombre_mostrar || ' canceló su asistencia después de la fecha límite ('
            || to_char(v_lugares_antes, 'FM999') || ' lugar(es)).');
  end if;

  return jsonb_build_object('estado','cancelada','cancelacion_tardia',v_tardia);
end;
$$;


-- =============================================================================
-- 9. CIERRE AUTOMÁTICO DIARIO  (pg_cron)
--
--  Al pasar la fecha límite de un evento, las invitaciones sin respuesta
--  (pendiente/enviada) se marcan como 'sin_respuesta' y sus lugares se liberan.
--  Idempotente vía eventos.cierre_procesado. Se corre a diario; como las fechas
--  son timestamptz, procesa cualquier evento vencido aunque el cron se retrase.
-- =============================================================================

create or replace function public.rsvp_cerrar_plazos()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_evento record;
  v_afectadas int;
  v_total int := 0;
begin
  for v_evento in
    select id from public.eventos
    where cierre_procesado = false
      and cierre_confirmaciones is not null
      and cierre_confirmaciones <= now()
    for update
  loop
    -- Historial: una fila por cada invitación que se cierra.
    insert into public.historial_cambios
      (invitacion_id, tipo, origen, estado_antes, estado_despues, lugares_antes, lugares_despues)
    select id, 'cierre_automatico', 'sistema', estado, 'sin_respuesta', lugares_confirmados, 0
    from public.invitaciones
    where evento_id = v_evento.id and estado in ('pendiente','enviada');

    update public.invitaciones set
      estado = 'sin_respuesta', lugares_confirmados = 0
    where evento_id = v_evento.id and estado in ('pendiente','enviada');

    get diagnostics v_afectadas = row_count;

    update public.eventos set
      cierre_procesado = true,
      estado = case when estado = 'activo' then 'cerrado'::public.estado_evento else estado end
    where id = v_evento.id;

    insert into public.notificaciones (evento_id, tipo, mensaje)
    values (v_evento.id, 'cierre_ejecutado',
            'Se cerró el plazo de confirmación. ' || v_afectadas
            || ' invitación(es) quedaron como "Sin respuesta".');

    v_total := v_total + v_afectadas;
  end loop;

  return v_total;
end;
$$;

-- Programa la tarea diaria a las 23:59 hora centro de México.
-- Ciudad de México es UTC-6 fijo (sin horario de verano desde 2022):
--   23:59 CST = 05:59 UTC. Por eso el cron se agenda a las 05:59 UTC.
-- La función es idempotente, así que un desfase por DST no provocaría problemas.
do $$
begin
  perform cron.unschedule('rsvp-cierre-diario')
  where exists (select 1 from cron.job where jobname = 'rsvp-cierre-diario');
exception when others then null;
end $$;

select cron.schedule(
  'rsvp-cierre-diario',
  '59 5 * * *',                 -- 05:59 UTC = 23:59 America/Mexico_City
  $$ select public.rsvp_cerrar_plazos(); $$
);


-- =============================================================================
-- 10. ROW LEVEL SECURITY
--
--  - Luis (authenticated) ve y administra SOLO sus eventos (owner_id = auth.uid()).
--  - El invitado (anon) NO toca las tablas directamente: entra por las funciones
--    RPC SECURITY DEFINER de arriba. No se le dan políticas de SELECT/INSERT.
--  - Las funciones RPC corren como su dueño (definer), así que saltan RLS de
--    forma controlada y acotada al codigo_unico recibido.
-- =============================================================================

alter table public.eventos           enable row level security;
alter table public.invitaciones      enable row level security;
alter table public.asistentes        enable row level security;
alter table public.historial_cambios enable row level security;
alter table public.notificaciones    enable row level security;

-- EVENTOS: el dueño hace todo sobre sus propios eventos.
drop policy if exists eventos_owner_all on public.eventos;
create policy eventos_owner_all on public.eventos
  for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- INVITACIONES: acceso si el evento es del usuario.
drop policy if exists inv_owner_all on public.invitaciones;
create policy inv_owner_all on public.invitaciones
  for all
  using (exists (select 1 from public.eventos e where e.id = evento_id and e.owner_id = auth.uid()))
  with check (exists (select 1 from public.eventos e where e.id = evento_id and e.owner_id = auth.uid()));

-- ASISTENTES: vía la invitación -> evento -> dueño.
drop policy if exists asistentes_owner_all on public.asistentes;
create policy asistentes_owner_all on public.asistentes
  for all
  using (exists (
    select 1 from public.invitaciones i join public.eventos e on e.id = i.evento_id
    where i.id = invitacion_id and e.owner_id = auth.uid()))
  with check (exists (
    select 1 from public.invitaciones i join public.eventos e on e.id = i.evento_id
    where i.id = invitacion_id and e.owner_id = auth.uid()));

-- HISTORIAL: el dueño lo lee (solo lectura desde el dashboard; lo escriben las RPC).
drop policy if exists hist_owner_select on public.historial_cambios;
create policy hist_owner_select on public.historial_cambios
  for select
  using (exists (
    select 1 from public.invitaciones i join public.eventos e on e.id = i.evento_id
    where i.id = invitacion_id and e.owner_id = auth.uid()));

-- NOTIFICACIONES: el dueño las lee y las marca como leídas.
drop policy if exists notif_owner_select on public.notificaciones;
create policy notif_owner_select on public.notificaciones
  for select
  using (exists (select 1 from public.eventos e where e.id = evento_id and e.owner_id = auth.uid()));

drop policy if exists notif_owner_update on public.notificaciones;
create policy notif_owner_update on public.notificaciones
  for update
  using (exists (select 1 from public.eventos e where e.id = evento_id and e.owner_id = auth.uid()))
  with check (exists (select 1 from public.eventos e where e.id = evento_id and e.owner_id = auth.uid()));


-- --- Permisos de ejecución de las funciones RPC del invitado ----------------
-- La página pública usa el rol anon; el dashboard usa authenticated.
grant execute on function public.rsvp_ver_invitacion(text)              to anon, authenticated;
grant execute on function public.rsvp_confirmar(text, int, jsonb)       to anon, authenticated;
grant execute on function public.rsvp_declinar(text)                    to anon, authenticated;
grant execute on function public.rsvp_cancelar(text)                    to anon, authenticated;
grant execute on function public.rsvp_recalcular_fechas(uuid)           to authenticated;

-- Las funciones de mantenimiento no se exponen al cliente.
revoke all on function public.rsvp_cerrar_plazos()  from anon, authenticated;


-- =============================================================================
-- FIN DEL ESQUEMA
--
-- Notas de operación:
--  * Reactivar a mano (si los novios suman a alguien tras el cierre): desde el
--    dashboard, UPDATE invitaciones SET estado='pendiente', cierre... — Luis es
--    dueño, la política RLS lo permite. (Se puede envolver en una RPC si se quiere
--    registrar el 'reactivacion' en el historial.)
--  * Totales del dashboard: se calculan con COUNT/SUM filtrando por estado. Para
--    el MVP basta una consulta; si se quiere, se puede crear una VIEW de resumen.
--  * Depuración post-evento (LFPDPPP): borrar/archivar datos a los ~30 días.
-- =============================================================================
