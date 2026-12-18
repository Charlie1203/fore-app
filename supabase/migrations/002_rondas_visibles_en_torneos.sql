-- Una ronda vinculada a un torneo la pueden ver quienes ven ese torneo
-- (creador, participantes y miembros del grupo), aunque la ronda sea privada.
-- Sin esto, una tarjeta cargada "sin compartir en el feed" no aparecería en
-- el leaderboard para los demás. En Firebase se resolvía copiando la tarjeta
-- adentro del torneo; acá se resuelve con permisos, sin copias.
drop policy "rounds_select" on public.rounds;
create policy "rounds_select" on public.rounds for select to authenticated using (
	user_id = auth.uid()
	or visibility = 'public'
	or (visibility = 'friends' and exists (
		select 1 from follows f where f.follower_id = auth.uid() and f.following_id = rounds.user_id))
	or exists (
		select 1 from tournament_rounds tr
		where tr.round_id = rounds.id and public.can_see_tournament(tr.tournament_id))
);
