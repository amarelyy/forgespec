import { Router } from 'express';
import { AppContext } from '../../context';
import { notFound } from '../../lib/errors';
import { citiesOf, districtsOf, provinces, search, villagesOf } from './places';

/**
 * Indonesian regions down to the village, each village with its postal code, for the shop's address form.
 * Public reference data: no sign-in, cached by the browser for a day.
 */
export function geoRoutes(_ctx: AppContext) {
  const r = Router();
  const cache = (res: { set: (k: string, v: string) => void }) => res.set('Cache-Control', 'public, max-age=86400');

  r.get('/geo/provinces', (_req, res) => {
    cache(res);
    res.json({ provinces: provinces() });
  });
  r.get('/geo/provinces/:id/cities', (req, res) => {
    const list = citiesOf(req.params.id);
    if (!list) throw notFound('Province not found');
    cache(res);
    res.json({ cities: list });
  });
  r.get('/geo/cities/:id/districts', (req, res) => {
    const list = districtsOf(req.params.id);
    if (!list) throw notFound('City not found');
    cache(res);
    res.json({ districts: list });
  });
  r.get('/geo/districts/:id/villages', (req, res) => {
    const list = villagesOf(req.params.id);
    if (!list) throw notFound('District not found');
    cache(res);
    res.json({ villages: list });
  });
  r.get('/geo/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    res.json({ results: q.trim().length >= 2 ? search(q) : [] });
  });
  return r;
}
