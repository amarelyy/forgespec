import { Router } from 'express';
import { z } from 'zod';
import { AppContext } from '../../context';
import { audit } from '../audit/service';
import { projectAccess, requireAuth, userId } from '../../middleware/auth';
import { forbidden, notFound, unprocessable } from '../../lib/errors';
import { one } from '../../db/pool';
import { parse } from '../../lib/validate';
import { ATTRIBUTES } from '../components/attributes';
import { notifyAfterEvaluation } from '../bom/service';
import {
  checkRule,
  createCustomRule,
  createLibraryRule,
  deleteCustomRule,
  evaluateProject,
  getReport,
  listCustomRules,
  listPrebuiltRules,
  projectsUsing,
  RuleRow,
  ruleLibrary,
  rulesForProject,
  setRuleActive,
  updateCustomRule,
} from './service';

const ruleBody = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  /** The group the rule is listed under, e.g. "Aerodynamics". Empty means "custom". */
  category: z.string().trim().max(40).optional(),
  severity: z.enum(['error', 'warning']),
  kind: z.enum(['single', 'pair', 'aggregate']),
  applies_a: z.string().max(500).optional(),
  applies_b: z.string().max(500).optional(),
  formula: z.string().min(1).max(500),
  enabled: z.boolean().optional(),
});

