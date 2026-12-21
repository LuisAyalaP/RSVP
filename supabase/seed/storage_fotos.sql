-- =============================================================================
-- Almacenamiento de fotos de la invitación (Supabase Storage).
-- Crea un bucket público "invitaciones" y las políticas para que el panel
-- (usuarios autenticados) suba/edite fotos y cualquiera pueda verlas.
-- Correr una sola vez en el SQL Editor. Seguro de repetir.
--
-- Nota: también puedes crear el bucket desde Storage > New bucket (público,
-- nombre "invitaciones"); este script lo hace por SQL y agrega las políticas.
-- =============================================================================

-- Bucket público.
insert into storage.buckets (id, name, public)
values ('invitaciones', 'invitaciones', true)
on conflict (id) do update set public = true;

-- Lectura pública de las fotos.
drop policy if exists "inv_fotos_lectura_publica" on storage.objects;
create policy "inv_fotos_lectura_publica" on storage.objects
  for select using (bucket_id = 'invitaciones');

-- Subir / actualizar / borrar: solo usuarios autenticados (el panel de Luis).
drop policy if exists "inv_fotos_insert_auth" on storage.objects;
create policy "inv_fotos_insert_auth" on storage.objects
  for insert to authenticated with check (bucket_id = 'invitaciones');

drop policy if exists "inv_fotos_update_auth" on storage.objects;
create policy "inv_fotos_update_auth" on storage.objects
  for update to authenticated using (bucket_id = 'invitaciones') with check (bucket_id = 'invitaciones');

drop policy if exists "inv_fotos_delete_auth" on storage.objects;
create policy "inv_fotos_delete_auth" on storage.objects
  for delete to authenticated using (bucket_id = 'invitaciones');
