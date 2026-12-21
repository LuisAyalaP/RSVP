-- =============================================================================
-- "Mensaje para los novios" en el RSVP.
-- Agrega una columna y actualiza las RPC de confirmar/declinar para guardarlo.
-- Correr en el SQL Editor DESPUÉS del esquema inicial y del fix de permisos.
-- Seguro de repetir.
-- =============================================================================

alter table public.invitaciones
  add column if not exists mensaje_invitado text;

comment on column public.invitaciones.mensaje_invitado is
  'Mensaje opcional que el invitado deja a los anfitriones al responder.';

-- --- rsvp_confirmar: ahora acepta p_mensaje -----------------------------------
drop function if exists public.rsvp_confirmar(text, int, jsonb);
create or replace function public.rsvp_confirmar(
  p_codigo      text,
  p_lugares     int,
  p_mensaje     text  default null,
  p_asistentes  jsonb default null
)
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
  a jsonb;
begin
  select i.* into v_inv from public.invitaciones i
  where i.codigo_unico = p_codigo for update;
  if not found then raise exception 'invitacion_no_encontrada'; end if;

  select cierre_confirmaciones into v_cierre from public.eventos where id = v_inv.evento_id;
  if now() > v_cierre then raise exception 'plazo_cerrado'; end if;

  if p_lugares < 1 or p_lugares > v_inv.lugares_maximos then
    raise exception 'lugares_fuera_de_rango';
  end if;

  v_estado_antes := v_inv.estado;
  v_lugares_antes := v_inv.lugares_confirmados;

  update public.invitaciones set
    lugares_confirmados = p_lugares,
    estado = 'confirmada',
    mensaje_invitado = coalesce(nullif(btrim(p_mensaje), ''), mensaje_invitado),
    respondida_at = now()
  where id = v_inv.id;

  if p_asistentes is not null then
    delete from public.asistentes where invitacion_id = v_inv.id;
    for a in select * from jsonb_array_elements(p_asistentes) loop
      insert into public.asistentes (invitacion_id, nombre, tipo_persona, restriccion_alimentaria)
      values (v_inv.id, a->>'nombre', a->>'tipo_persona', a->>'restriccion_alimentaria');
    end loop;
  end if;

  insert into public.historial_cambios
    (invitacion_id, tipo, origen, estado_antes, estado_despues, lugares_antes, lugares_despues)
  values (v_inv.id,
     case when v_estado_antes = 'confirmada' then 'cambio_lugares'::public.tipo_cambio
          else 'confirmacion'::public.tipo_cambio end,
     'invitado', v_estado_antes, 'confirmada', v_lugares_antes, p_lugares);

  return jsonb_build_object('estado','confirmada','lugares_confirmados',p_lugares);
end;
$$;

-- --- rsvp_declinar: ahora acepta p_mensaje ------------------------------------
drop function if exists public.rsvp_declinar(text);
create or replace function public.rsvp_declinar(p_codigo text, p_mensaje text default null)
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
    estado = 'declinada', lugares_confirmados = 0,
    mensaje_invitado = coalesce(nullif(btrim(p_mensaje), ''), mensaje_invitado),
    respondida_at = now()
  where id = v_inv.id;

  insert into public.historial_cambios
    (invitacion_id, tipo, origen, estado_antes, estado_despues, lugares_antes, lugares_despues)
  values (v_inv.id, 'declinacion', 'invitado', v_estado_antes, 'declinada', v_lugares_antes, 0);

  return jsonb_build_object('estado','declinada');
end;
$$;

-- Permisos de ejecución para las nuevas firmas.
grant execute on function public.rsvp_confirmar(text, int, text, jsonb) to anon, authenticated;
grant execute on function public.rsvp_declinar(text, text)             to anon, authenticated;
