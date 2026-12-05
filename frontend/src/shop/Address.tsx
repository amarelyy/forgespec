import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { GeoCity, GeoHit, GeoPlace, GeoVillage, ShopPlace } from '../index';
import { useSession } from '../workspace/context';
import { WsIcon } from '../workspace/icons';

/** What the buyer has filled in so far. Indonesian addresses use the region lists, others are typed. */
export interface AddressDraft {
  country: string;
  street: string;
  detail: string;
  province: GeoPlace | null;
  city: GeoCity | null;
  district: GeoPlace | null;
  village: GeoVillage | null;
  postal: string;
  /** Typed parts, outside Indonesia. */
  region: string;
  cityText: string;
  districtText: string;
}

export const emptyAddress = (): AddressDraft => ({
  country: 'ID',
  street: '',
  detail: '',
  province: null,
  city: null,
  district: null,
  village: null,
  postal: '',
  region: '',
  cityText: '',
  districtText: '',
});

/** The address as the API takes it, or null while something required is missing. */
export function toPlace(a: AddressDraft): ShopPlace | null {
  const street = a.street.trim();
  const detail = a.detail.trim() || undefined;
  if (street.length < 3) return null;
  if (a.country === 'ID') {
    if (!a.village || a.postal !== a.village.postal) return null;
    return { country: 'ID', street, detail, village_id: a.village.id, postal_code: a.postal };
  }
  if (!a.cityText.trim() || a.postal.trim().length < 3) return null;
  return {
    country: a.country,
    street,
    detail,
    province: a.region.trim() || undefined,
    city: a.cityText.trim(),
    district: a.districtText.trim() || undefined,
    postal_code: a.postal.trim(),
  };
}

export const cityName = (c: GeoCity) => `${c.kind} ${c.name}`;

// ---------------------------------------------------------------------------------------------------------------------

const ISO =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');

let countries: { id: string; label: string }[] | null = null;
const countryList = () => {
  if (countries) return countries;
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const all = ISO.map((id) => ({ id, label: names.of(id) ?? id })).sort((a, b) => a.label.localeCompare(b.label));
  // Indonesia first: almost every order ships there.
  countries = [all.find((c) => c.id === 'ID')!, ...all.filter((c) => c.id !== 'ID')];
  return countries;
};
export const countryName = (id: string) => countryList().find((c) => c.id === id)?.label ?? id;

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

interface Option {
  id: string;
  label: string;
  hint?: string;
}

/**
 * A text box with a suggestion list: type to narrow it, arrows and Enter to pick.
 * `onQuery` lets the caller fetch suggestions for what is typed instead of filtering a fixed list.
 */
