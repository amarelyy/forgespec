import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import { buildSpecs, effectiveSpecs } from '../src/modules/components/specs';
import { createProvider } from '../src/modules/distributor/create';
import { DigiKeyProvider, DkProduct, toPart } from '../src/modules/distributor/digikey';
import { testApp } from './helpers';

// Fake DigiKey replies: field names follow DigiKey's published Product Information V4 spec, values are made up.
const param = (ParameterText: string, ValueText: string) => ({ ParameterText, ValueText });
const regulator: DkProduct = {
  ManufacturerProductNumber: 'L7805CV',
  Manufacturer: { Name: 'STMicroelectronics' },
  Description: { ProductDescription: 'IC REG LINEAR 5V 1.5A TO220AB', DetailedDescription: 'Linear voltage regulator' },
  UnitPrice: 0.62,
  QuantityAvailable: 41000,
  DatasheetUrl: '//example.com/l78.pdf',
  ProductStatus: { Status: 'Active' },
  Category: { Name: 'Integrated Circuits (ICs)', ChildCategories: [{ Name: 'Power Management (PMIC)' }] },
  Parameters: [
    param('Voltage - Input (Max)', '35V'),
    param('Voltage - Output (Min/Fixed)', '5V'),
    param('Voltage - Output (Max)', '-'),
    param('Current - Output', '1.5A'),
    param('Operating Temperature', '0°C ~ 125°C (TJ)'),
    param('Supplier Device Package', 'TO-220'),
  ],
};

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function fakeDigiKey(search: unknown, status = 200) {
  const fetch = vi.fn(async (url: string, _init: RequestInit) => (url.endsWith('/oauth2/token') ? reply({ access_token: 'tok', expires_in: 599 }) : reply(search, status)));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('DigiKey translation', () => {
  it('maps a product to a ForgeSpec part', () => {
    expect(toPart(regulator)).toMatchObject({
      mpn: 'L7805CV',
      manufacturer: 'STMicroelectronics',
      category: 'power',
      package_type: 'TO-220',
      datasheet_url: 'https://example.com/l78.pdf',
      lifecycle_status: 'active',
      stock: 41000,
      price: 0.62,
    });
  });

  it('reads a lone maximum input voltage as a maximum only', () => {
    expect(effectiveSpecs(buildSpecs(toPart(regulator).raw_specs))).toEqual({
      voltage_max: 35,
      output_voltage: 5,
      output_current_max: 1.5,
      temp_min_c: 0,
      temp_max_c: 125,
    });
  });

  it('reads input and supply ranges, metric sizes and clock speed', () => {
    const buck = toPart({ ...regulator, Parameters: [param('Voltage - Input (Min)', '4.5V'), param('Voltage - Input (Max)', '40V')] });
    expect(effectiveSpecs(buildSpecs(buck.raw_specs))).toEqual({ voltage_min: 4.5, voltage_max: 40 });

    const mcu = toPart({
      ...regulator,
      Parameters: [param('Voltage - Supply (Vcc/Vdd)', '1.8V ~ 5.5V'), param('Speed', '20MHz'), param('Size / Dimension', '0.984" L x 0.709" W (25.00mm x 18.00mm)'), param('Height - Seated (Max)', '0.126" (3.20mm)')],
    });
    expect(effectiveSpecs(buildSpecs(mcu.raw_specs))).toEqual({ voltage_min: 1.8, voltage_max: 5.5, frequency: 20e6, length_mm: 25, width_mm: 18, height_mm: 3.2 });
  });

  it('does not use values that would mislead a check', () => {
    const part = toPart({
      ...regulator,
      Parameters: [
        param('Voltage - Output (Min/Fixed)', '1.25V'),
        param('Voltage - Output (Max)', '37V'),
        param('Operating Temperature', '150°C (TJ)'),
        param('Current - Supply', '5mA (Typ)'),
        param('Current - Output High, Low', '20mA, 20mA'),
        param('Frequency Tolerance', '±10ppm'),
      ],
    });
    expect(effectiveSpecs(buildSpecs(part.raw_specs))).not.toMatchObject({ output_voltage: expect.anything() });
    for (const key of ['output_voltage', 'temp_min_c', 'temp_max_c', 'current_max', 'output_current_max', 'frequency']) {
      expect(buildSpecs(part.raw_specs)).not.toHaveProperty(key);
    }
  });

  it('flags parts that are going away', () => {
    expect(toPart({ ...regulator, ProductStatus: { Status: 'Obsolete' } }).lifecycle_status).toBe('obsolete');
    expect(toPart({ ...regulator, ProductStatus: { Status: 'Not For New Designs' } }).lifecycle_status).toBe('nrnd');
    expect(toPart({ ...regulator, ProductStatus: { Status: 'Last Time Buy' } }).lifecycle_status).toBe('last_time_buy');
    expect(toPart({ ...regulator, EndOfLife: true }).lifecycle_status).toBe('eol');
  });
});

describe('DigiKey provider', () => {
  it('gets one token, sends the search and drops repeated hits', async () => {
    const fetch = fakeDigiKey({ ExactMatches: [regulator], Products: [regulator, { ...regulator, ManufacturerProductNumber: 'L7805ABV' }] });
    const provider = new DigiKeyProvider('id-1', 'secret-1');

    expect((await provider.search('L7805', 10)).map((p) => p.mpn)).toEqual(['L7805CV', 'L7805ABV']);
    await provider.search('L7805', 10);

    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/oauth2/token'))).toHaveLength(1);
    expect(String(fetch.mock.calls[0]![1].body)).toBe('grant_type=client_credentials&client_id=id-1&client_secret=secret-1');
    const [url, init] = fetch.mock.calls[1]!;
    expect(url).toBe('https://api.digikey.com/products/v4/search/keyword');
    expect(init.headers).toMatchObject({ authorization: 'Bearer tok', 'X-DIGIKEY-Client-Id': 'id-1' });
    expect(JSON.parse(String(init.body))).toEqual({ Keywords: 'L7805', Limit: 10, Offset: 0 });
  });

  it('saves results through the API, and reports a DigiKey failure without leaking details', async () => {
    const { ctx, signup, as } = await testApp();
    const { DistributorAdapter } = await import('../src/modules/distributor/adapter');
    ctx.distributor = new DistributorAdapter(ctx.db, new DigiKeyProvider('id-1', 'secret-1'));
    const user = as((await signup()).token);

    fakeDigiKey({ Products: [regulator] });
    const ok = await user.get('/components/search?q=L7805CV');
    expect(ok.status).toBe(200);
    expect(ok.body.provider).toBe('digikey');
    expect(ok.body.results[0]).toMatchObject({ mpn: 'L7805CV', manufacturer: 'STMicroelectronics', source: 'api' });

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fakeDigiKey({ detail: 'quota' }, 429);
    const failed = await user.get('/components/search?q=other-part');
    expect(failed.body.warnings).toEqual(['Distributor lookup failed, you can still create a custom part']);
    expect(JSON.stringify(failed.body)).not.toContain('quota');
  });

  it('keeps distributor hits whose name does not contain the search words', async () => {
    const { ctx, signup, as } = await testApp();
    const { DistributorAdapter } = await import('../src/modules/distributor/adapter');
    ctx.distributor = new DistributorAdapter(ctx.db, new DigiKeyProvider('id-1', 'secret-1'));
    const user = as((await signup()).token);

    // DigiKey's short name is "IC REG LINEAR 5V 1.5A TO220AB": it never contains the words "linear regulator" in a row.
    fakeDigiKey({ Products: [regulator] });
    const res = await user.get('/components/search?q=linear%20regulator');
    expect(res.body.results.map((c: { mpn: string }) => c.mpn)).toContain('L7805CV');
  });

  it('reports the catalogue size from the category counts, asking DigiKey once a day', async () => {
    const { ctx, api } = await testApp();
    const { DistributorAdapter } = await import('../src/modules/distributor/adapter');
    ctx.distributor = new DistributorAdapter(ctx.db, new DigiKeyProvider('id-1', 'secret-1'));

    const fetch = fakeDigiKey({ Categories: [{ ProductCount: 1_200_000 }, { ProductCount: 850_000 }, {}] });
    expect((await api.get('/api/v1/components/catalog-size')).body).toEqual({ total: 2_050_000, source: 'digikey' });
    await api.get('/api/v1/components/catalog-size');
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/search/categories'))).toHaveLength(1);
  });

  it('falls back to the saved parts when the distributor cannot count', async () => {
    const { api } = await testApp(); // mock distributor: no catalogue size
    const res = await api.get('/api/v1/components/catalog-size');
    expect(res.body.source).toBe('library');
    expect(typeof res.body.total).toBe('number');
  });

  it('is only chosen when both keys are set', () => {
    const base = loadConfig().distributor;
    expect(() => createProvider({ ...base, provider: 'digikey', digikeyClientId: undefined, digikeyClientSecret: undefined })).toThrow('DIGIKEY_CLIENT_ID');
    expect(createProvider({ ...base, provider: 'digikey', digikeyClientId: 'a', digikeyClientSecret: 'b' }).name).toBe('digikey');
  });
});
