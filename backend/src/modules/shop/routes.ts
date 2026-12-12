import { Router } from 'express';
import { z } from 'zod';
import { AppContext } from '../../context';
import { json, many, one } from '../../db/pool';
import { notFound, unprocessable } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse } from '../../lib/validate';
import { requireAuth, userId } from '../../middleware/auth';
import { placeOf } from '../geo/places';
import { fromPrice, KITS, listPrice, partById, SHIPPING } from './catalog';
import { track } from './tracking';

/** A structured address. In Indonesia it is pinned to a village, whose names and postal code the server fills in. */
const place = z.object({
  country: z.string().trim().length(2).toUpperCase(),
  street: z.string().trim().min(3).max(200),
  /** Block, RT/RW, landmark: whatever helps the courier. */
  detail: z.string().trim().max(200).optional(),
  village_id: z.string().trim().max(20).optional(),
  province: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  village: z.string().trim().max(100).optional(),
  postal_code: z.string().trim().min(3).max(12),
});
type PlaceInput = z.infer<typeof place>;

/** Checks an Indonesian address against the region list and writes the canonical names; formats every address as one line. */
function settle(p: PlaceInput) {
  if (p.country === 'ID') {
    const hit = p.village_id ? placeOf(p.village_id) : undefined;
    if (!hit) throw unprocessable('UNKNOWN_PLACE', 'Pick your kelurahan/desa from the list');
    if (hit.village.postal !== p.postal_code) throw unprocessable('POSTAL_MISMATCH', `The postal code for ${hit.village.name} is ${hit.village.postal}`);
    const out = {
      ...p,
      province: hit.province.name,
      city: `${hit.city.kind} ${hit.city.name}`,
      district: hit.district.name,
      village: hit.village.name,
    };
    const line = [p.street, p.detail, out.village, `Kec. ${out.district}`, out.city, `${out.province} ${p.postal_code}`, 'Indonesia'];
    return { place: out, address: line.filter(Boolean).join(', ') };
  }
  if (!p.city) throw unprocessable('UNKNOWN_PLACE', 'Enter your city');
  const country = new Intl.DisplayNames(['en'], { type: 'region' }).of(p.country) ?? p.country;
  const line = [p.street, p.detail, p.district, `${p.city} ${p.postal_code}`, p.province, country];
  return { place: p, address: line.filter(Boolean).join(', ') };
}

const orderBody = z.object({
  kit_id: z.string().min(1),
  package_id: z.string().min(1).nullable().optional(),
  lines: z
    .array(z.object({ slot: z.string().min(1), part_id: z.string().min(1), qty: z.number().int().min(1).max(20) }))
    .min(1)
    .max(40),
  contact: z
    .object({
      name: z.string().trim().min(1).max(100),
      phone: z.string().trim().min(6).max(30),
      /** Free-form address, used when no structured place is sent. */
      address: z.string().trim().min(5).max(500).optional(),
      place: place.optional(),
      note: z.string().trim().max(500).optional(),
    })
    .refine((c) => c.address || c.place, { message: 'An address is required', path: ['address'] }),
  /** Checks the buyer saw and chose to order anyway, kept with the order. */
  acknowledged: z.array(z.string().max(200)).max(20).default([]),
});

interface OrderRow {
  id: string;
  number: number;
  kit_id: string;
  package_id: string | null;
  lines: { slot: string; part_id: string; name: string; qty: number; price: number }[];
  contact: Parameters<typeof track>[0]['contact'] & Record<string, unknown>;
  subtotal: number;
  shipping: number;
  total: number;
  acknowledged: string[];
  status: string;
  created_at: string;
}

const withTracking = (row: OrderRow) => ({ ...row, tracking: track(row) });

/** The shop: kits anyone signed in can browse, and orders. Prices always come from the catalogue, never the client. */
export function shopRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.get('/shop/kits', requireAuth, (_req, res) => {
    res.json({
      kits: KITS.map((k) => {
        const from = fromPrice(k);
        return { id: k.id, name: k.name, tagline: k.tagline, tags: k.tags, from_price: from, list_price: listPrice(from), packages: k.packages.length, house: k.packages.some((p) => p.badge) };
      }),
    });
  });

  r.get('/shop/kits/:id', requireAuth, (req, res) => {
    const kit = KITS.find((k) => k.id === req.params.id);
    if (!kit) throw notFound('Kit not found');
    const ids = new Set(kit.slots.flatMap((s) => s.options));
    res.json({ kit, parts: [...ids].map((id) => partById.get(id)!), shipping: SHIPPING });
  });

  r.post('/shop/orders', requireAuth, async (req, res) => {
    const body = parse(orderBody, req.body);
    const kit = KITS.find((k) => k.id === body.kit_id);
    if (!kit) throw unprocessable('UNKNOWN_KIT', 'Unknown kit');
    const seen = new Set<string>();
    const lines = body.lines.map((l) => {
      const slot = kit.slots.find((s) => s.id === l.slot);
      if (!slot || !slot.options.includes(l.part_id)) throw unprocessable('NOT_IN_KIT', `${l.part_id} is not sold for ${l.slot} in this kit`);
      if (seen.has(l.slot)) throw unprocessable('DUPLICATE_SLOT', `${slot.label} appears twice`);
      seen.add(l.slot);
      const part = partById.get(l.part_id)!;
      return { slot: l.slot, part_id: part.id, name: part.name, qty: l.qty, price: part.price };
    });
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const { place: given, ...rest } = body.contact;
    const contact = given ? { ...rest, ...settle(given) } : rest;
    const next = await one<{ n: number }>(db, 'select count(*)::int as n from shop_orders');
    const row = await one<OrderRow>(
      db,
      `insert into shop_orders (id, number, user_id, kit_id, package_id, lines, contact, subtotal, shipping, total, acknowledged)
       values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11::jsonb) returning *`,
      [newId(), 1001 + (next?.n ?? 0), userId(req), kit.id, body.package_id ?? null, json(lines), json(contact), subtotal, SHIPPING, subtotal + SHIPPING, json(body.acknowledged)],
    );
    res.status(201).json({ order: withTracking(row!) });
  });

  r.get('/shop/orders', requireAuth, async (req, res) => {
    const rows = await many<OrderRow>(db, 'select * from shop_orders where user_id = $1 order by created_at desc', [userId(req)]);
    res.json({ orders: rows.map(withTracking) });
  });

  r.get('/shop/orders/:id', requireAuth, async (req, res) => {
    const row = await one<OrderRow>(db, 'select * from shop_orders where id = $1 and user_id = $2', [req.params.id, userId(req)]);
    if (!row) throw notFound('Order');
    res.json({ order: withTracking(row) });
  });

  return r;
}
