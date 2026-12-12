import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const project = { id: '2dcd0388-def4-4731-aed2-d32a579ed406', owner_id: 'u1', name: 'Projek Besar', description: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', role: 'admin', metrics: { component_count: 2, estimated_cost: 1, error_count: 0 } };
const item = (id: string, d: string, rail: string) => ({
  id, project_id: project.id, component_id: 'c' + id, quantity: 1, unit_price: 1, unit_price_override: null, line_total: 1, supplier_url: '', designator: d, rail, extra_rails: [] as string[], notes: '', status: 'active',
  created_at: '', updated_at: '', component: { id: 'c' + id, mpn: 'MPN' + id, manufacturer: 'M', name: 'N', category: 'other', package_type: '', datasheet_url: '', lifecycle_status: 'active', stock: 1, source: 'x', supply_risk: { level: 'none' } },
  specs: {}, compatibility: { status: 'ok', issues: [] },
});

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [project], get: async () => project },
    bom: { list: async () => ({ items: [item('1', 'U1', '5V'), item('2', 'U2', '5V')], totals: { component_count: 2, total_quantity: 2, estimated_cost: 2, unpriced_items: 0, error_count: 0 } }) },
    notifications: { list: async () => [] },
  },
}));

class RO { observe() {} unobserve() {} disconnect() {} }
// React Flow measures the canvas; jsdom has no layout, so give it the bare minimum.
globalThis.ResizeObserver = RO as unknown as typeof ResizeObserver;
(globalThis as { DOMMatrixReadOnly?: unknown }).DOMMatrixReadOnly = class { m22 = 1 };

describe('project board route', () => {
  const open = async (url: string) => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={[url]}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
  };

  it('shows the board at /projects/<name>/bom', async () => {
    await open('/projects/projek-besar/bom');
    expect(await screen.findByRole('button', { name: /Add part/ }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to projects' })).toBeInTheDocument();
  });

  it('keeps the top bar to the project tools, and the view switch sits in the board toolbar', async () => {
    await open('/projects/projek-besar/bom');
    await screen.findByRole('button', { name: /Add part/ }, { timeout: 4000 });
    expect(screen.queryByRole('link', { name: /Get to know us/ })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument();
  });

  it('puts a board under the parts and opens its settings, and a rail opens its own', async () => {
    localStorage.removeItem('fs.listshare');
    await open('/projects/projek-besar/bom');
    await userEvent.click(await screen.findByRole('button', { name: 'Add board' }, { timeout: 4000 }));
    const panel = within(screen.getByRole('complementary', { name: 'Settings' }));
    expect(panel.getByRole('heading', { name: 'Main board' })).toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'Edit board name' })).toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'Close board settings' })).toBeInTheDocument();
    await userEvent.click(panel.getByRole('button', { name: 'Blue' }));
    expect(panel.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(panel.getByRole('button', { name: 'Add text on it' }));
    expect(within(screen.getByRole('complementary', { name: 'Settings' })).getByLabelText('Text')).toHaveValue('Projek Besar');

    fireEvent.click(screen.getAllByText('5V')[0]!); // a plain click: d3-drag cannot start a drag in jsdom
    const rail = within(screen.getByRole('complementary', { name: 'Settings' }));
    expect(rail.getByRole('heading', { name: '5V' })).toBeInTheDocument();
    expect(within(rail.getByRole('region', { name: 'Parts on this rail' })).getAllByRole('button', { name: /MPN/ })).toHaveLength(2);
    expect(rail.getByText('Move its parts to delete')).toBeInTheDocument();
    localStorage.clear();
  });

  it('offers Canvas and List, with a bar between them that snaps to one side', async () => {
    localStorage.removeItem('fs.listshare');
    await open('/projects/projek-besar/bom');
    await screen.findByRole('button', { name: /Add part/ }, { timeout: 4000 });
    expect(screen.queryByRole('button', { name: 'Split' })).not.toBeInTheDocument();
    const bar = screen.getByRole('separator', { name: /Resize the parts list/ });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(bar).toHaveAttribute('aria-valuenow', '100');
    expect(screen.queryByRole('button', { name: 'Auto-layout' })).not.toBeInTheDocument();
    bar.focus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeLessThan(100);
    await userEvent.keyboard('{Home}');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByRole('button', { name: 'Canvas' })).toHaveAttribute('aria-pressed', 'true');
    localStorage.removeItem('fs.listshare');
  });

  it('sends an old id link to the name address', async () => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
    render(
      <MemoryRouter initialEntries={[`/projects/${project.id}/bom`]}>
        <WorkspaceRoutes />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/projects/projek-besar/bom'), { timeout: 4000 });
  });

  it('says so when there is no such project', async () => {
    await open('/projects/nope/bom');
    expect(await screen.findByText('Project not found.', {}, { timeout: 4000 })).toBeInTheDocument();
  });
});
