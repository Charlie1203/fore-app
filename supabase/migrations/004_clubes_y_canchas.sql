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

-- ---------------------------------------------------------------------------
-- Datos iniciales
-- ---------------------------------------------------------------------------

-- Buenos Aires Golf Club (Bella Vista): tres nueves de par 36, sus 6 combinaciones.
-- Pares tomados de las tarjetas publicadas en golfingrecord.com (Verde/Amarilla/Azul).
with club as (
	insert into public.clubs (name) values ('Buenos Aires Golf Club') returning id
), nines as (
	insert into public.club_nines (club_id, name, pars)
	select club.id, n.name, n.pars from club, (values
		('Green',  array[4,5,4,4,3,5,4,3,4]::smallint[]),
		('Yellow', array[5,3,4,4,3,5,4,4,4]::smallint[]),
		('Blue',   array[5,4,3,5,4,4,3,4,4]::smallint[])
	) as n(name, pars)
	returning id, name, club_id
)
insert into public.courses (club_id, name, front_nine_id, back_nine_id, sort)
select f.club_id, f.name || ' / ' || b.name, f.id, b.id, c.sort
from (values
	('Green', 'Yellow', 1), ('Green', 'Blue', 2),
	('Yellow', 'Green', 3), ('Yellow', 'Blue', 4),
	('Blue', 'Green', 5), ('Blue', 'Yellow', 6)
) as c(front, back, sort)
join nines f on f.name = c.front
join nines b on b.name = c.back;

-- Clubes que ya estaban en la lista fija de la app. Sus pares reales todavía no
-- se cargaron: van con los pares por defecto de siempre (pars_verified = false).
with clubs_seed(club, course, sort) as (values
	('Haras Santa María', 'Campo Principal', 1),
	('Martindale CC', 'Campo Norte', 1),
	('Martindale CC', 'Campo Sur', 2),
	('San Andrés GC', 'Campo Principal', 1),
	('Olivos GC', 'Campo A', 1),
	('Olivos GC', 'Campo B', 2)
), new_clubs as (
	insert into public.clubs (name) select distinct club from clubs_seed returning id, name
), new_nines as (
	insert into public.club_nines (club_id, name, pars, pars_verified)
	select nc.id, s.course || ' · ' || half.name, half.pars, false
	from clubs_seed s
	join new_clubs nc on nc.name = s.club,
	(values
		('Ida',    array[4,4,5,3,4,4,3,5,4]::smallint[]),
		('Vuelta', array[4,3,4,5,4,3,4,4,5]::smallint[])
	) as half(name, pars)
	returning id, club_id, name
)
insert into public.courses (club_id, name, front_nine_id, back_nine_id, sort)
select nc.id, s.course, f.id, b.id, s.sort
from clubs_seed s
join new_clubs nc on nc.name = s.club
join new_nines f on f.club_id = nc.id and f.name = s.course || ' · Ida'
join new_nines b on b.club_id = nc.id and b.name = s.course || ' · Vuelta';
