import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
const list = () => within(screen.getByRole('region', { name: 'Rule list' }));


const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const state = vi.hoisted(() => ({ generate: vi.fn(async (_id: string, o: { format: string }) => ({ id: 'e1', filename: `bom.${o.format}`, format: o.format, expires_at: '', item_count: 2, download_url: '/x' })) }));
const entry = (severity: string, name: string) => ({ rule_id: name, rule_name: name, severity, status: 'failed', message: `${name} failed`, attributes: [], items: [{ id: 'i1', mpn: 'BME280', designator: 'U2' }] });

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [{ id: 'p1', name: 'Robot', description: '', role: 'admin', created_at: '1', metrics: { component_count: 1, estimated_cost: 0, error_count: 1 } }] },
    notifications: { list: async () => [] },
    rules: {
      forProject: async () => ({ prebuilt: [], custom: [] }),
      report: async () => ({ summary: { errors: 1, warnings: 1, passed: 3, skipped: 0 }, errors: [entry('error', 'Voltage range')], warnings: [entry('warning', 'Fit')], passed: [], skipped: [], evaluated_at: '' }),
    },
    exports: { generate: state.generate, download: async () => ({ blob: new Blob(['x']), filename: 'bom.pdf', contentType: 'application/pdf' }) },
  },
}));

const open = async (at: string) => {
  const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
  render(
    <MemoryRouter initialEntries={[at]}>
      <WorkspaceRoutes />
    </MemoryRouter>,
  );
};

describe('compatibility report', () => {
  it('lists errors and warnings, and links each part to the board', async () => {
    await open('/projects/robot/compatibility');
    expect(await screen.findByRole('heading', { name: 'Rules and checks' }, { timeout: 4000 })).toBeInTheDocument();
    expect(await list().findByText('Voltage range')).toBeInTheDocument();
    expect(list().getByText('Fit')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1 Errors/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1 Warnings/ })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /U2/ })[0]).toHaveAttribute('href', '/projects/robot/bom?part=i1');
  });
});

describe('export page', () => {
  it('asks the server for a PDF', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    await open('/projects/robot/export');
    await userEvent.click(await screen.findByRole('button', { name: 'Download PDF' }, { timeout: 4000 }));
    expect(state.generate).toHaveBeenCalledWith('p1', { format: 'pdf', include_deprecated: false, include_removed: false });
    expect(await screen.findByText(/bom\.pdf downloaded/)).toBeInTheDocument();
  });
});
