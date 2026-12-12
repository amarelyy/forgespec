import { Queryable, json, many, one } from '../../db/pool';
import { notFound, unprocessable } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { loadBomRows, railsOf, toRuleItem } from '../bom/rows';
import { EvaluationResult, RuleDef, runRules, validateRuleDef } from './engine';
import { PREBUILT_RULES } from './prebuilt';

export interface RuleRow extends RuleDef {
  category: string;
  project_id: string | null;
  enabled: boolean;
  builtin: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvaluationSummary {
  errors: number;
  warnings: number;
  passed: number;
  skipped: number;
}

export interface Evaluation {
  results: EvaluationResult[];
  summary: EvaluationSummary;
  /** Failed error-severity checks that were not failing at the previous evaluation. */
  newErrors: EvaluationResult[];
}

/** Keep the global rules table in sync with PREBUILT_RULES (code is the source of truth). */
export async function seedPrebuiltRules(q: Queryable) {
  for (const r of PREBUILT_RULES) {
    const exists = await one(q, 'select id from rules where id = $1', [r.id]);
    if (exists) {
      await q.query(
        'update rules set name=$2, description=$3, severity=$4, kind=$5, applies_a=$6, applies_b=$7, formula=$8, category=$9, updated_at=now() where id=$1',
        [r.id, r.name, r.description ?? '', r.severity, r.kind, r.applies_a, r.applies_b, r.formula, r.category ?? 'custom'],
      );
    } else {
      await q.query(
        'insert into rules (id, project_id, name, description, severity, kind, applies_a, applies_b, formula, category, builtin) values ($1,null,$2,$3,$4,$5,$6,$7,$8,$9,true)',
        [r.id, r.name, r.description ?? '', r.severity, r.kind, r.applies_a, r.applies_b, r.formula, r.category ?? 'custom'],
      );
    }
  }
}

export const listPrebuiltRules = (q: Queryable) =>
  many<RuleRow>(q, 'select * from rules where project_id is null order by id');

export const listCustomRules = (q: Queryable, projectId: string) =>
  many<RuleRow>(q, 'select * from rules where project_id = $1 order by created_at, id', [projectId]);

/** On or off in a project: a project_rules row decides; without one, built-in rules and the project's own rules are on. */
export const activeIn = (r: Pick<RuleRow, 'id' | 'builtin' | 'project_id'>, projectId: string, links: Map<string, boolean>) =>
  links.get(r.id) ?? (r.builtin || r.project_id === projectId);

const linksOf = async (q: Queryable, projectId: string) =>
  new Map((await many<{ rule_id: string; enabled: boolean }>(q, 'select rule_id, enabled from project_rules where project_id = $1', [projectId])).map((l) => [l.rule_id, l.enabled]));

/**
 * The rules a project can see, each marked active or not: built-in rules, rules made in the project, rules ticked for
 * it from anyone's library, and (when `userId` is given) the rest of that user's own library.
 */
export async function rulesForProject(q: Queryable, projectId: string, userId?: string): Promise<(RuleRow & { active: boolean })[]> {
  const links = await linksOf(q, projectId);
  const all = await many<RuleRow>(q, 'select * from rules order by builtin desc, created_at, id');
  return all
    .filter((r) => r.builtin || r.project_id === projectId || links.has(r.id) || (userId && r.created_by === userId))
    .map((r) => ({ ...r, active: activeIn(r, projectId, links) }));
}

export const listEffectiveRules = async (q: Queryable, projectId: string) =>
  (await rulesForProject(q, projectId)).filter((r) => r.active && r.enabled);

/** A user's rule library: built-in rules and the rules they made, each with the ids of their projects that use it. */
export async function ruleLibrary(q: Queryable, userId: string) {
  const projects = await many<{ project_id: string }>(q, 'select project_id from project_members where user_id = $1', [userId]);
  const links = await many<{ project_id: string; rule_id: string; enabled: boolean }>(
    q,
    'select pr.project_id, pr.rule_id, pr.enabled from project_rules pr join project_members m on m.project_id = pr.project_id where m.user_id = $1',
    [userId],
  );
  const byProject = new Map(projects.map((p) => [p.project_id, new Map<string, boolean>()]));
  for (const l of links) byProject.get(l.project_id)?.set(l.rule_id, l.enabled);
  const rules = await many<RuleRow>(q, 'select * from rules where builtin = true or created_by = $1 order by builtin desc, created_at, id', [userId]);
  return rules.map((r) => ({ ...r, project_ids: projects.map((p) => p.project_id).filter((pid) => activeIn(r, pid, byProject.get(pid)!)) }));
}

/** Tick or untick a rule for a project. */
export async function setRuleActive(q: Queryable, projectId: string, ruleId: string, active: boolean) {
  await q.query('delete from project_rules where project_id = $1 and rule_id = $2', [projectId, ruleId]);
  await q.query('insert into project_rules (project_id, rule_id, enabled) values ($1,$2,$3)', [projectId, ruleId, active]);
}

/** Projects where a rule is on right now, so they can be checked again when it changes or goes. */
export async function projectsUsing(q: Queryable, rule: Pick<RuleRow, 'id' | 'builtin' | 'project_id'>) {
  const links = await many<{ project_id: string; enabled: boolean }>(q, 'select project_id, enabled from project_rules where rule_id = $1', [rule.id]);
  const ids = new Set(links.filter((l) => l.enabled).map((l) => l.project_id));
  if (rule.project_id && !links.some((l) => l.project_id === rule.project_id && !l.enabled)) ids.add(rule.project_id);
  return [...ids];
}

export function summarize(results: EvaluationResult[]): EvaluationSummary {
  const s: EvaluationSummary = { errors: 0, warnings: 0, passed: 0, skipped: 0 };
  for (const r of results) {
    if (r.status === 'passed') s.passed++;
    else if (r.status === 'skipped') s.skipped++;
    else if (r.severity === 'error') s.errors++;
    else s.warnings++;
  }
  return s;
}

/**
 * Evaluate every active rule against the project's active BOM lines and replace the stored report.
 * Called synchronously inside each BOM mutation so the response already reflects the new state.
 */
export async function evaluateProject(q: Queryable, projectId: string): Promise<Evaluation> {
  const [rules, rows, previous] = await Promise.all([
    listEffectiveRules(q, projectId),
    loadBomRows(q, projectId, ['active']),
    many<{ fingerprint: string; status: string; severity: string }>(q, 'select fingerprint, status, severity from evaluation_results where project_id = $1', [projectId]),
  ]);
  // A part wired to several rails is checked once on each of them (the built-in rules compare parts on the same rail).
  // The same failure can then show up on more than one rail, so keep only the first of each.
  const seen = new Set<string>();
  const results = runRules(
    rows.flatMap((r) => railsOf(r).map((rail) => toRuleItem({ ...r, rail }))),
    rules,
  ).filter((r) => r.status !== 'failed' || (!seen.has(r.fingerprint) && !!seen.add(r.fingerprint)));

  const hadFailing = new Set(previous.filter((p) => p.status === 'failed' && p.severity === 'error').map((p) => p.fingerprint));
  const newErrors = results.filter((r) => r.status === 'failed' && r.severity === 'error' && !hadFailing.has(r.fingerprint));

  await q.query('delete from evaluation_results where project_id = $1', [projectId]);
  for (const r of results) {
    await q.query(
      `insert into evaluation_results (id, project_id, rule_id, rule_name, severity, status, item_ids, fingerprint, attributes, message)
       values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10)`,
      [newId(), projectId, r.rule_id, r.rule_name, r.severity, r.status, json(r.item_ids), r.fingerprint, json(r.attributes), r.message],
    );
  }
  return { results, summary: summarize(results), newErrors };
}

export interface ReportEntry {
  rule_id: string;
  rule_name: string;
  severity: string;
  status: string;
  message: string;
  attributes: string[];
  items: { id: string; mpn: string; designator: string }[];
}

/** Compatibility Report: stored evaluation grouped by Error / Warning, plus passed and skipped rules. */
export async function getReport(q: Queryable, projectId: string) {
  const [stored, rows] = await Promise.all([
    many<any>(q, 'select * from evaluation_results where project_id = $1 order by created_at, id', [projectId]),
    loadBomRows(q, projectId),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const entries: ReportEntry[] = stored.map((s) => ({
    rule_id: s.rule_id,
    rule_name: s.rule_name,
    severity: s.severity,
    status: s.status,
    message: s.message,
    attributes: s.attributes ?? [],
    items: (s.item_ids ?? []).filter((id: string) => byId.has(id)).map((id: string) => ({ id, mpn: byId.get(id)!.mpn, designator: byId.get(id)!.designator })),
  }));
  const failed = entries.filter((e) => e.status === 'failed');
  const results = stored.map((s) => ({ rule_id: s.rule_id, rule_name: s.rule_name, severity: s.severity, status: s.status, item_ids: s.item_ids, attributes: s.attributes, message: s.message, fingerprint: s.fingerprint })) as EvaluationResult[];
  return {
    summary: summarize(results),
    errors: failed.filter((e) => e.severity === 'error'),
    warnings: failed.filter((e) => e.severity === 'warning'),
    passed: entries.filter((e) => e.status === 'passed'),
    skipped: entries.filter((e) => e.status === 'skipped'),
    evaluated_at: stored[0]?.created_at ?? null,
  };
}

export interface RuleInput {
  name: string;
  description?: string;
  category?: string;
  severity: 'error' | 'warning';
  kind: 'single' | 'pair' | 'aggregate';
  applies_a?: string;
  applies_b?: string;
  formula: string;
  enabled?: boolean;
}

function assertValid(input: Pick<RuleInput, 'kind' | 'applies_a' | 'applies_b' | 'formula'>) {
  const errors = validateRuleDef({ kind: input.kind, applies_a: input.applies_a ?? '', applies_b: input.applies_b ?? '', formula: input.formula });
  if (errors.length) throw unprocessable('INVALID_FORMULA', errors[0], errors);
}

export const checkRule = (input: RuleInput) => validateRuleDef({ kind: input.kind, applies_a: input.applies_a ?? '', applies_b: input.applies_b ?? '', formula: input.formula });

export async function createCustomRule(q: Queryable, projectId: string, userId: string, input: RuleInput) {
  assertValid(input);
  const rows = await many<RuleRow>(
    q,
    `insert into rules (id, project_id, name, description, severity, kind, applies_a, applies_b, formula, enabled, builtin, created_by, category)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false,$11,$12) returning *`,
    [newId(), projectId, input.name, input.description ?? '', input.severity, input.kind, input.applies_a ?? '', input.applies_b ?? '', input.formula, input.enabled ?? true, userId, input.category?.trim() || 'custom'],
  );
  return rows[0];
}

/** A rule in the user's library, not used by any project until it is ticked for one. */
export async function createLibraryRule(q: Queryable, userId: string, input: RuleInput) {
  assertValid(input);
  const rows = await many<RuleRow>(
    q,
    `insert into rules (id, project_id, name, description, severity, kind, applies_a, applies_b, formula, enabled, builtin, created_by, category)
     values ($1,null,$2,$3,$4,$5,$6,$7,$8,$9,false,$10,$11) returning *`,
    [newId(), input.name, input.description ?? '', input.severity, input.kind, input.applies_a ?? '', input.applies_b ?? '', input.formula, input.enabled ?? true, userId, input.category?.trim() || 'custom'],
  );
  return rows[0];
}

export async function updateCustomRule(q: Queryable, projectId: string, ruleId: string, input: Partial<RuleInput>) {
  const current = await one<RuleRow>(q, 'select * from rules where id = $1 and project_id = $2', [ruleId, projectId]);
  if (!current) throw notFound('Custom rule', 'RULE_NOT_FOUND');
  const merged = { ...current, ...input };
  assertValid(merged);
  const rows = await many<RuleRow>(
    q,
    `update rules set name=$3, description=$4, severity=$5, kind=$6, applies_a=$7, applies_b=$8, formula=$9, enabled=$10, category=$11, updated_at=now()
      where id=$1 and project_id=$2 returning *`,
    [ruleId, projectId, merged.name, merged.description ?? '', merged.severity, merged.kind, merged.applies_a ?? '', merged.applies_b ?? '', merged.formula, merged.enabled, merged.category?.trim() || 'custom'],
  );
  return rows[0];
}

export async function deleteCustomRule(q: Queryable, projectId: string, ruleId: string) {
  const { rowCount } = await q.query('delete from rules where id = $1 and project_id = $2', [ruleId, projectId]);
  if (!rowCount) throw notFound('Custom rule', 'RULE_NOT_FOUND');
}
