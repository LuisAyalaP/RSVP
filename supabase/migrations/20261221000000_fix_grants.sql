-- =============================================================================
-- Corrección de permisos — correr DESPUÉS del esquema inicial.
--
-- Arregla dos cosas detectadas en la migración inicial:
--   1. El dashboard (rol authenticated) no tenía GRANT explícito sobre las
--      tablas; dependía del toggle de Supabase "Grant API access to new tables".
--      Aquí lo concedemos de forma explícita. RLS sigue limitando cada fila a
--      owner_id = auth.uid(), así que esto solo otorga el privilegio base que
--      PostgREST necesita; no abre datos de otros usuarios.
--   2. rsvp_cerrar_plazos() es SECURITY DEFINER y cierra TODOS los eventos
--      vencidos. El REVOKE original (solo a anon/authenticated) no bastaba:
--      Postgres concede EXECUTE a PUBLIC por defecto, así que seguía siendo
--      ejecutable vía la API. Lo quitamos de PUBLIC.
--
-- Es seguro correrlo más de una vez.
-- =============================================================================

-- 1) Permisos de tabla para el dashboard (authenticated), acotados por RLS.
grant select, insert, update, delete
  on public.eventos, public.invitaciones, public.asistentes
  to authenticated;

-- Historial y notificaciones: el dashboard solo lee (y marca notificaciones
-- como leídas). Las escriben las funciones SECURITY DEFINER.
grant select on public.historial_cambios to authenticated;
grant select, update on public.notificaciones to authenticated;

-- 2) El invitado (anon) NO debe tocar las tablas directamente; entra solo por
--    las funciones RPC. (RLS ya lo bloquea por falta de políticas; esto lo deja
--    explícito y revierte el auto-grant de Supabase si estaba activo.)
revoke all on
  public.eventos,
  public.invitaciones,
  public.asistentes,
  public.historial_cambios,
  public.notificaciones
  from anon;

-- 3) Cerrar el hueco de la función de mantenimiento. El cron corre como dueño,
--    así que sigue funcionando.
revoke all on function public.rsvp_cerrar_plazos() from public, anon, authenticated;
