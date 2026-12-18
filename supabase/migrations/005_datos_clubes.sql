-- Datos iniciales de clubes y canchas. Correr DESPUÉS de 004_clubes_y_canchas.sql,
-- en una ejecución aparte.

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

-- Consulta final simple: el SQL Editor revisa la última consulta antes de correr
-- el script, y con un INSERT dentro de un WITH puede trabarse.
select count(*) as canchas_cargadas from public.courses;
