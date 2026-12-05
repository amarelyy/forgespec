import { Router } from 'express';
import { z } from 'zod';
import { AppContext } from '../../context';
import { json, many, one } from '../../db/pool';
import { notFound, unprocessable } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse } from '../../lib/validate';
import { requireAuth, userId } from '../../middleware/auth';
import { fromPrice, KITS, partById, SHIPPING } from './catalog';

const orderBody = z.object({
  kit_id: z.string().min(1),
  package_id: z.string().min(1).nullable().optional(),
  lines: z
    .array(z.object({ slot: z.string().min(1), part_id: z.string().min(1), qty: z.number().int().min(1).max(20) }))
    .min(1)
    .max(40),
  contact: z.object({
    name: z.string().trim().min(1).max(100),
    phone: z.string().trim().min(6).max(30),
    address: z.string().trim().min(5).max(500),
    note: z.string().trim().max(500).optional(),
  }),
  /** Checks the buyer saw and chose to order anyway, kept with the order. */
  acknowledged: z.array(z.string().max(200)).max(20).default([]),
});

interface OrderRow {
  id: string;
  number: number;
  kit_id: string;
  package_id: string | null;
  lines: { slot: string; part_id: string; name: string; qty: number; price: number }[];
  contact: Record<string, string>;
  subtotal: number;
  shipping: number;
  total: number;
  acknowledged: string[];
  status: string;
  created_at: string;
}

/** The shop: kits anyone signed in can browse, and orders. Prices always come from the catalogue, never the client. */
export function shopRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.get('/shop/kits', requireAuth, (_req, res) => {
    res.json({
      kits: KITS.map((k) => ({ id: k.id, name: k.name, tagline: k.tagline, tags: k.tags, from_price: fromPrice(k), packages: k.packages.length, house: k.packages.some((p) => p.badge) })),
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
    const next = await one<{ n: number }>(db, 'select count(*)::int as n from shop_orders');
    const row = await one<OrderRow>(
      db,
      `insert into shop_orders (id, number, user_id, kit_id, package_id, lines, contact, subtotal, shipping, total, acknowledged)
       values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11::jsonb) returning *`,
      [newId(), 1001 + (next?.n ?? 0), userId(req), kit.id, body.package_id ?? null, json(lines), json(body.contact), subtotal, SHIPPING, subtotal + SHIPPING, json(body.acknowledged)],
    );
    res.status(201).json({ order: row });
  });

  r.get('/shop/orders', requireAuth, async (req, res) => {
    res.json({ orders: await many<OrderRow>(db, 'select * from shop_orders where user_id = $1 order by created_at desc', [userId(req)]) });
  });

  return r;
}
