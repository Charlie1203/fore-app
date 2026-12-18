import { supabase } from '../supabase/client';

// Una combinación jugable de 18 hoyos de un club (ej. BAGC "Green / Blue").
// Los pares salen de sus dos nueves, así el resultado contra el par es el real.
export interface Course {
	id: string;
	clubName: string;
	name: string;
	pars: number[]; // 18: primero los del nueve de ida, después los de vuelta
	frontLabel: string; // ej. "Green", o "Ida" en un club de 18 común
	backLabel: string;
	parsVerified: boolean; // false = pares por defecto, sin chequear contra la tarjeta del club
}

export interface Club {
	id: string;
	name: string;
	courses: Course[];
}

// courses tiene dos caminos a club_nines (ida y vuelta): se nombran las dos FK.
const CLUB_SELECT = 'id, name, courses(id, name, sort, front:club_nines!courses_front_nine_id_fkey(name, pars, pars_verified), back:club_nines!courses_back_nine_id_fkey(name, pars, pars_verified))';

// "Campo Principal · Ida" → "Ida"; "Green" → "Green".
function nineLabel(name: string): string {
	return name.split(' · ').pop() ?? name;
}

export async function getClubs(): Promise<Club[]> {
	const { data, error } = await supabase.from('clubs').select(CLUB_SELECT).order('name');
	if (error) throw error;
	return data.map((club: any) => ({
		id: club.id,
		name: club.name,
		courses: [...(club.courses ?? [])]
			.sort((a: any, b: any) => a.sort - b.sort)
			.map((c: any) => ({
				id: c.id,
				clubName: club.name,
				name: c.name,
				pars: [...c.front.pars, ...c.back.pars],
				frontLabel: nineLabel(c.front.name),
				backLabel: nineLabel(c.back.name),
				parsVerified: c.front.pars_verified && c.back.pars_verified,
			})),
	}));
}