function Combo({
  label,
  value,
  options,
  onPick,
  placeholder,
  disabled,
  loading,
  onQuery,
  hint,
  empty = 'No matches',
  required,
  icon,
}: {
  label: string;
  value: string;
  options: Option[];
  onPick: (id: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  onQuery?: (q: string) => void;
  hint?: string;
  empty?: string;
  required?: boolean;
  icon?: 'pin';
}) {
  const id = useId();
  const [q, setQ] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [act, setAct] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  const shown = useMemo(() => {
    if (onQuery || !q) return options.slice(0, 200);
    const words = fold(q).split(' ');
    return options.filter((o) => words.every((w) => fold(`${o.label} ${o.hint ?? ''}`).includes(w))).slice(0, 200);
  }, [options, q, onQuery]);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [act]);

  const pick = (o: Option) => {
    onPick(o.id);
    setQ(null);
    setOpen(false);
  };

  return (
    <div className={`sh-combo${icon ? ' has-icon' : ''}`}>
      <label htmlFor={id}>
        {label}
        {hint && <small> {hint}</small>}
      </label>
      <span className="sh-combo-box">
        {icon && <WsIcon name={icon} />}
        <input
          id={id}
          role="combobox"
          aria-expanded={open && !disabled}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[act] ? `${id}-${act}` : undefined}
          autoComplete="off"
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          value={q ?? value}
          onFocus={(e) => (setOpen(true), e.target.select())}
          onClick={() => setOpen(true)}
          onBlur={() => setTimeout(() => (setOpen(false), setQ(null)), 120)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setAct(0);
            onQuery?.(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') e.preventDefault(), setOpen(true), setAct((a) => Math.min(a + 1, shown.length - 1));
            else if (e.key === 'ArrowUp') e.preventDefault(), setAct((a) => Math.max(a - 1, 0));
            else if (e.key === 'Enter' && open && shown[act]) e.preventDefault(), pick(shown[act]!);
            else if (e.key === 'Escape' && open) e.stopPropagation(), e.preventDefault(), setOpen(false), setQ(null);
          }}
        />
        <span className="sh-combo-caret" aria-hidden="true">
          ▾
        </span>
      </span>
      {open && !disabled && (
        <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} className="sh-combo-list">
          {loading ? (
            <li className="sh-combo-empty">Loading…</li>
          ) : shown.length ? (
            shown.map((o, n) => (
              <li
                key={o.id}
                id={`${id}-${n}`}
                role="option"
                aria-selected={n === act}
                onMouseEnter={() => setAct(n)}
                onMouseDown={(e) => (e.preventDefault(), pick(o))}
              >
                <span>{o.label}</span>
                {o.hint && <small>{o.hint}</small>}
              </li>
            ))
          ) : (
            <li className="sh-combo-empty">{q || onQuery ? empty : 'Nothing to pick yet'}</li>
          )}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

/** Lists are cached per session: they never change while the page is open. */
const cache = new Map<string, Promise<unknown>>();
function useList<T>(key: string | null, load: () => Promise<T[]>): { list: T[]; loading: boolean } {
  const [state, setState] = useState<{ key: string | null; list: T[] }>({ key: null, list: [] });
  useEffect(() => {
    if (!key) return;
    let live = true;
    if (!cache.has(key)) cache.set(key, load().catch((e) => (cache.delete(key), Promise.reject(e))));
    (cache.get(key) as Promise<T[]>).then(
      (list) => live && setState({ key, list }),
      () => live && setState({ key, list: [] }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { list: key && state.key === key ? state.list : [], loading: !!key && state.key !== key };
}

const hitLine = (h: GeoHit) => `${h.village.name}, ${h.district.name}, ${cityName(h.city)}, ${h.province.name}`;

/** The shipping address part of checkout. */
export function AddressForm({ value, onChange }: { value: AddressDraft; onChange: (a: AddressDraft) => void }) {
  const { api } = useSession();
  const a = value;
  const set = (patch: Partial<AddressDraft>) => onChange({ ...a, ...patch });
  const indo = a.country === 'ID';

  const provinces = useList(indo ? 'p' : null, () => api.geo.provinces());
  const cities = useList(indo && a.province ? `c${a.province.id}` : null, () => api.geo.cities(a.province!.id));
  const districts = useList(indo && a.city ? `d${a.city.id}` : null, () => api.geo.districts(a.city!.id));
  const villages = useList(indo && a.district ? `v${a.district.id}` : null, () => api.geo.villages(a.district!.id));

  // Area search: any village, district or postal code in Indonesia.
  const [hits, setHits] = useState<GeoHit[]>([]);
  const [searching, setSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const query = (q: string) => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) return setHits([]), setSearching(false);
    setSearching(true);
    timer.current = setTimeout(() => {
      api.geo
        .search(q)
        .then(setHits, () => setHits([]))
        .finally(() => setSearching(false));
    }, 200);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const useHit = (h: GeoHit) => set({ province: h.province, city: h.city, district: h.district, village: h.village, postal: h.village.postal });

  // Postal codes of the chosen district, each with the villages that use it.
  const postals = useMemo(() => {
    const by = new Map<string, string[]>();
    for (const v of villages.list) by.set(v.postal, [...(by.get(v.postal) ?? []), v.name]);
    return [...by].sort(([x], [y]) => x.localeCompare(y)).map(([code, names]) => ({ id: code, label: code, hint: names.join(', ') }));
  }, [villages.list]);
  const villageOptions = villages.list
    .filter((v) => !a.postal || a.village || v.postal === a.postal)
    .map((v) => ({ id: v.id, label: v.name, hint: v.postal }));

  const pickPostal = (code: string) => {
    const only = villages.list.filter((v) => v.postal === code);
    set({ postal: code, village: only.length === 1 ? only[0]! : a.village?.postal === code ? a.village : null });
  };

  const done = indo && a.village && a.postal === a.village.postal;

  return (
    <fieldset className="sh-addr">
      <legend>
        <WsIcon name="pin" /> Shipping address
      </legend>

      <Combo
        label="Country"
        value={countryName(a.country)}
        options={countryList()}
        onPick={(id) => onChange({ ...emptyAddress(), street: a.street, detail: a.detail, country: id })}
        required
      />

      {indo && (
        <>
          <Combo
            label="Find your area"
            hint="(kelurahan, kecamatan or postal code)"
            icon="pin"
            value=""
            placeholder="e.g. Dago Coblong, or 40135"
            options={hits.map((h) => ({ id: h.village.id, label: hitLine(h), hint: h.village.postal }))}
            onQuery={query}
            loading={searching}
            empty="No area matches. Pick it from the lists below."
            onPick={(id) => useHit(hits.find((h) => h.village.id === id)!)}
          />
          <div className="sh-addr-grid">
            <Combo
              label="Province"
              value={a.province?.name ?? ''}
              placeholder="Pick a province"
              options={provinces.list.map((p) => ({ id: p.id, label: p.name }))}
              loading={provinces.loading}
              required
              onPick={(id) => id !== a.province?.id && set({ province: provinces.list.find((p) => p.id === id)!, city: null, district: null, village: null, postal: '' })}
            />
            <Combo
              label="City / Regency"
              value={a.city ? cityName(a.city) : ''}
              placeholder={a.province ? 'Pick a city or regency' : 'Pick a province first'}
              disabled={!a.province}
              options={cities.list.map((c) => ({ id: c.id, label: cityName(c) }))}
              loading={cities.loading}
              required
              onPick={(id) => id !== a.city?.id && set({ city: cities.list.find((c) => c.id === id)!, district: null, village: null, postal: '' })}
            />
            <Combo
              label="District (kecamatan)"
              value={a.district?.name ?? ''}
              placeholder={a.city ? 'Pick a district' : 'Pick a city first'}
              disabled={!a.city}
              options={districts.list.map((d) => ({ id: d.id, label: d.name }))}
              loading={districts.loading}
              required
              onPick={(id) => id !== a.district?.id && set({ district: districts.list.find((d) => d.id === id)!, village: null, postal: '' })}
            />
            <Combo
              label="Village (kelurahan / desa)"
              value={a.village?.name ?? ''}
              placeholder={a.district ? 'Pick a village' : 'Pick a district first'}
              disabled={!a.district}
              options={villageOptions}
              loading={villages.loading}
              required
              onPick={(id) => {
                const v = villages.list.find((x) => x.id === id)!;
                set({ village: v, postal: v.postal });
              }}
            />
            <Combo
              label="Postal code"
              value={a.postal}
              placeholder={a.district ? 'Pick a postal code' : 'Pick a district first'}
              disabled={!a.district}
              options={postals}
              loading={villages.loading}
              required
              onPick={pickPostal}
            />
            <p className={`sh-postal${done ? ' is-ok' : ''}`} role="status">
              {done ? (
                <>
                  <WsIcon name="check" /> {a.postal} is the postal code for {a.village!.name}, {a.district!.name}
                </>
              ) : a.postal ? (
                `${a.postal} covers several villages: pick yours.`
              ) : a.district ? (
                'Picking your village fills in the postal code.'
              ) : (
                'Search your area above, or pick from the lists.'
              )}
            </p>
          </div>
        </>
      )}

      {!indo && (
        <div className="sh-addr-grid">
          <label className="sh-field">
            State / Province
            <input value={a.region} maxLength={100} autoComplete="address-level1" onChange={(e) => set({ region: e.target.value })} />
          </label>
          <label className="sh-field">
            City
            <input required value={a.cityText} maxLength={100} autoComplete="address-level2" onChange={(e) => set({ cityText: e.target.value })} />
          </label>
          <label className="sh-field">
            <span>
              District / Area <small className="ws-muted">(optional)</small>
            </span>
            <input value={a.districtText} maxLength={100} autoComplete="address-level3" onChange={(e) => set({ districtText: e.target.value })} />
          </label>
          <label className="sh-field">
            Postal code
            <input required value={a.postal} minLength={3} maxLength={12} autoComplete="postal-code" onChange={(e) => set({ postal: e.target.value })} />
          </label>
        </div>
      )}

      <label className="sh-field">
        Street, building, house number
        <input required value={a.street} minLength={3} maxLength={200} autoComplete="address-line1" placeholder="Jl. Ir. H. Juanda No. 100" onChange={(e) => set({ street: e.target.value })} />
      </label>
      <label className="sh-field">
        <span>
          Address details <small className="ws-muted">(optional: RT/RW, block, unit, landmark)</small>
        </span>
        <input value={a.detail} maxLength={200} autoComplete="address-line2" placeholder="RT 02/RW 05, blue gate next to the mosque" onChange={(e) => set({ detail: e.target.value })} />
      </label>
    </fieldset>
  );
}
