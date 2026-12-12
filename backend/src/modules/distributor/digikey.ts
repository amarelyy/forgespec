import { isStandardSpecName } from '../components/specs';
import { DistributorPart, DistributorProvider } from './provider';

const TOKEN_URL = 'https://api.digikey.com/v1/oauth2/token';
const SEARCH_URL = 'https://api.digikey.com/products/v4/search/keyword';
const CATEGORIES_URL = 'https://api.digikey.com/products/v4/search/categories';

/** The parts of DigiKey's Product Information V4 `KeywordResponse` that we read. */
interface DkCategory {
  Name?: string;
  ChildCategories?: DkCategory[];
}
interface DkParameter {
  ParameterText?: string;
  ValueText?: string;
}
export interface DkProduct {
  ManufacturerProductNumber?: string;
  Manufacturer?: { Name?: string };
  Description?: { ProductDescription?: string; DetailedDescription?: string };
  UnitPrice?: number;
  QuantityAvailable?: number;
  DatasheetUrl?: string;
  ProductStatus?: { Status?: string };
  Discontinued?: boolean;
  EndOfLife?: boolean;
  Category?: DkCategory;
  Parameters?: DkParameter[];
}

/**
 * DigiKey Product Information V4 provider, using the OAuth 2.0 two-legged (client credentials) flow:
 * only this server talks to DigiKey, no user ever logs in there.
 */
export class DigiKeyProvider implements DistributorProvider {
  readonly name = 'digikey';
  private token?: { value: string; expiresAt: number };

  constructor(private clientId: string, private clientSecret: string, private timeoutMs = 8000) {}

  private async fetchJson(url: string, init: RequestInit) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      // DigiKey explains refusals (bad key, app not subscribed, quota) in the body; keep it for the server log.
      if (!res.ok) throw new Error(`DigiKey responded ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
      return (await res.json()) as any;
    } finally {
      clearTimeout(timer);
    }
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value;
    const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: this.clientId, client_secret: this.clientSecret });
    const data = await this.fetchJson(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    this.token = { value: data.access_token, expiresAt: Date.now() + Number(data.expires_in ?? 600) * 1000 };
    return this.token.value;
  }

  private headers(token: string) {
    return {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'X-DIGIKEY-Client-Id': this.clientId,
      'X-DIGIKEY-Locale-Site': 'US',
      'X-DIGIKEY-Locale-Language': 'en',
      'X-DIGIKEY-Locale-Currency': 'USD',
    };
  }

  /** Every top-level category reports how many products it holds; their sum is DigiKey's whole catalogue. */
  async catalogSize(): Promise<number> {
    const data = await this.fetchJson(CATEGORIES_URL, { method: 'GET', headers: this.headers(await this.getToken()) });
    const categories = (data.Categories ?? []) as { ProductCount?: number }[];
    return categories.reduce((sum, c) => sum + (Number(c.ProductCount) || 0), 0);
  }

  async search(query: string, limit: number): Promise<DistributorPart[]> {
    const token = await this.getToken();
    const data = await this.fetchJson(SEARCH_URL, {
      method: 'POST',
      headers: this.headers(token),
      body: JSON.stringify({ Keywords: query.slice(0, 250), Limit: Math.min(Math.max(limit, 1), 50), Offset: 0 }),
    });
    // Exact part-number hits come back separately and may be repeated in the general list.
    const seen = new Set<string>();
    const parts: DistributorPart[] = [];
    for (const product of [...(data.ExactMatches ?? []), ...(data.Products ?? [])] as DkProduct[]) {
      if (!product.ManufacturerProductNumber) continue;
      const key = `${product.ManufacturerProductNumber}|${product.Manufacturer?.Name ?? ''}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      parts.push(toPart(product));
    }
    return parts.slice(0, limit);
  }
}

export function toPart(p: DkProduct): DistributorPart {
  const mpn = p.ManufacturerProductNumber!;
  const params = new Map<string, string>();
  for (const { ParameterText, ValueText } of p.Parameters ?? []) {
    const value = ValueText?.trim();
    if (ParameterText && value && value !== '-') params.set(ParameterText.trim(), value);
  }
  const short = p.Description?.ProductDescription ?? '';
  return {
    mpn,
    manufacturer: p.Manufacturer?.Name ?? '',
    name: short ? `${mpn} ${short}`.slice(0, 120) : mpn,
    category: mapCategory(p.Category),
    description: p.Description?.DetailedDescription || short,
    package_type: params.get('Supplier Device Package') ?? params.get('Package / Case') ?? '',
    datasheet_url: webUrl(p.DatasheetUrl),
    lifecycle_status: lifecycle(p),
    stock: typeof p.QuantityAvailable === 'number' ? p.QuantityAvailable : null,
    price: p.UnitPrice && p.UnitPrice > 0 ? p.UnitPrice : null,
    raw_specs: translateSpecs(params),
  };
}

