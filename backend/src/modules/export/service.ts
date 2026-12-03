import PDFDocument from 'pdfkit';
import { AppContext } from '../../context';
import { many, one } from '../../db/pool';
import { newId } from '../../lib/ids';
import { notFound } from '../../lib/errors';
import { audit } from '../audit/service';
import { BomRow, loadBomRows, unitPrice } from '../bom/rows';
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

function selectRows(rows: BomRow[], o: ExportOptions) {
  return rows.filter((r) => r.status === 'active' || (r.status === 'deprecated' && o.include_deprecated) || (r.status === 'removed' && o.include_removed));
}

export function buildCsv(rows: BomRow[]): string {
  const specKeys = [...new Set(rows.flatMap((r) => Object.keys(effectiveSpecs(r.component_specs, r.spec_overrides))))].sort();
  const header = ['Designator', 'MPN', 'Manufacturer', 'Name', 'Category', 'Package', 'Status', 'Rail', 'Quantity', 'Unit Price', 'Line Total', 'Supplier URL', 'Notes', ...specKeys];
  const lines = [header.map(cell).join(',')];
  let total = 0;
  for (const r of rows) {
    const price = unitPrice(r);
    const line = price === null ? null : money(price * r.quantity);
    if (r.status === 'active' && line !== null) total += line;
    const specs = effectiveSpecs(r.component_specs, r.spec_overrides);
    lines.push([r.designator, r.mpn, r.manufacturer, r.name, r.category, r.package_type, r.status, r.rail, r.quantity, price ?? '', line ?? '', r.supplier_url, r.notes, ...specKeys.map((k) => specs[k] ?? '')].map(cell).join(','));
  }
  const blanks = header.length - 11;
  lines.push(['', '', '', '', '', '', '', '', '', 'TOTAL (active)', money(total), ...Array(Math.max(blanks, 0)).fill('')].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}

export interface PdfPeople {
  owner: string;
  /** Everyone else with access to the project. */
  contributors: { name: string; role: string }[];
  description: string;
}

const INK = '#1b2330';
const MUTED = '#667085';
const LINE = '#e3e7ee';
const ACCENT = '#1f5fd1';
const label = (k: string) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const fmt = (n: number) => String(Number(n.toPrecision(4)));

/** Spec lines for one part, "Label  value unit"; fields that could not be read are left out. No prices anywhere. */
function specLines(r: BomRow): [string, string][] {
  const all = { ...r.component_specs, ...r.spec_overrides };
  return Object.entries(all)
    .filter(([, v]) => typeof v.value === 'number')
    .map(([k, v]) => [label(k), `${fmt(v.value as number)}${v.unit ? ` ${v.unit}` : ''}`] as [string, string])
    .sort((a, b) => a[0].localeCompare(b[0]));
}

export function buildPdf(projectName: string, rows: BomRow[], people: PdfPeople = { owner: '', contributors: [], description: '' }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const M = 48;
    const doc = new PDFDocument({ margin: M, size: 'A4', bufferPages: true, info: { Title: `${projectName} - parts list`, Author: people.owner || 'ForgeSpec' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const W = doc.page.width - M * 2;
    const bottom = () => doc.page.height - 64;

    // Title
    doc.font('Helvetica-Bold').fontSize(8).fillColor(ACCENT).text('FORGESPEC  ·  PARTS LIST', M, M, { characterSpacing: 1.2 });
    doc.font('Helvetica-Bold').fontSize(24).fillColor(INK).text(projectName, M, doc.y + 6, { width: W });
    if (people.description) doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(people.description, { width: W });
    doc.moveDown(0.8);
    doc.moveTo(M, doc.y).lineTo(M + W, doc.y).lineWidth(1.5).strokeColor(ACCENT).stroke();
    doc.moveDown(0.9);

    // Who made it
    const meta = (k: string, v: string) => {
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text(k.toUpperCase(), M, y + 1, { width: 90, characterSpacing: 0.8 });
      doc.font('Helvetica').fontSize(10).fillColor(INK).text(v || '-', M + 100, y, { width: W - 100 });
      doc.y = Math.max(doc.y, y + 14) + 4;
    };
    meta('Owner', people.owner);
    meta('Contributors', people.contributors.length ? people.contributors.map((c) => `${c.name} (${c.role})`).join(', ') : 'None');
    meta('Date', new Date().toISOString().slice(0, 10));
    meta('Parts', `${rows.length} ${rows.length === 1 ? 'line' : 'lines'}, ${rows.reduce((n, r) => n + r.quantity, 0)} pieces`);
    doc.moveDown(0.6);

    // Components
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('COMPONENTS AND SPECIFICATIONS', M, doc.y, { characterSpacing: 0.8 });
    doc.moveDown(0.5);
    const COL = W / 2;
    for (const r of rows) {
      const specs = specLines(r);
      const need = 46 + Math.ceil(specs.length / 2) * 13;
      if (doc.y + Math.min(need, 200) > bottom()) doc.addPage();
      const top = doc.y;
      doc.rect(M, top, 3, 30).fill(ACCENT);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(`${r.designator ? r.designator + '  ' : ''}${r.mpn}`, M + 12, top, { width: W - 70 });
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`Qty ${r.quantity}`, M + W - 60, top + 1, { width: 60, align: 'right' });
      const sub = [r.manufacturer, r.name, r.package_type, r.rail && `Rail ${r.rail}`, r.status !== 'active' && r.status.toUpperCase()].filter(Boolean).join('  ·  ');
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(sub, M + 12, top + 16, { width: W - 12, ellipsis: true, height: 12 });
      doc.y = top + 36;
      specs.forEach(([k, v], idx) => {
        const x = M + 12 + (idx % 2) * (COL - 6);
        if (idx % 2 === 0 && doc.y + 13 > bottom()) doc.addPage();
        const y = idx % 2 === 0 ? doc.y : doc.y - 13;
        doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(k, x, y, { width: 110, lineBreak: false, ellipsis: true });
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(INK).text(v, x + 112, y, { width: COL - 130, lineBreak: false, ellipsis: true });
        doc.y = y + 13;
      });
      if (!specs.length) doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(MUTED).text('No specifications recorded.', M + 12, doc.y);
      doc.y += 8;
      doc.moveTo(M, doc.y).lineTo(M + W, doc.y).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.y += 10;
    }

    // Footer on every page
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      doc.font('Helvetica').fontSize(8).fillColor(MUTED);
      doc.text(`${projectName}  ·  generated by ForgeSpec`, M, doc.page.height - 40, { width: W - 80, lineBreak: false });
      doc.text(`Page ${i + 1} of ${range.count}`, M + W - 80, doc.page.height - 40, { width: 80, align: 'right', lineBreak: false });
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
