import { describe, expect, it } from 'vitest';
import { checkCart, quickFix, type Cart } from '../../frontend/src/shop/checks';
import { KITS, partById } from '../src/modules/shop/catalog';

const kit = (id: string) => KITS.find((k) => k.id === id)!;
const cartOf = (id: string, pkg: string, swap: Record<string, string | null> = {}): Cart => {
  const k = kit(id);
  const picks = { ...k.packages.find((p) => p.id === pkg)!.picks, ...swap };
  return Object.fromEntries(k.slots.map((s) => [s.id, picks[s.id] ? { part: partById.get(picks[s.id]!)!, qty: s.qty } : undefined]));
};
import { testApp } from './helpers';

const contact = { name: 'Rina', phone: '081234567', address: 'Jl. Merdeka 1, Bandung' };

describe('shop', () => {
  it('every package only picks parts sold in its slot', () => {
    for (const kit of KITS)
      for (const pk of kit.packages)
        for (const slot of kit.slots) {
          const pick = pk.picks[slot.id];
          expect(pick === null || pick === undefined || slot.options.includes(pick), `${kit.id}/${pk.id}/${slot.id}`).toBe(true);
          for (const o of slot.options) expect(partById.has(o), o).toBe(true);
        }
  });

  it('every package works out of the box: no errors, no warnings', () => {
    for (const k of KITS) for (const pk of k.packages) expect(checkCart(k, cartOf(k.id, pk.id)).issues.map((i) => i.id), `${k.id}/${pk.id}`).toEqual([]);
  });

  it('a faster motor on the small battery is flagged, and the fix is a bigger battery', () => {
    const cart = cartOf('mini-drone', 'forgespec', { motor: 'mot-2004' });
    const { issues } = checkCart(kit('mini-drone'), cart);
    const weak = issues.find((i) => i.id === 'drone-battery-current')!;
    expect(weak.severity).toBe('error');
    expect(weak.detail).toContain('96 A');
    const fix = quickFix(kit('mini-drone'), partById, cart, weak)!;
    expect(fix.changes).toHaveLength(1);
    expect(fix.changes[0]!.slot).toBe('battery');
    const after = checkCart(kit('mini-drone'), { ...cart, battery: { part: fix.changes[0]!.part!, qty: 1 } });
    expect(after.issues.some((i) => i.id === 'drone-battery-current')).toBe(false);
  });

  it('line follower and weather station rules', () => {
    const lf = (swap: Record<string, string | null>, pkg = 'classic') => checkCart(kit('line-follower'), cartOf('line-follower', pkg, swap)).issues.map((i) => i.id);
    expect(lf({ obstacle: 'obs-lidar' })).toContain('lf-uart');
    expect(lf({ battery: 'bat-4xaa' })).toContain('lf-mcu-vin');
    expect(lf({ motor: 'mot-jga25' })).toEqual(expect.arrayContaining(['lf-motor-slow']));
    expect(lf({ sensor: 'sen-ir5' }, 'colour')).toContain('lf-logic-sensor');
    expect(lf({ battery: 'bat-3s-1000' }, 'colour')).toContain('lf-driver-voltage');
    const ws = (swap: Record<string, string | null>, pkg = 'air') => checkCart(kit('weather-station'), cartOf('weather-station', pkg, swap)).issues.map((i) => i.id);
    expect(ws({ power: 'ws-solar1' })).toContain('ws-solar-budget');
    expect(ws({ charger: null })).toContain('ws-charger');
    expect(ws({ boost: null })).toContain('ws-air-5v');
    expect(ws({ mcu: 'fs-ws-board' })).toContain('ws-charger-twice');
    const twice = checkCart(kit('weather-station'), cartOf('weather-station', 'air', { mcu: 'fs-ws-board' }));
    expect(quickFix(kit('weather-station'), partById, cartOf('weather-station', 'air', { mcu: 'fs-ws-board' }), twice.issues.find((i) => i.id === 'ws-charger-twice')!)!.changes).toEqual([{ slot: 'charger', part: null }]);
  });

  it('lists kits, shows one with its parts, and needs a login', async () => {
    const { api, signup, as } = await testApp();
    expect((await api.get('/api/v1/shop/kits')).status).toBe(401);
    const u = await signup();
    const list = await as(u.token).get('/shop/kits');
    expect(list.status).toBe(200);
    expect(list.body.kits.map((k: { id: string }) => k.id)).toEqual(['mini-drone', 'line-follower', 'weather-station']);
    expect(list.body.kits[0].from_price).toBeGreaterThan(0);
    const kit = await as(u.token).get('/shop/kits/mini-drone');
    expect(kit.body.kit.packages).toHaveLength(3);
    expect(kit.body.parts.some((p: { id: string }) => p.id === 'mot-2207')).toBe(true);
    expect((await as(u.token).get('/shop/kits/nope')).status).toBe(404);
  });

  it('prices orders from the catalogue, not the client, and keeps them per user', async () => {
    const { signup, as } = await testApp();
    const a = await signup('A');
    const b = await signup('B');
    const res = await as(a.token)
      .post('/shop/orders')
      .send({
        kit_id: 'mini-drone',
        package_id: 'forgespec',
        lines: [
          { slot: 'motor', part_id: 'mot-2207', qty: 4, price: 1 },
          { slot: 'battery', part_id: 'bat-3s-650', qty: 1 },
        ],
        contact,
        acknowledged: ['Battery too weak for the motors'],
      });
    expect(res.status).toBe(201);
    expect(res.body.order.subtotal).toBe(260_000 * 4 + 145_000);
    expect(res.body.order.total).toBe(res.body.order.subtotal + 25_000);
    expect(res.body.order.number).toBe(1001);
    expect(res.body.order.acknowledged).toEqual(['Battery too weak for the motors']);
    expect((await as(a.token).get('/shop/orders')).body.orders).toHaveLength(1);
    expect((await as(b.token).get('/shop/orders')).body.orders).toHaveLength(0);
  });

  it('refuses parts from another slot or kit, and empty carts', async () => {
    const { signup, as } = await testApp();
    const u = await signup();
    const bad = (body: object) => as(u.token).post('/shop/orders').send({ kit_id: 'mini-drone', contact, ...body });
    expect((await bad({ lines: [{ slot: 'motor', part_id: 'bat-4s-650', qty: 4 }] })).status).toBe(422);
    expect((await bad({ lines: [{ slot: 'motor', part_id: 'mot-n20-300', qty: 2 }] })).status).toBe(422);
    expect((await bad({ lines: [{ slot: 'motor', part_id: 'mot-1404', qty: 4 }, { slot: 'motor', part_id: 'mot-1505', qty: 4 }] })).status).toBe(422);
    expect((await bad({ lines: [] })).status).toBe(422);
    expect((await bad({ kit_id: 'nope', lines: [{ slot: 'motor', part_id: 'mot-1404', qty: 4 }] })).status).toBe(422);
  });
});
