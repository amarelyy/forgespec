import { describe, expect, it } from 'vitest';
import { search } from '../src/modules/geo/places';
import { track } from '../src/modules/shop/tracking';
import { testApp } from './helpers';

const lines = [{ slot: 'motor', part_id: 'mot-1404', qty: 4 }];

describe('regions and postal codes', () => {
  it('walks province → city → district → village, each village with its postal code', async () => {
    const { api } = await testApp();
    const provinces = (await api.get('/api/v1/geo/provinces')).body.provinces as { id: string; name: string }[];
    expect(provinces).toHaveLength(38);
    const jabar = provinces.find((p) => p.name === 'Jawa Barat')!;
    const cities = (await api.get(`/api/v1/geo/provinces/${jabar.id}/cities`)).body.cities as { id: string; kind: string; name: string }[];
    const bandung = cities.find((c) => c.kind === 'Kota' && c.name === 'Bandung')!;
    expect(cities.some((c) => c.kind === 'Kabupaten' && c.name === 'Bandung')).toBe(true);
    const districts = (await api.get(`/api/v1/geo/cities/${bandung.id}/districts`)).body.districts as { id: string; name: string }[];
    const coblong = districts.find((d) => d.name === 'Coblong')!;
    const villages = (await api.get(`/api/v1/geo/districts/${coblong.id}/villages`)).body.villages as { name: string; postal: string }[];
    expect(villages.find((v) => v.name === 'Dago')?.postal).toBe('40135');
    expect((await api.get('/api/v1/geo/cities/99.99/districts')).status).toBe(404);
  });

  it('searches by name or postal code', async () => {
    const top = search('dago coblong')[0]!;
    expect([top.village.name, top.district.name, top.city.name, top.village.postal]).toEqual(['Dago', 'Coblong', 'Bandung', '40135']);
    expect(search('40135').every((h) => h.village.postal === '40135')).toBe(true);
    expect(search('40135').length).toBeGreaterThan(0);
    const { api } = await testApp();
    expect((await api.get('/api/v1/geo/search').query({ q: 'x' })).body.results).toEqual([]);
  });
});

describe('order address and tracking', () => {
  const dago = () => search('dago coblong')[0]!;
  const place = (over: object = {}) => ({ country: 'ID', street: 'Jl. Ir. H. Juanda 100', detail: 'RT 02/RW 05', village_id: dago().village.id, postal_code: '40135', ...over });

  it('pins an Indonesian address to its village and refuses the wrong postal code', async () => {
    const { signup, as } = await testApp();
    const u = await signup();
    const order = (p: object) => as(u.token).post('/shop/orders').send({ kit_id: 'mini-drone', lines, contact: { name: 'Rina', phone: '081234567', place: p } });

    const ok = await order(place({ city: 'made up' }));
    expect(ok.status).toBe(201);
    expect(ok.body.order.contact.place).toMatchObject({ village: 'Dago', district: 'Coblong', city: 'Kota Bandung', province: 'Jawa Barat' });
    expect(ok.body.order.contact.address).toBe('Jl. Ir. H. Juanda 100, RT 02/RW 05, Dago, Kec. Coblong, Kota Bandung, Jawa Barat 40135, Indonesia');

    const wrong = await order(place({ postal_code: '40111' }));
    expect(wrong.status).toBe(422);
    expect(wrong.body.error?.code ?? wrong.body.code).toBe('POSTAL_MISMATCH');
    expect((await order(place({ village_id: '99.99.99.9999' }))).status).toBe(422);
    expect((await order({ country: 'SG', street: '1 Raffles Place', postal_code: '048616', city: 'Singapore' })).body.order.contact.address).toBe('1 Raffles Place, Singapore 048616, Singapore');
    expect((await as(u.token).post('/shop/orders').send({ kit_id: 'mini-drone', lines, contact: { name: 'Rina', phone: '081234567' } })).status).toBe(422);
  });

  it('tracks a new order and shows it only to its owner', async () => {
    const { signup, as } = await testApp();
    const a = await signup('A');
    const b = await signup('B');
    const placed = (await as(a.token).post('/shop/orders').send({ kit_id: 'mini-drone', lines, contact: { name: 'Rina', phone: '081234567', place: place() } })).body.order;
    expect(placed.tracking.stage).toBe('placed');
    expect(placed.tracking.steps.map((s: { id: string }) => s.id)).toEqual(['placed', 'confirmed', 'packed', 'shipped', 'delivered']);
    const one = await as(a.token).get(`/shop/orders/${placed.id}`);
    expect(one.body.order.tracking.events[0].text).toBe('Order placed');
    expect((await as(b.token).get(`/shop/orders/${placed.id}`)).status).toBe(404);
  });

  it('moves through the stages over time; a written status wins', () => {
    const created_at = '2026-12-01T00:00:00Z';
    const t0 = Date.parse(created_at);
    const order = { id: 'ord_abc123', status: 'placed', created_at, contact: { name: 'Rina', place: { country: 'ID', village_id: dago().village.id, city: 'Kota Bandung', district: 'Coblong' } } };
    const at = (h: number) => track(order, t0 + h * 3_600_000);
    expect(at(0).stage).toBe('placed');
    expect(at(1).stage).toBe('confirmed');
    expect(at(5).stage).toBe('packed');
    const shipped = at(30);
    expect(shipped.stage).toBe('shipped');
    expect(shipped.resi).toMatch(/^JN/);
    expect(shipped.eta).not.toBeNull();
    expect(at(24 * 4).stage).toBe('delivered');
    expect(at(24 * 4).events[0]!.text).toContain('Delivered');
    expect(track({ ...order, status: 'cancelled' }, t0 + 99 * 3_600_000).stage).toBe('cancelled');
    expect(track({ ...order, status: 'shipped' }, t0).stage).toBe('shipped');
    expect(at(0).simulated).toBe(true);
  });
});
