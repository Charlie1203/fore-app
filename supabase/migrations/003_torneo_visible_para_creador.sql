-- Al crear un torneo, el INSERT ... RETURNING exige poder VER la fila nueva.
-- can_see_tournament() la busca con una consulta aparte que todavía no ve la
-- fila recién insertada (misma sentencia), así que devolvía false y la
-- creación entera fallaba. El creador se chequea directo sobre la fila, como
-- ya hacía la política de groups.
drop policy "tournaments_select" on public.tournaments;
create policy "tournaments_select" on public.tournaments for select to authenticated
	using (created_by = auth.uid() or public.can_see_tournament(id));