export function rulesRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;
  const viewer = projectAccess(db, 'viewer');
  const editor = projectAccess(db, 'editor');

  // ---- global (Rule Engine > Pre-built Rules, Custom Rule Builder helpers) ----
  r.get('/rules/prebuilt', requireAuth, async (_req, res) => {
    res.json({ rules: await listPrebuiltRules(db) });
  });

  r.get('/rules/attributes', requireAuth, (_req, res) => {
    res.json({
      attributes: ATTRIBUTES,
      kinds: [
        { kind: 'single', description: 'Checks one component on its own (uses a.*)' },
        { kind: 'pair', description: 'Checks every matching pair of components (a.* vs b.*)' },
        { kind: 'aggregate', description: 'Checks one component against a total over many (sum(b.*), count(), maxof(), minof())' },
      ],
      functions: ['abs(x)', 'min(x, y, ...)', 'max(x, y, ...)', 'between(x, lo, hi)', 'sum(expr)', 'count([cond])', 'maxof(expr)', 'minof(expr)'],
      operators: ['+', '-', '*', '/', '<', '<=', '>', '>=', '==', '!=', 'and', 'or', 'not'],
    });
  });

  // ---- the user's rule library (Rules in the main menu) ----
  r.get('/rules/library', requireAuth, async (req, res) => {
    res.json({ rules: await ruleLibrary(db, userId(req)) });
  });

  r.post('/rules/validate', requireAuth, (req, res) => {
    const errors = checkRule(parse(ruleBody, req.body));
    res.json({ valid: errors.length === 0, errors });
  });

  // Made here, a rule is used by no project until it is ticked for one.
  r.post('/rules', requireAuth, async (req, res) => {
    const rule = await createLibraryRule(db, userId(req), parse(ruleBody, req.body));
    res.status(201).json({ rule: { ...rule, project_ids: [] } });
  });

  const ownRule = async (ruleId: string, uid: string) => {
    const rule = await one<RuleRow>(db, 'select * from rules where id = $1', [ruleId]);
    if (!rule) throw notFound('Rule', 'RULE_NOT_FOUND');
    if (rule.builtin || rule.created_by !== uid) throw forbidden('Only the person who made a rule can change or delete it');
    return rule;
  };
  const recheck = async (projectIds: string[], uid: string, why: string) => {
    for (const pid of projectIds) {
      const evaluation = await db.tx((q) => evaluateProject(q, pid));
      await notifyAfterEvaluation(ctx, pid, uid, evaluation, why, false);
    }
  };

  r.put('/rules/:ruleId', requireAuth, async (req, res) => {
    const current = await ownRule(req.params.ruleId as string, userId(req));
    const input = parse(ruleBody.partial(), req.body);
    const rule = await db.tx(async (q) => {
      const merged = { ...current, ...input };
      const errors = checkRule(merged);
      if (errors.length) throw unprocessable('INVALID_FORMULA', errors[0], errors);
      return (await q.query(
        `update rules set name=$2, description=$3, severity=$4, kind=$5, applies_a=$6, applies_b=$7, formula=$8, category=$9, updated_at=now() where id=$1 returning *`,
        [current.id, merged.name, merged.description ?? '', merged.severity, merged.kind, merged.applies_a ?? '', merged.applies_b ?? '', merged.formula, (merged.category ?? '').trim() || 'custom'],
      )).rows[0];
    });
    await recheck(await projectsUsing(db, current), userId(req), `Rule "${rule.name}" changed`);
    res.json({ rule });
  });

  r.delete('/rules/:ruleId', requireAuth, async (req, res) => {
    const rule = await ownRule(req.params.ruleId as string, userId(req));
    const using = await projectsUsing(db, rule);
    await db.query('delete from rules where id = $1', [rule.id]);
    await recheck(using, userId(req), `Rule "${rule.name}" deleted`);
    res.status(204).end();
  });

  // ---- per project ----
  r.get('/projects/:id/rules', viewer, async (req, res) => {
    const all = await rulesForProject(db, req.params.id as string, userId(req));
    res.json({ prebuilt: all.filter((x) => x.builtin), custom: all.filter((x) => !x.builtin) });
  });

  // Tick or untick a rule for this project, then check the board again.
  r.put('/projects/:id/rules/:ruleId/active', editor, async (req, res) => {
    const projectId = req.params.id as string;
    const { active } = parse(z.object({ active: z.boolean() }), req.body);
    const visible = (await rulesForProject(db, projectId, userId(req))).find((x) => x.id === req.params.ruleId);
    if (!visible) throw notFound('Rule', 'RULE_NOT_FOUND');
    const evaluation = await db.tx(async (q) => {
      await setRuleActive(q, projectId, visible.id, active);
      await audit(q, { projectId, userId: userId(req), action: active ? 'rule.enable' : 'rule.disable', entity: 'rule', entityId: visible.id, detail: { name: visible.name } });
      return evaluateProject(q, projectId);
    });
    await notifyAfterEvaluation(ctx, projectId, userId(req), evaluation, `Rule "${visible.name}" turned ${active ? 'on' : 'off'}`, false);
    res.json({ summary: evaluation.summary, report: await getReport(db, projectId) });
  });

  r.post('/projects/:id/rules/custom/validate', editor, (req, res) => {
    const errors = checkRule(parse(ruleBody, req.body));
    res.json({ valid: errors.length === 0, errors });
  });

  r.post('/projects/:id/rules/custom', editor, async (req, res) => {
    const input = parse(ruleBody, req.body);
    const projectId = req.params.id as string;
    // US-05: a saved rule is applied to the existing BOM immediately.
    const out = await db.tx(async (q) => {
      const rule = await createCustomRule(q, projectId, userId(req), input);
      await audit(q, { projectId, userId: userId(req), action: 'rule.create', entity: 'rule', entityId: rule.id, detail: { name: rule.name } });
      const evaluation = await evaluateProject(q, projectId);
      return { rule, evaluation };
    });
    await notifyAfterEvaluation(ctx, projectId, userId(req), out.evaluation, `Custom rule "${out.rule.name}" added`);
    res.status(201).json({ rule: out.rule, summary: out.evaluation.summary, report: await getReport(db, projectId) });
  });

  r.get('/projects/:id/rules/custom', viewer, async (req, res) => {
    res.json({ rules: await listCustomRules(db, req.params.id as string) });
  });

  r.put('/projects/:id/rules/custom/:ruleId', editor, async (req, res) => {
    const input = parse(ruleBody.partial(), req.body);
    const projectId = req.params.id as string;
    const out = await db.tx(async (q) => {
      const rule = await updateCustomRule(q, projectId, req.params.ruleId as string, input);
      await audit(q, { projectId, userId: userId(req), action: 'rule.update', entity: 'rule', entityId: rule.id, detail: { name: rule.name } });
      return { rule, evaluation: await evaluateProject(q, projectId) };
    });
    await notifyAfterEvaluation(ctx, projectId, userId(req), out.evaluation, `Custom rule "${out.rule.name}" updated`);
    res.json({ rule: out.rule, summary: out.evaluation.summary });
  });

  r.delete('/projects/:id/rules/custom/:ruleId', editor, async (req, res) => {
    const projectId = req.params.id as string;
    const evaluation = await db.tx(async (q) => {
      await deleteCustomRule(q, projectId, req.params.ruleId as string);
      await audit(q, { projectId, userId: userId(req), action: 'rule.delete', entity: 'rule', entityId: req.params.ruleId as string });
      return evaluateProject(q, projectId);
    });
    res.json({ summary: evaluation.summary });
  });

  // ---- evaluation & report ----
  r.post('/projects/:id/compatibility/evaluate', editor, async (req, res) => {
    const projectId = req.params.id as string;
    const evaluation = await db.tx((q) => evaluateProject(q, projectId));
    await notifyAfterEvaluation(ctx, projectId, userId(req), evaluation, 'Compatibility re-checked', false);
    res.json({ summary: evaluation.summary, report: await getReport(db, projectId) });
  });

  r.get('/projects/:id/compatibility/report', viewer, async (req, res) => {
    res.json(await getReport(db, req.params.id as string));
  });

  return r;
}