/** "3V ~ 3.6V (TA)" -> "3V ~ 3.6V" */
const withoutNotes = (v: string) => v.replace(/\s*\([^()]*\)/g, '').trim();
/** "0.25W, 1/4W" -> "0.25W": the first of several ways DigiKey writes the same field. */
const first = (v: string) => withoutNotes(v).split(',')[0]!.trim();
/** DigiKey writes sizes in inches with metric in brackets: `0.180" (4.57mm)` -> "4.57mm". */
const metric = (v: string) => /\(([^()]*mm[^()]*)\)/.exec(v)?.[1]?.trim();

/**
 * Rename DigiKey's parameter names to the ones ForgeSpec's spec reader understands. A value that would be read
 * wrongly is left under a name the reader does not recognise, so it is shown but never used by a check.
 */
export function translateSpecs(params: Map<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const keep = (name: string, value: string) => {
    out[isStandardSpecName(name) ? `Other ${name}` : name] = value;
  };
  const adjustable = params.has('Voltage - Output (Max)');
  const inputMin = params.get('Voltage - Input (Min)');
  const inputMax = params.get('Voltage - Input (Max)');
  if (inputMin && inputMax) out['Input Voltage'] = `${withoutNotes(inputMin)} ~ ${withoutNotes(inputMax)}`;
  else if (inputMax) out['Max Input Voltage'] = withoutNotes(inputMax);
  else if (inputMin) out['Min Input Voltage'] = withoutNotes(inputMin);

  for (const [name, value] of params) {
    switch (name) {
      case 'Voltage - Input (Min)':
      case 'Voltage - Input (Max)':
      case 'Supplier Device Package':
      case 'Package / Case':
        break;
      case 'Voltage - Supply':
      case 'Voltage - Supply (Vcc/Vdd)':
      case 'Voltage - Supply, Single/Dual (±)':
        out['Supply Voltage'] = first(value);
        break;
      case 'Voltage - Output (Min/Fixed)':
        // An adjustable regulator has no single output voltage.
        if (adjustable) keep('Adjustable Output (Min)', value);
        else out['Output Voltage'] = withoutNotes(value);
        break;
      case 'Voltage - Output (Max)':
        keep('Adjustable Output (Max)', value);
        break;
      case 'Current - Output':
        out['Output Current'] = withoutNotes(value);
        break;
      case 'Current - Supply':
      case 'Current - Supply (Max)':
        if (/typ/i.test(value)) keep('Typical Supply Current', value);
        else out['Supply Current'] = first(value);
        break;
      case 'Operating Temperature':
        // A lone "150°C" is only a limit, not a range.
        if (value.includes('~')) out['Operating Temperature'] = withoutNotes(value);
        else keep('Temperature Limit', value);
        break;
      case 'Speed':
        if (/Hz/i.test(value)) out['Frequency'] = first(value);
        else keep(name, value);
        break;
      case 'Power - Max':
      case 'Power (Watts)':
        out['Power'] = first(value);
        break;
      case 'Size / Dimension': {
        const mm = metric(value);
        if (mm && /x/i.test(mm) && !/dia/i.test(value)) out['Size'] = `${mm.replace(/\s*mm/gi, '')} mm`;
        else keep(name, value);
        break;
      }
      case 'Height':
      case 'Height - Seated (Max)': {
        const mm = metric(value);
        if (mm) out['Height'] = mm;
        else keep(name, value);
        break;
      }
      default:
        keep(name, value);
    }
  }
  return out;
}

function lifecycle(p: DkProduct): string {
  const status = (p.ProductStatus?.Status ?? '').toLowerCase();
  if (/obsolete/.test(status)) return 'obsolete';
  if (p.EndOfLife) return 'eol';
  if (p.Discontinued || /discontinued/.test(status)) return 'discontinued';
  if (/last time buy/.test(status)) return 'last_time_buy';
  if (/not for new/.test(status)) return 'nrnd';
  return status === 'active' ? 'active' : 'unknown';
}

/** DigiKey nests categories from general to specific; collapse the whole path into the ones rules care about. */
function mapCategory(category?: DkCategory): string {
  const names: string[] = [];
  const walk = (c?: DkCategory) => {
    if (!c) return;
    if (c.Name) names.push(c.Name);
    c.ChildCategories?.forEach(walk);
  };
  walk(category);
  const n = names.join(' / ').toLowerCase();
  if (/microcontroller|microprocessor/.test(n)) return 'mcu';
  if (/sensor|transducer/.test(n)) return 'sensor';
  if (/regulator|pmic|power management|power suppl|dc dc converter|ac dc converter/.test(n)) return 'power';
  if (/motor|actuator|solenoid|relay/.test(n)) return 'actuator';
  if (/display|\bleds?\b|optoelectronic/.test(n)) return 'display';
  if (/connector|header/.test(n)) return 'connector';
  if (/resistor|capacitor|inductor/.test(n)) return 'passive';
  return 'ic';
}

/** Some DigiKey links come without a scheme ("//mm.digikey.com/..."). */
function webUrl(url?: string): string {
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  return /^https?:\/\//i.test(url) ? url : '';
}
