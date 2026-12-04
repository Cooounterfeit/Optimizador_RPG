-- F9.2 · los votos llegan en vivo (HUB-02/HUB-01).
--
-- El cliente no deriva el contador del evento: el evento solo le dice "cambio
-- un voto", y el contador se vuelve a leer de `optimizer_cards`, que es lo que
-- mantienen los triggers. Asi el voto propio no se cuenta dos veces y no hay
-- dos fuentes de verdad.
--
-- No hace falta `replica identity full`: la clave primaria compuesta
-- `(user_id, optimizer_id)` viaja en el `old` de los DELETE, que es lo unico
-- que el cliente necesita para saber que fila refrescar.
--
-- Idempotente: la migracion se puede reaplicar sin duplicar la tabla.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'votes'
     )
  then
    alter publication supabase_realtime add table public.votes;
  end if;
end $$;
