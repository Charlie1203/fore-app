-- =====================================================================
-- 007 · Leaderboard en vivo de torneos
-- Una vuelta en vivo vinculada a uno o más torneos se sube hoyo por hoyo,
-- desde la app o desde los botones de la notificación de Android (que no
-- tiene sesión: escribe con una clave secreta propia de esa vuelta).
-- Al publicar la tarjeta (o abandonar) la vuelta en vivo se borra y queda
-- la ronda real vinculada, como siempre.
-- =====================================================================

-- Una sola vuelta en vivo por jugador.
create table public.live_rounds (
	user_id uuid primary key references public.profiles (id) on delete cascade,
	club_name text not null,
	course_name text not null,
	pars smallint[] not null check (array_length(pars, 1) = 18),
	scores smallint[] not null check (array_length(scores, 1) = 18),
	thru int not null default 1 check (thru between 1 and 18), -- hoyos jugados (cuentan para el score)
	client_updated_ms bigint not null default 0, -- gana el cambio más nuevo (app o notificación)
	started_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- La clave para escribir sin sesión. Sin políticas: nadie la puede leer por la API.
create table public.live_round_secrets (
	user_id uuid primary key references public.live_rounds (user_id) on delete cascade,
	token uuid not null unique default gen_random_uuid()
);

-- A qué torneo y ronda va la vuelta en vivo.
create table public.live_round_links (
	user_id uuid not null references public.live_rounds (user_id) on delete cascade,
	tournament_id uuid not null,
	round_index int not null check (round_index >= 0),
	primary key (user_id, tournament_id),
	foreign key (tournament_id, user_id)
		references public.tournament_participants (tournament_id, user_id) on delete cascade
);
create index live_round_links_tournament_idx on public.live_round_links (tournament_id);

alter table public.live_rounds enable row level security;
alter table public.live_round_secrets enable row level security;
alter table public.live_round_links enable row level security;

-- La ve el dueño y quien pueda ver alguno de los torneos vinculados.
create policy "live_rounds_select" on public.live_rounds for select to authenticated using (
	user_id = auth.uid()
	or exists (select 1 from live_round_links l where l.user_id = live_rounds.user_id and public.can_see_tournament(l.tournament_id))
);
create policy "live_rounds_delete" on public.live_rounds for delete to authenticated using (user_id = auth.uid());

create policy "live_round_links_select" on public.live_round_links for select to authenticated
	using (user_id = auth.uid() or public.can_see_tournament(tournament_id));
create policy "live_round_links_insert" on public.live_round_links for insert to authenticated
	with check (user_id = auth.uid());
create policy "live_round_links_delete" on public.live_round_links for delete to authenticated
	using (user_id = auth.uid());

-- Empieza (o reinicia) la vuelta en vivo del usuario y devuelve la clave para escribirla.
create function public.start_live_round(p_club text, p_course text, p_pars smallint[], p_scores smallint[], p_thru int, p_updated_ms bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare
	v_token uuid;
begin
	if auth.uid() is null then raise exception 'not authenticated'; end if;
	insert into live_rounds (user_id, club_name, course_name, pars, scores, thru, client_updated_ms)
	values (auth.uid(), p_club, p_course, p_pars, p_scores, p_thru, p_updated_ms)
	on conflict (user_id) do update set
		club_name = excluded.club_name, course_name = excluded.course_name, pars = excluded.pars,
		scores = excluded.scores, thru = excluded.thru, client_updated_ms = excluded.client_updated_ms,
		started_at = now(), updated_at = now();
	insert into live_round_secrets (user_id) values (auth.uid())
	on conflict (user_id) do update set token = gen_random_uuid()
	returning token into v_token;
	return v_token;
end $$;
revoke execute on function public.start_live_round(text, text, smallint[], smallint[], int, bigint) from public, anon;
grant execute on function public.start_live_round(text, text, smallint[], smallint[], int, bigint) to authenticated;

-- Sube el estado. La usan la app y la notificación (sin sesión, solo con la clave).
create function public.push_live_round(p_token uuid, p_scores smallint[], p_thru int, p_updated_ms bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
	if array_length(p_scores, 1) <> 18 or p_thru not between 1 and 18 then return; end if;
	if exists (select 1 from unnest(p_scores) s where s < 1 or s > 20) then return; end if;
	update live_rounds lr set
		scores = p_scores, thru = p_thru, client_updated_ms = p_updated_ms, updated_at = now()
	from live_round_secrets s
	where s.token = p_token and lr.user_id = s.user_id and lr.client_updated_ms < p_updated_ms;
end $$;
revoke execute on function public.push_live_round(uuid, smallint[], int, bigint) from public;
grant execute on function public.push_live_round(uuid, smallint[], int, bigint) to anon, authenticated;

select 'ok' as resultado;
