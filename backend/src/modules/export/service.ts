import PDFDocument from 'pdfkit';
import { AppContext } from '../../context';
import { many, one } from '../../db/pool';
import { newId } from '../../lib/ids';
import { notFound } from '../../lib/errors';
import { audit } from '../audit/service';
import { BomRow, loadBomRows, unitPrice } from '../bom/rows';
import { ATTRIBUTES, ATTRIBUTE_MAP } from '../components/attributes';
import { effectiveSpecs } from '../components/specs';

export interface ExportOptions {
  format: 'csv' | 'pdf';
  include_deprecated: boolean;
  include_removed: boolean;
}

/** Spreadsheet apps execute cells starting with = + - @ as formulas; neutralise them. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !(typeof v === 'number')) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const money = (n: number) => Math.round(n * 100) / 100;
const price2 = (n: number | null) => (n === null ? '' : money(n).toFixed(2));

function selectRows(rows: BomRow[], o: ExportOptions) {
  return rows.filter((r) => r.status === 'active' || (r.status === 'deprecated' && o.include_deprecated) || (r.status === 'removed' && o.include_removed));
}

/* ---------- shared: spec names and values people can read ---------- */

const UNIT_SHOWN: Record<string, string> = { degC: '°C' };
const label = (k: string) => ATTRIBUTE_MAP.get(k)?.label ?? k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const unitOf = (k: string, fallback?: string | null) => {
  const u = ATTRIBUTE_MAP.get(k)?.unit ?? fallback ?? '';
  return UNIT_SHOWN[u] ?? u;
};
/** Known attributes first, in the catalogue's order (voltages, currents, temperatures, size), then anything else A-Z. */
const ORDER = new Map(ATTRIBUTES.map((a, i) => [a.key, i]));
const byOrder = (a: string, b: string) => (ORDER.get(a) ?? 999) - (ORDER.get(b) ?? 999) || a.localeCompare(b);

/** 20000000 Hz reads as "20 MHz", 0.0015 A as "1.5 mA"; temperatures and sizes stay as they are. */
function readable(value: number, unit: string): string {
  const num = (n: number) => String(Number(n.toPrecision(4)));
  if (!['V', 'A', 'W', 'Hz'].includes(unit) || value === 0) return `${num(value)}${unit ? ` ${unit}` : ''}`;
  const steps: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ']];
  const [f, p] = steps.find(([f]) => Math.abs(value) >= f) ?? steps[steps.length - 1]!;
  return `${num(value / f)} ${p}${unit}`;
}

function specsOf(r: BomRow): [string, string][] {
  const all = { ...r.component_specs, ...r.spec_overrides };
  return Object.keys(all)
    .filter((k) => typeof all[k]!.value === 'number')
    .sort(byOrder)
    .map((k) => [label(k), readable(all[k]!.value as number, unitOf(k, all[k]!.unit))]);
}

/* ---------- CSV: one tidy table that opens cleanly in Excel and Google Sheets ---------- */

