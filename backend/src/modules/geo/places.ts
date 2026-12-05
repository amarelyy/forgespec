import { RAW } from './data';

export interface Place {
  id: string;
  name: string;
}
export interface City extends Place {
  /** "Kota" or "Kabupaten". */
  kind: string;
}
export interface Village extends Place {
  postal: string;
}
/** One full address down to the village, as a search hit. */
export interface Hit {
  province: Place;
  city: City;
  district: Place;
  village: Village;
}

interface Tree {
  provinces: Place[];
  cities: Map<string, City[]>;
  districts: Map<string, Place[]>;
  villages: Map<string, Village[]>;
  byId: Map<string, Place>;
  /** Every village with its parents and a lower-case text to search in. */
  all: { hit: Hit; text: string; postal: string }[];
  hits: Map<string, Hit>;
}

let tree: Tree | null = null;

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Builds the tree on first use: a few hundred milliseconds, once per process. */
function load(): Tree {
  if (tree) return tree;
  const t: Tree = { provinces: [], cities: new Map(), districts: new Map(), villages: new Map(), byId: new Map(), all: [], hits: new Map() };
  const parent = (id: string) => id.slice(0, id.lastIndexOf('.'));
  const push = <T>(m: Map<string, T[]>, k: string, v: T) => (m.get(k) ?? m.set(k, []).get(k)!).push(v);
  for (const line of RAW.split('\n')) {
    const [head, a, b] = line.split('|') as [string, string, string | undefined];
    const kind = head[0];
    const id = head.slice(1);
    if (kind === 'P') {
      const p = { id, name: a };
      t.provinces.push(p);
      t.byId.set(id, p);
    } else if (kind === 'C') {
      const c = { id, kind: a, name: b! };
      push(t.cities, parent(id), c);
      t.byId.set(id, c);
    } else if (kind === 'D') {
      const d = { id, name: a };
      push(t.districts, parent(id), d);
      t.byId.set(id, d);
    } else {
      const v = { id, name: a, postal: b! };
      push(t.villages, parent(id), v);
      const district = t.byId.get(parent(id))!;
      const city = t.byId.get(parent(district.id)) as City;
      const province = t.byId.get(parent(city.id))!;
      const hit = { province, city, district, village: v };
      t.hits.set(id, hit);
      t.all.push({ hit, postal: v.postal, text: ` ${fold(`${v.name} ${district.name} ${city.kind} ${city.name} ${province.name}`)} ` });
    }
  }
  const byName = (x: Place, y: Place) => x.name.localeCompare(y.name, 'id');
  t.provinces.sort(byName);
  for (const m of [t.cities, t.districts, t.villages] as Map<string, Place[]>[]) for (const list of m.values()) list.sort(byName);
  tree = t;
  return t;
}

export const provinces = () => load().provinces;
export const citiesOf = (province: string) => load().cities.get(province);
export const districtsOf = (city: string) => load().districts.get(city);
export const villagesOf = (district: string) => load().villages.get(district);
/** A village with its parents, by its Kemendagri code. */
export const placeOf = (village: string) => load().hits.get(village);

/**
 * Free-text search over every village: "sukajadi bandung", "coblong", or a postal code ("40135", "4013").
 * Every word must appear; hits whose names start with the first word come first.
 */
export function search(q: string, limit = 12): Hit[] {
  const t = load();
  const words = fold(q).split(' ').filter(Boolean);
  if (!words.length) return [];
  const digits = words.filter((w) => /^\d+$/.test(w));
  const names = words.filter((w) => !/^\d+$/.test(w));
  const first = names[0];
  const ranked: { hit: Hit; score: number }[] = [];
  for (const row of t.all) {
    if (!digits.every((d) => row.postal.startsWith(d))) continue;
    if (!names.every((w) => row.text.includes(` ${w}`))) continue;
    let score = 0;
    if (first) {
      const v = fold(row.hit.village.name);
      const d = fold(row.hit.district.name);
      const c = fold(row.hit.city.name);
      score = v === first ? 0 : v.startsWith(first) ? 1 : d === first ? 2 : d.startsWith(first) ? 3 : c.startsWith(first) ? 4 : 5;
    }
    ranked.push({ hit: row.hit, score });
  }
  ranked.sort((a, b) => a.score - b.score || a.hit.village.name.localeCompare(b.hit.village.name, 'id'));
  return ranked.slice(0, limit).map((r) => r.hit);
}
