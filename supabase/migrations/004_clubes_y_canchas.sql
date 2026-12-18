-- Clubes, sus canchas de 9 hoyos (con el par de cada hoyo) y las combinaciones
-- de 18 que se pueden jugar. Reemplaza la lista CLUBS fija de UploadScreen y
-- los pares por defecto: el resultado contra el par sale de la cancha real.
--
-- La lista de combinaciones es explícita (no se generan solas): en BAGC se
-- juegan las 6 de sus tres nueves, pero en un club de 18 común no tiene
-- sentido ofrecer "Vuelta → Ida".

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

-- Los datos iniciales (BAGC y los demás clubes) están en 005_datos_clubes.sql:
-- van aparte porque el SQL Editor de Supabase analiza la última consulta antes
-- de crear las tablas y fallaba con "relation public.courses does not exist".
