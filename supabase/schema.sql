-- =====================================================================
-- Fore! — esquema de Supabase (Postgres)
-- Se corre entero en Supabase → SQL Editor → New query → Run.
--
-- Regla de oro: NADA de copias de nombre/foto/handicap de un usuario en
-- otras tablas. Todo apunta a profiles.id y se trae con un join, así un
-- cambio de foto se ve al instante en posts, comentarios, grupos y torneos.
-- Los contadores (likes, comentarios, seguidores, miembros) tampoco se
-- guardan: se cuentan con count(), así nunca quedan desincronizados.
-- =====================================================================

create extension if not exists citext;

-- ---------------------------------------------------------------------
-- PERFILES
-- ---------------------------------------------------------------------
create table public.profiles (
	id uuid primary key references auth.users (id) on delete cascade,
	username citext not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
	display_name text not null check (char_length(display_name) between 1 and 60),
	photo_url text,
	matricula text, -- número de socio de la asociación; el handicap se sincroniza a partir de esto
	handicap numeric(4,1), -- no se edita a mano: lo actualiza la Edge Function sync-handicap
	handicap_synced_at timestamptz, -- última consulta (migración 006)
	handicap_source text, -- de dónde salió: 'vistagolf' (provisorio) hasta el convenio con la AAG
	club text,
	bio text check (char_length(bio) <= 300),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- Crea el perfil automáticamente al registrarse. La app manda username y
-- display_name en options.data del signUp. Si el username ya existe, el
-- unique hace fallar el registro entero (no queda un usuario sin perfil).
create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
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
end $$;

create trigger on_auth_user_created
	after insert on auth.users
	for each row execute function public.handle_new_user();

create function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
	new.updated_at = now();
	return new;
end $$;

create trigger profiles_touch before update on public.profiles
	for each row execute function public.touch_updated_at();

create function public.username_available(p_username text)
returns boolean language sql security definer set search_path = public as $$
	select not exists (select 1 from public.profiles where username = lower(p_username));
$$;

-- ---------------------------------------------------------------------
-- SEGUIDORES
-- ---------------------------------------------------------------------
create table public.follows (
	follower_id uuid not null references public.profiles (id) on delete cascade,
	following_id uuid not null references public.profiles (id) on delete cascade,
	created_at timestamptz not null default now(),
	primary key (follower_id, following_id),
	check (follower_id <> following_id)
);
create index follows_following_idx on public.follows (following_id);

-- ---------------------------------------------------------------------
-- RONDAS (tarjetas) — son los posts del feed principal
-- ---------------------------------------------------------------------
create table public.rounds (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null references public.profiles (id) on delete cascade,
	course_name text not null,
	club_name text not null,
	played_on date not null,
	holes jsonb not null, -- [{ number, score, par }, ...] 9 o 18 elementos
	total_score int not null,
	total_par int not null,
	vs_par int generated always as (total_score - total_par) stored,
	eagles int not null default 0,
	birdies int not null default 0,
	pars int not null default 0,
	bogeys int not null default 0,
	doubles_plus int not null default 0,
	photos text[] not null default '{}',
	caption text,
	visibility text not null default 'public' check (visibility in ('public', 'friends', 'private')),
	created_at timestamptz not null default now()
);
create index rounds_user_idx on public.rounds (user_id, created_at desc);
create index rounds_feed_idx on public.rounds (created_at desc);

create table public.round_likes (
	round_id uuid not null references public.rounds (id) on delete cascade,
	user_id uuid not null references public.profiles (id) on delete cascade,
	created_at timestamptz not null default now(),
	primary key (round_id, user_id)
);

create table public.round_comments (
	id uuid primary key default gen_random_uuid(),
	round_id uuid not null references public.rounds (id) on delete cascade,
	user_id uuid not null references public.profiles (id) on delete cascade,
	text text not null check (char_length(text) between 1 and 1000),
	created_at timestamptz not null default now()
);
create index round_comments_round_idx on public.round_comments (round_id, created_at);

-- ---------------------------------------------------------------------
-- GRUPOS
-- ---------------------------------------------------------------------
create table public.groups (
	id uuid primary key default gen_random_uuid(),
	name text not null check (char_length(name) between 1 and 60),
	type text not null default 'privado' check (type in ('club', 'privado')),
	photo_url text,
	created_by uuid not null references public.profiles (id) on delete cascade,
	created_at timestamptz not null default now(),
	last_activity_at timestamptz not null default now()
);

create table public.group_members (
	group_id uuid not null references public.groups (id) on delete cascade,
	user_id uuid not null references public.profiles (id) on delete cascade,
	role text not null default 'member' check (role in ('admin', 'member')),
	joined_at timestamptz not null default now(),
	primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

create table public.group_posts (
	id uuid primary key default gen_random_uuid(),
	group_id uuid not null references public.groups (id) on delete cascade,
	user_id uuid not null references public.profiles (id) on delete cascade,
	kind text not null check (kind in ('texto', 'fotos', 'sistema', 'venta', 'evento')),
	text text,
	photos text[] not null default '{}',
	price text,
	event_date timestamptz,
	event_location text,
	pinned boolean not null default false,
	created_at timestamptz not null default now()
);
create index group_posts_group_idx on public.group_posts (group_id, created_at desc);

create table public.group_post_likes (
	post_id uuid not null references public.group_posts (id) on delete cascade,
	user_id uuid not null references public.profiles (id) on delete cascade,
	created_at timestamptz not null default now(),
	primary key (post_id, user_id)
);

create table public.group_post_comments (
	id uuid primary key default gen_random_uuid(),
	post_id uuid not null references public.group_posts (id) on delete cascade,
	user_id uuid not null references public.profiles (id) on delete cascade,
	text text not null check (char_length(text) between 1 and 1000),
	created_at timestamptz not null default now()
);
create index group_post_comments_post_idx on public.group_post_comments (post_id, created_at);

create table public.group_post_attendees (
	post_id uuid not null references public.group_posts (id) on delete cascade,
	user_id uuid not null references public.profiles (id) on delete cascade,
	responded_at timestamptz not null default now(),
	primary key (post_id, user_id)
);

-- ---------------------------------------------------------------------
-- TORNEOS
-- ---------------------------------------------------------------------
create table public.tournaments (
	id uuid primary key default gen_random_uuid(),
	name text not null check (char_length(name) between 1 and 80),
	modality text not null check (modality in ('Stroke Play', 'Stableford', 'Match Play')),
	group_id uuid references public.groups (id) on delete cascade, -- null = torneo abierto
	created_by uuid not null references public.profiles (id) on delete cascade,
	round_dates date[] not null default '{}', -- null dentro del array = "a definir"
	finalized_manually boolean not null default false,
	created_at timestamptz not null default now()
);
create index tournaments_group_idx on public.tournaments (group_id);

create table public.tournament_participants (
	tournament_id uuid not null references public.tournaments (id) on delete cascade,
	user_id uuid not null references public.profiles (id) on delete cascade,
	joined_at timestamptz not null default now(),
	primary key (tournament_id, user_id)
);
create index tournament_participants_user_idx on public.tournament_participants (user_id);

-- Vincula una ronda real a una ronda del torneo. Reemplaza la copia
-- `roundScores` de Firebase: el leaderboard se calcula desde acá.
create table public.tournament_rounds (
	tournament_id uuid not null,
	user_id uuid not null,
	round_index int not null check (round_index >= 0), -- posición dentro de round_dates
	round_id uuid not null references public.rounds (id) on delete cascade,
	primary key (tournament_id, user_id, round_index),
	foreign key (tournament_id, user_id)
		references public.tournament_participants (tournament_id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------
-- NOTIFICACIONES (in-app). Las crean triggers, nunca la app directo.
-- ---------------------------------------------------------------------
create table public.notifications (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null references public.profiles (id) on delete cascade,
	actor_id uuid references public.profiles (id) on delete cascade,
	type text not null check (type in ('group_added', 'tournament_added', 'new_follower', 'round_like', 'round_comment')),
	group_id uuid references public.groups (id) on delete cascade,
	tournament_id uuid references public.tournaments (id) on delete cascade,
	round_id uuid references public.rounds (id) on delete cascade,
	read boolean not null default false,
	created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- =====================================================================
-- HELPERS para las políticas (security definer = no hay recursión de RLS)
-- =====================================================================
create function public.is_group_member(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
	select exists (select 1 from group_members where group_id = p_group and user_id = auth.uid());
$$;

create function public.is_group_admin(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
	select exists (select 1 from group_members where group_id = p_group and user_id = auth.uid() and role = 'admin');
$$;

create function public.is_club_group(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
	select exists (select 1 from groups where id = p_group and type = 'club');
$$;

create function public.can_see_tournament(p_tournament uuid)
returns boolean language sql stable security definer set search_path = public as $$
	select exists (
		select 1 from tournaments t
		where t.id = p_tournament and (
			t.created_by = auth.uid()
			or exists (select 1 from tournament_participants tp where tp.tournament_id = t.id and tp.user_id = auth.uid())
			or (t.group_id is not null and exists (select 1 from group_members gm where gm.group_id = t.group_id and gm.user_id = auth.uid()))
		)
	);
$$;

create function public.is_tournament_admin(p_tournament uuid)
returns boolean language sql stable security definer set search_path = public as $$
	select exists (select 1 from tournaments where id = p_tournament and created_by = auth.uid());
$$;

-- =====================================================================
-- TRIGGERS de negocio
-- =====================================================================

-- Al crear un grupo, el creador queda como admin.
create function public.add_group_creator()
returns trigger language plpgsql security definer set search_path = public as $$
begin
	insert into group_members (group_id, user_id, role) values (new.id, new.created_by, 'admin');
	return new;
end $$;
create trigger groups_add_creator after insert on public.groups
	for each row execute function public.add_group_creator();

-- Al crear un torneo, el creador queda como participante.
create function public.add_tournament_creator()
returns trigger language plpgsql security definer set search_path = public as $$
begin
	insert into tournament_participants (tournament_id, user_id) values (new.id, new.created_by);
	return new;
end $$;
create trigger tournaments_add_creator after insert on public.tournaments
	for each row execute function public.add_tournament_creator();

-- Un post nuevo en el grupo actualiza su última actividad.
create function public.touch_group_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
	update groups set last_activity_at = now() where id = new.group_id;
	return new;
end $$;
create trigger group_posts_touch after insert on public.group_posts
	for each row execute function public.touch_group_activity();

-- Notificaciones: solo cuando lo hace OTRO usuario (no al sumarse uno mismo).
create function public.notify_group_added()
returns trigger language plpgsql security definer set search_path = public as $$
begin
	if new.user_id <> auth.uid() then
		insert into notifications (user_id, actor_id, type, group_id)
		values (new.user_id, auth.uid(), 'group_added', new.group_id);
	end if;
	return new;
end $$;
create trigger group_members_notify after insert on public.group_members
	for each row execute function public.notify_group_added();

create function public.notify_tournament_added()
returns trigger language plpgsql security definer set search_path = public as $$
begin
	if new.user_id <> auth.uid() then
		insert into notifications (user_id, actor_id, type, tournament_id)
		values (new.user_id, auth.uid(), 'tournament_added', new.tournament_id);
	end if;
	return new;
end $$;
create trigger tournament_participants_notify after insert on public.tournament_participants
	for each row execute function public.notify_tournament_added();

create function public.notify_new_follower()
returns trigger language plpgsql security definer set search_path = public as $$
begin
	insert into notifications (user_id, actor_id, type) values (new.following_id, new.follower_id, 'new_follower');
	return new;
end $$;
create trigger follows_notify after insert on public.follows
	for each row execute function public.notify_new_follower();

create function public.notify_round_like()
returns trigger language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
	select user_id into owner from rounds where id = new.round_id;
	if owner <> new.user_id then
		insert into notifications (user_id, actor_id, type, round_id) values (owner, new.user_id, 'round_like', new.round_id);
	end if;
	return new;
end $$;
create trigger round_likes_notify after insert on public.round_likes
	for each row execute function public.notify_round_like();

create function public.notify_round_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
	select user_id into owner from rounds where id = new.round_id;
	if owner <> new.user_id then
		insert into notifications (user_id, actor_id, type, round_id) values (owner, new.user_id, 'round_comment', new.round_id);
	end if;
	return new;
end $$;
create trigger round_comments_notify after insert on public.round_comments
	for each row execute function public.notify_round_comment();

-- =====================================================================
-- VISTAS (respetan el RLS de quien consulta: security_invoker)
-- =====================================================================
create view public.profile_stats with (security_invoker = true) as
select
	p.id,
	(select count(*) from follows f where f.following_id = p.id) as followers_count,
	(select count(*) from follows f where f.follower_id = p.id) as following_count,
	(select count(*) from rounds r where r.user_id = p.id) as rounds_count,
	(select min(r.total_score) from rounds r where r.user_id = p.id and jsonb_array_length(r.holes) = 18) as best_score
from profiles p;

create view public.tournament_leaderboard with (security_invoker = true) as
select
	tp.tournament_id,
	tp.user_id,
	count(r.id) as rounds_played,
	coalesce(sum(r.vs_par), 0) as vs_par_total,
	coalesce(sum(r.total_score), 0) as total_score
from tournament_participants tp
left join tournament_rounds tr on tr.tournament_id = tp.tournament_id and tr.user_id = tp.user_id
left join rounds r on r.id = tr.round_id
group by tp.tournament_id, tp.user_id;

-- =====================================================================
-- SEGURIDAD (Row Level Security) — reemplaza firestore.rules
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.follows enable row level security;
alter table public.rounds enable row level security;
alter table public.round_likes enable row level security;
alter table public.round_comments enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_posts enable row level security;
alter table public.group_post_likes enable row level security;
alter table public.group_post_comments enable row level security;
alter table public.group_post_attendees enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_participants enable row level security;
alter table public.tournament_rounds enable row level security;
alter table public.notifications enable row level security;

-- Perfiles: cualquiera logueado los ve; cada uno edita el suyo.
create policy "profiles_select" on public.profiles for select to authenticated using (true);
create policy "profiles_update" on public.profiles for update to authenticated
	using (id = auth.uid()) with check (id = auth.uid());

-- Follows
create policy "follows_select" on public.follows for select to authenticated using (true);
create policy "follows_insert" on public.follows for insert to authenticated with check (follower_id = auth.uid());
create policy "follows_delete" on public.follows for delete to authenticated using (follower_id = auth.uid());

-- Rondas: públicas para todos; 'friends' = gente que te sigue; 'private' = solo vos.
-- Excepción: una ronda vinculada a un torneo la ven quienes ven ese torneo, para
-- que aparezca en el leaderboard aunque sea privada (migración 002).
create policy "rounds_select" on public.rounds for select to authenticated using (
	user_id = auth.uid()
	or visibility = 'public'
	or (visibility = 'friends' and exists (
		select 1 from follows f where f.follower_id = auth.uid() and f.following_id = rounds.user_id))
	or exists (
		select 1 from tournament_rounds tr
		where tr.round_id = rounds.id and public.can_see_tournament(tr.tournament_id))
);
create policy "rounds_insert" on public.rounds for insert to authenticated with check (user_id = auth.uid());
create policy "rounds_update" on public.rounds for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "rounds_delete" on public.rounds for delete to authenticated using (user_id = auth.uid());

-- Likes y comentarios de rondas: visibles si ves la ronda.
create policy "round_likes_select" on public.round_likes for select to authenticated
	using (exists (select 1 from rounds r where r.id = round_id));
create policy "round_likes_insert" on public.round_likes for insert to authenticated
	with check (user_id = auth.uid() and exists (select 1 from rounds r where r.id = round_id));
create policy "round_likes_delete" on public.round_likes for delete to authenticated using (user_id = auth.uid());

create policy "round_comments_select" on public.round_comments for select to authenticated
	using (exists (select 1 from rounds r where r.id = round_id));
create policy "round_comments_insert" on public.round_comments for insert to authenticated
	with check (user_id = auth.uid() and exists (select 1 from rounds r where r.id = round_id));
-- Borra el autor del comentario o el dueño de la ronda.
create policy "round_comments_delete" on public.round_comments for delete to authenticated using (
	user_id = auth.uid() or exists (select 1 from rounds r where r.id = round_id and r.user_id = auth.uid())
);

-- Grupos: los de club son visibles para todos; los privados solo para miembros.
create policy "groups_select" on public.groups for select to authenticated
	using (type = 'club' or created_by = auth.uid() or public.is_group_member(id));
create policy "groups_insert" on public.groups for insert to authenticated
	with check (created_by = auth.uid() and type = 'privado');
create policy "groups_update" on public.groups for update to authenticated using (public.is_group_admin(id));
create policy "groups_delete" on public.groups for delete to authenticated using (public.is_group_admin(id));

-- Miembros: te sumás solo a grupos de club; en privados te agrega un admin.
create policy "group_members_select" on public.group_members for select to authenticated
	using (public.is_group_member(group_id) or public.is_club_group(group_id));
create policy "group_members_insert" on public.group_members for insert to authenticated with check (
	(user_id = auth.uid() and role = 'member' and public.is_club_group(group_id))
	or (public.is_group_admin(group_id) and role = 'member')
);
create policy "group_members_update" on public.group_members for update to authenticated using (public.is_group_admin(group_id));
-- Salir uno mismo o el admin sacando a otro (mismo patrón que en Firebase).
create policy "group_members_delete" on public.group_members for delete to authenticated
	using (user_id = auth.uid() or public.is_group_admin(group_id));

-- Posts de grupo y todo lo que cuelga: solo miembros.
create policy "group_posts_select" on public.group_posts for select to authenticated using (public.is_group_member(group_id));
create policy "group_posts_insert" on public.group_posts for insert to authenticated
	with check (user_id = auth.uid() and public.is_group_member(group_id));
create policy "group_posts_update" on public.group_posts for update to authenticated
	using (user_id = auth.uid() or public.is_group_admin(group_id));
create policy "group_posts_delete" on public.group_posts for delete to authenticated
	using (user_id = auth.uid() or public.is_group_admin(group_id));

create policy "group_post_likes_select" on public.group_post_likes for select to authenticated
	using (exists (select 1 from group_posts p where p.id = post_id));
create policy "group_post_likes_insert" on public.group_post_likes for insert to authenticated
	with check (user_id = auth.uid() and exists (select 1 from group_posts p where p.id = post_id));
create policy "group_post_likes_delete" on public.group_post_likes for delete to authenticated using (user_id = auth.uid());

create policy "group_post_comments_select" on public.group_post_comments for select to authenticated
	using (exists (select 1 from group_posts p where p.id = post_id));
create policy "group_post_comments_insert" on public.group_post_comments for insert to authenticated
	with check (user_id = auth.uid() and exists (select 1 from group_posts p where p.id = post_id));
create policy "group_post_comments_delete" on public.group_post_comments for delete to authenticated using (
	user_id = auth.uid() or exists (select 1 from group_posts p where p.id = post_id and public.is_group_admin(p.group_id))
);

create policy "group_post_attendees_select" on public.group_post_attendees for select to authenticated
	using (exists (select 1 from group_posts p where p.id = post_id));
create policy "group_post_attendees_insert" on public.group_post_attendees for insert to authenticated
	with check (user_id = auth.uid() and exists (select 1 from group_posts p where p.id = post_id));
create policy "group_post_attendees_delete" on public.group_post_attendees for delete to authenticated using (user_id = auth.uid());

-- Torneos: los ven el creador, los participantes y los miembros del grupo.
-- created_by directo sobre la fila: al crear, can_see_tournament() todavía no ve la fila nueva (migración 003).
create policy "tournaments_select" on public.tournaments for select to authenticated
	using (created_by = auth.uid() or public.can_see_tournament(id));
create policy "tournaments_insert" on public.tournaments for insert to authenticated with check (
	created_by = auth.uid() and (group_id is null or public.is_group_member(group_id))
);
create policy "tournaments_update" on public.tournaments for update to authenticated using (created_by = auth.uid());
create policy "tournaments_delete" on public.tournaments for delete to authenticated using (created_by = auth.uid());

-- Participantes: te unís solo si sos del grupo; el creador invita a quien quiera.
create policy "tournament_participants_select" on public.tournament_participants for select to authenticated
	using (public.can_see_tournament(tournament_id));
create policy "tournament_participants_insert" on public.tournament_participants for insert to authenticated with check (
	public.is_tournament_admin(tournament_id)
	or (user_id = auth.uid() and exists (
		select 1 from tournaments t where t.id = tournament_id and t.group_id is not null and public.is_group_member(t.group_id)))
);
create policy "tournament_participants_delete" on public.tournament_participants for delete to authenticated
	using (user_id = auth.uid() or public.is_tournament_admin(tournament_id));

-- Rondas de torneo: cada jugador vincula SUS rondas a torneos donde participa.
create policy "tournament_rounds_select" on public.tournament_rounds for select to authenticated
	using (public.can_see_tournament(tournament_id));
create policy "tournament_rounds_insert" on public.tournament_rounds for insert to authenticated with check (
	user_id = auth.uid() and exists (select 1 from rounds r where r.id = round_id and r.user_id = auth.uid())
);
create policy "tournament_rounds_delete" on public.tournament_rounds for delete to authenticated
	using (user_id = auth.uid() or public.is_tournament_admin(tournament_id));

-- Notificaciones: cada uno ve, marca como leída y borra las suyas.
create policy "notifications_select" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notifications_update" on public.notifications for update to authenticated
	using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications_delete" on public.notifications for delete to authenticated using (user_id = auth.uid());

-- Se llama sin estar logueado (pantalla de registro, mientras tipea el @usuario).
-- El login con @usuario NO resuelve el email desde la app: lo hace la Edge Function
-- supabase/functions/login-username, así el email nunca sale del servidor.
grant execute on function public.username_available(text) to anon, authenticated;

-- =====================================================================
-- STORAGE (fotos). Cada usuario sube dentro de su carpeta: {uid}/archivo.jpg
-- Para el avatar usar un nombre nuevo cada vez ({uid}/avatar-{timestamp}.jpg)
-- y actualizar profiles.photo_url, así no queda la foto vieja cacheada.
-- =====================================================================
insert into storage.buckets (id, name, public) values
	('avatars', 'avatars', true),
	('round-photos', 'round-photos', true),
	('group-photos', 'group-photos', true);

create policy "storage_read" on storage.objects for select
	using (bucket_id in ('avatars', 'round-photos', 'group-photos'));
create policy "storage_insert_own" on storage.objects for insert to authenticated
	with check (bucket_id in ('avatars', 'round-photos', 'group-photos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "storage_update_own" on storage.objects for update to authenticated
	using (bucket_id in ('avatars', 'round-photos', 'group-photos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "storage_delete_own" on storage.objects for delete to authenticated
	using (bucket_id in ('avatars', 'round-photos', 'group-photos') and (storage.foldername(name))[1] = auth.uid()::text);

-- =====================================================================
-- CLUBES Y CANCHAS (migración 004; los datos iniciales están solo en la migración)
-- =====================================================================
create table public.clubs (
	id uuid primary key default gen_random_uuid(),
	name text not null unique,
	created_at timestamptz not null default now()
);

create table public.club_nines (
	id uuid primary key default gen_random_uuid(),
	club_id uuid not null references public.clubs (id) on delete cascade,
	name text not null,
	pars smallint[] not null check (array_length(pars, 1) = 9),
	-- false = pares por defecto, todavía sin chequear contra la tarjeta del club.
	pars_verified boolean not null default true,
	unique (club_id, name)
);

create table public.courses (
	id uuid primary key default gen_random_uuid(),
	club_id uuid not null references public.clubs (id) on delete cascade,
	name text not null,
	front_nine_id uuid not null references public.club_nines (id) on delete cascade,
	back_nine_id uuid not null references public.club_nines (id) on delete cascade,
	sort smallint not null default 0,
	unique (club_id, name)
);
create index courses_club_idx on public.courses (club_id, sort);

-- Cada vuelta recuerda en qué combinación se jugó. Se mantienen club_name y
-- course_name como texto para las vueltas viejas y por si se borra una cancha.
alter table public.rounds add column course_id uuid references public.courses (id) on delete set null;

-- Lectura para cualquiera logueado. Altas y cambios solo por SQL (no desde la app).
alter table public.clubs enable row level security;
alter table public.club_nines enable row level security;
alter table public.courses enable row level security;
create policy "clubs_select" on public.clubs for select to authenticated using (true);
create policy "club_nines_select" on public.club_nines for select to authenticated using (true);
create policy "courses_select" on public.courses for select to authenticated using (true);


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

