-- =============================================================================
-- Assets de juegos: bucket publico "game-assets"
-- =============================================================================
-- Los iconos de un juego no son datos del jugador ni reglas del motor: son
-- presentacion. Viven en Storage, namespaced por optimizador
-- (`<optimizerId>/...`), para que dos juegos puedan tener una clave "shield"
-- sin pisarse.
--
-- Lectura publica: el hub y el optimizador los piden sin sesion.
-- Escritura: solo administracion. El cargador usa la service role, que no pasa
-- por RLS; la politica existe para que una sesion normal no pueda escribir.
--
-- Migracion append-only. No se toca ninguna anterior.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'game-assets',
  'game-assets',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- `drop policy if exists` hace la migracion repetible sin fallar por duplicado.
drop policy if exists game_assets_read on storage.objects;
create policy game_assets_read on storage.objects for select
  using (bucket_id = 'game-assets');

drop policy if exists game_assets_insert_admin on storage.objects;
create policy game_assets_insert_admin on storage.objects for insert to authenticated
  with check (bucket_id = 'game-assets' and public.is_admin());

drop policy if exists game_assets_update_admin on storage.objects;
create policy game_assets_update_admin on storage.objects for update to authenticated
  using (bucket_id = 'game-assets' and public.is_admin())
  with check (bucket_id = 'game-assets' and public.is_admin());

drop policy if exists game_assets_delete_admin on storage.objects;
create policy game_assets_delete_admin on storage.objects for delete to authenticated
  using (bucket_id = 'game-assets' and public.is_admin());