export function buildCsv(rows: BomRow[]): string {
  const specKeys = [...new Set(rows.flatMap((r) => Object.keys(effectiveSpecs(r.component_specs, r.spec_overrides))))].sort(byOrder);
  const specHead = specKeys.map((k) => {
    const u = unitOf(k);
    return u ? `${label(k)} [${u}]` : label(k);
  });
  const header = ['#', 'Part number', 'Manufacturer', 'Description', 'Category', 'Package', 'Rail', 'Quantity', 'Unit price (USD)', 'Line total (USD)', 'Status', 'Lifecycle', 'Supplier link', 'Datasheet', 'Notes', ...specHead];
  const lines = [header.map(cell).join(',')];
  let total = 0;
  let pieces = 0;
  rows.forEach((r, i) => {
    const price = unitPrice(r);
    const line = price === null ? null : money(price * r.quantity);
    if (r.status === 'active') {
      if (line !== null) total += line;
      pieces += r.quantity;
    }
    const specs = effectiveSpecs(r.component_specs, r.spec_overrides);
    const rails = [r.rail, ...(r.extra_rails ?? [])].filter(Boolean).join(' + ');
    lines.push(
      [i + 1, r.mpn, r.manufacturer, r.description || r.name, r.category, r.package_type, rails, r.quantity, price2(price), price2(line), r.status, r.lifecycle_status, r.supplier_url, r.datasheet_url, r.notes, ...specKeys.map((k) => (k in specs ? Number(specs[k]!.toPrecision(6)) : ''))]
        .map(cell)
        .join(','),
    );
  });
  // Totals under the money columns: pieces under Quantity, the sum under Line total.
  const pad = (n: number) => Array(n).fill('');
  lines.push(['', '', '', '', '', '', 'Pieces (active)', pieces, 'TOTAL (active)', money(total).toFixed(2), ...pad(header.length - 10)].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}

export interface PdfPeople {
  owner: string;
  /** Everyone else with access to the project. */
  contributors: { name: string; role: string }[];
  description: string;
}

/* ---------- PDF: a cover band, a parts table, then one spec card per part. No prices anywhere. ---------- */

const INK = '#111827';
const MUTED = '#5b6474';
const LINE = '#dfe3ea';
const SOFT = '#f3f5f9';
const ACCENT = '#2563eb';
const STATUS_TONE: Record<string, string> = { deprecated: '#b45309', removed: '#b91c1c' };

export function buildPdf(projectName: string, rows: BomRow[], people: PdfPeople = { owner: '', contributors: [], description: '' }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const M = 48;
    const doc = new PDFDocument({ margin: M, size: 'A4', bufferPages: true, info: { Title: `${projectName} - bill of materials`, Author: people.owner || 'ForgeSpec' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const W = doc.page.width - M * 2;
    const bottom = () => doc.page.height - 70;
    const date = new Date().toISOString().slice(0, 10);
    const text = (t: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: string; width?: number; align?: 'left' | 'right' | 'center'; spacing?: number } = {}) =>
      doc
        .font(o.bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(o.size ?? 9.5)
        .fillColor(o.color ?? INK)
        .text(t, x, y, { width: o.width, align: o.align, lineBreak: false, ellipsis: true, characterSpacing: o.spacing ?? 0 });

    // Cover band across the top of the first page.
    const bandH = people.description ? 118 : 100;
    doc.rect(0, 0, doc.page.width, bandH).fill(ACCENT);
    text('FORGESPEC  ·  BILL OF MATERIALS', M, 30, { size: 8, bold: true, color: '#dbe6ff', spacing: 1.4 });
    text(projectName, M, 46, { size: 24, bold: true, color: '#ffffff', width: W });
    if (people.description) text(people.description, M, 80, { size: 10, color: '#e6edff', width: W });

    // Facts under the band, four across.
    const pieces = rows.reduce((n, r) => n + r.quantity, 0);
    const facts: [string, string][] = [
      ['Owner', people.owner || '-'],
      ['Contributors', people.contributors.length ? people.contributors.map((c) => `${c.name} (${c.role})`).join(', ') : 'None'],
      ['Date', date],
      ['Parts', `${rows.length} ${rows.length === 1 ? 'line' : 'lines'} · ${pieces} pcs`],
    ];
    const fy = bandH + 22;
    const fw = W / 4;
    facts.forEach(([k, v], i) => {
      text(k.toUpperCase(), M + i * fw, fy, { size: 7.5, bold: true, color: MUTED, spacing: 0.8, width: fw - 12 });
      text(v, M + i * fw, fy + 13, { size: 10, width: fw - 12 });
    });
    doc.y = fy + 46;

    const section = (title: string) => {
      if (doc.y + 60 > bottom()) doc.addPage();
      const y = doc.y;
      text(title, M, y, { size: 13, bold: true });
      doc.moveTo(M, y + 20).lineTo(M + W, y + 20).lineWidth(1.2).strokeColor(ACCENT).stroke();
      doc.y = y + 32;
    };

    // Parts table
    section('Parts');
    const cols: { h: string; w: number; align?: 'left' | 'right' | 'center' }[] = [
      { h: '#', w: 26 },
      { h: 'Part number', w: 140 },
      { h: 'Manufacturer', w: 120 },
      { h: 'Package', w: 90 },
      { h: 'Rail', w: 70 },
      { h: 'Qty', w: W - 446, align: 'right' },
    ];
    const RH = 22;
    const head = () => {
      const y = doc.y;
      doc.rect(M, y, W, RH).fill(SOFT);
      let x = M + 8;
      for (const c of cols) {
        text(c.h.toUpperCase(), x, y + 8, { size: 7.5, bold: true, color: MUTED, width: c.w - 10, align: c.align, spacing: 0.6 });
        x += c.w;
      }
      doc.y = y + RH;
    };
    head();
    if (!rows.length) {
      const y = doc.y;
      text('No parts in this export', M + 8, y + 7, { color: MUTED });
      doc.y = y + RH;
    }
    rows.forEach((r, i) => {
      if (doc.y + RH > bottom()) {
        doc.addPage();
        head();
      }
      const y = doc.y;
      const tone = STATUS_TONE[r.status];
      const cells = [String(i + 1), r.mpn, r.manufacturer || '-', r.package_type || '-', [r.rail, ...(r.extra_rails ?? [])].filter(Boolean).join(' + ') || '-', String(r.quantity)];
      let x = M + 8;
      cols.forEach((c, j) => {
        text(cells[j]!, x, y + 7, { size: 9.5, bold: j === 1, color: j === 0 ? MUTED : INK, width: c.w - 10, align: c.align });
        x += c.w;
      });
      if (tone) text(r.status.toUpperCase(), M + 26 + 8, y + 7, { size: 6.5, bold: true, color: tone, width: 140 - 10, align: 'right' });
      doc.moveTo(M, y + RH).lineTo(M + W, y + RH).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.y = y + RH;
    });
    doc.y += 26;

    // One card per part with its specifications in two columns.
    section('Specifications');
    const COL = (W - 32) / 2;
    rows.forEach((r, i) => {
      const specs = specsOf(r);
      const lines = Math.max(1, Math.ceil(specs.length / 2));
      const h = 44 + lines * 15 + 10;
      if (doc.y + Math.min(h, 260) > bottom()) doc.addPage();
      const top = doc.y;
      doc.roundedRect(M, top, W, h, 6).lineWidth(0.8).strokeColor(LINE).stroke();
      text(`${i + 1}`, M + 14, top + 13, { size: 9, bold: true, color: ACCENT });
      text(r.mpn, M + 36, top + 12, { size: 11.5, bold: true, width: W - 120 });
      text(`Qty ${r.quantity}`, M + W - 90, top + 13, { size: 9, color: MUTED, width: 76, align: 'right' });
      const sub = [r.manufacturer, r.description || r.name, r.package_type].filter(Boolean).join('  ·  ');
      text(sub, M + 36, top + 28, { size: 8.5, color: MUTED, width: W - 50 });
      let y = top + 48;
      if (!specs.length) text('No specifications recorded', M + 36, y, { size: 8.5, color: MUTED });
      specs.forEach(([k, v], idx) => {
        const x = M + 36 + (idx % 2) * (COL + 4);
        if (idx % 2 === 0 && idx) y += 15;
        text(k, x, y, { size: 8.5, color: MUTED, width: COL * 0.58 });
        text(v, x + COL * 0.58, y, { size: 8.5, bold: true, width: COL * 0.42 - 20, align: 'right' });
      });
      doc.y = top + h + 10;
    });

    // Footer on every page. It sits inside the bottom margin, so the margin is lifted while it is drawn
    // (otherwise PDFKit would start a new page for it).
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      doc.page.margins.bottom = 0;
      const fy2 = doc.page.height - 44;
      doc.moveTo(M, fy2 - 8).lineTo(M + W, fy2 - 8).lineWidth(0.5).strokeColor(LINE).stroke();
      text(`${projectName}  ·  ${date}  ·  ForgeSpec`, M, fy2, { size: 8, color: MUTED, width: W - 90 });
      text(`Page ${i + 1} of ${range.count}`, M + W - 90, fy2, { size: 8, color: MUTED, width: 90, align: 'right' });
    }
    doc.end();
  });
}

/** The project's owner and everyone else who has access, for the PDF header. */
async function peopleOf(ctx: AppContext, projectId: string, project: { description: string; owner_id: string }): Promise<PdfPeople> {
  const owner = await one<{ name: string }>(ctx.db, 'select name from users where id = $1', [project.owner_id]);
  const members = await many<{ id: string; name: string; role: string }>(ctx.db, 'select u.id, u.name, m.role from project_members m join users u on u.id = m.user_id where m.project_id = $1 order by m.created_at', [projectId]);
  return { owner: owner?.name ?? '', description: project.description, contributors: members.filter((m) => m.id !== project.owner_id).map((m) => ({ name: m.name, role: m.role })) };
}

export async function generateExport(ctx: AppContext, projectId: string, userId: string, opts: ExportOptions) {
  const project = await one<{ name: string; description: string; owner_id: string }>(ctx.db, 'select name, description, owner_id from projects where id = $1', [projectId]);
  if (!project) throw notFound('Project', 'PROJECT_NOT_FOUND');
  const rows = selectRows(await loadBomRows(ctx.db, projectId), opts);
  const body = opts.format === 'csv' ? Buffer.from('﻿' + buildCsv(rows), 'utf8') : await buildPdf(project.name, rows, await peopleOf(ctx, projectId, project));

  const id = newId();
  const safe = project.name.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40) || 'bom';
  const filename = `${safe}-bom-${new Date().toISOString().slice(0, 10)}.${opts.format}`;
  const key = `exports/${projectId}/${id}.${opts.format}`;
  const expires = new Date(Date.now() + ctx.config.exportTtlHours * 3_600_000);
  await ctx.storage.put(key, body);
  await ctx.db.query('insert into exports (id, project_id, created_by, format, filename, storage_key, expires_at) values ($1,$2,$3,$4,$5,$6,$7)', [id, projectId, userId, opts.format, filename, key, expires.toISOString()]);
  await audit(ctx.db, { projectId, userId, action: 'export.create', entity: 'export', entityId: id, detail: { format: opts.format, rows: rows.length } });
  return { id, filename, format: opts.format, expires_at: expires.toISOString(), item_count: rows.length, download_url: `/api/v1/exports/${id}/download` };
}

export async function fetchExport(ctx: AppContext, exportId: string) {
  const e = await one<{ project_id: string; format: string; filename: string; storage_key: string; expires_at: string }>(ctx.db, 'select * from exports where id = $1', [exportId]);
  if (!e) throw notFound('Export', 'EXPORT_NOT_FOUND');
  if (new Date(e.expires_at) < new Date()) throw notFound('Export (expired, generate it again)', 'EXPORT_EXPIRED');
  const data = await ctx.storage.get(e.storage_key);
  if (!data) throw notFound('Export file', 'EXPORT_NOT_FOUND');
  return { ...e, data };
}

/** TTL cleanup (Object Storage lifecycle). Run periodically from index.ts. */
export async function purgeExpiredExports(ctx: AppContext) {
  const expired = await many<{ id: string; storage_key: string }>(ctx.db, 'select id, storage_key from exports where expires_at < now()');
  for (const e of expired) {
    await ctx.storage.delete(e.storage_key);
    await ctx.db.query('delete from exports where id = $1', [e.id]);
  }
  return expired.length;
}
