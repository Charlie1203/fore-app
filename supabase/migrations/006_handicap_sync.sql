-- Sincronización del Handicap Index a partir de la matrícula.
-- Fuente PROVISORIA: la consulta pública de Vista Golf (no oficial), hasta tener
-- un convenio con la AAG. La lógica vive en la Edge Function sync-handicap.
--
-- Cuándo se consulta:
--   * al registrarse (la app llama a la función en modo 'user')
--   * los viernes, con pg_cron (modo 'weekly'): de a tandas, solo a quienes no
--     se actualizaron en los últimos 6 días.

alter table public.profiles
	add column handicap_synced_at timestamptz,
	add column handicap_source text;

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Viernes de 9 a 15 hs de Argentina (12 a 18 UTC), una vez por hora. Cada
-- corrida procesa una tanda; la función ignora a quien ya se actualizó en la
-- semana, así que las corridas extra no repiten consultas.
select cron.schedule(
	'sync-handicaps-viernes',
	'0 12-18 * * 5',
	$$
	select net.http_post(
		url := 'https://naxlfivgloocaanhwplz.supabase.co/functions/v1/sync-handicap',
		headers := '{"Content-Type": "application/json"}'::jsonb,
		body := '{"mode": "weekly"}'::jsonb
	);
	$$
);

-- La matrícula ahora viene en el signUp (options.data.matricula), así el perfil
-- ya la tiene desde que se crea y la app puede sincronizar el handicap al toque.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
	insert into public.profiles (id, username, display_name, matricula)
	values (
		new.id,
		-- Con Google no viene username: se le asigna uno provisorio y la app le pide elegir el suyo.
		coalesce(lower(new.raw_user_meta_data ->> 'username'), 'golfista_' || substr(replace(new.id::text, '-', ''), 1, 8)),
		coalesce(
			new.raw_user_meta_data ->> 'display_name',
			new.raw_user_meta_data ->> 'full_name',
			new.raw_user_meta_data ->> 'username',
			'Golfista'
		),
		nullif(regexp_replace(coalesce(new.raw_user_meta_data ->> 'matricula', ''), '\D', '', 'g'), '')
	);
	return new;
end $fn$;

select 'ok' as resultado;
