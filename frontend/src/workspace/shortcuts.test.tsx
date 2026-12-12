import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const project = { id: 'p1', owner_id: 'u1', name: 'Robot', description: '', created_at: '1', updated_at: '1', role: 'admin', metrics: { component_count: 1, estimated_cost: 1, error_count: 0 } };
const item = (id: string, d: string) => ({
  id, project_id: 'p1', component_id: 'c' + id, quantity: 2, unit_price: 1, unit_price_override: null, line_total: 1, supplier_url: '', designator: d, rail: '5V', extra_rails: [] as string[], notes: '', status: 'active',
  created_at: '', updated_at: '', component: { id: 'c' + id, mpn: 'MPN' + id, manufacturer: 'M', name: 'N', category: 'other', package_type: '', datasheet_url: '', lifecycle_status: 'active', stock: 1, source: 'x', supply_risk: { level: 'none', reasons: [] } },
  specs: {}, compatibility: { status: 'ok', issues: [] },
});
const state = vi.hoisted(() => ({
  add: vi.fn(async () => ({ item: { id: 'new', designator: 'U2' } })),
  remove: vi.fn(async () => ({})),
  update: vi.fn(async () => ({})),
}));

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [project], get: async () => project },
    bom: { list: async () => ({ items: [item('1', 'U1')], totals: { component_count: 1, total_quantity: 2, estimated_cost: 2, unpriced_items: 0, error_count: 0 } }), add: state.add, remove: state.remove, update: state.update },
    notifications: { list: async () => [] },
  },
}));

describe('board shortcuts', () => {
  const open = async () => {
    localStorage.setItem('fs.listshare', '1'); // list only: no canvas to measure in jsdom
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={['/projects/robot/bom']}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'MPN1' }, { timeout: 4000 }));
  };

  it('duplicates, deletes and undoes from the keyboard', async () => {
    await open();
    await userEvent.keyboard('{Control>}d{/Control}');
    await waitFor(() => expect(state.add).toHaveBeenCalledWith('p1', expect.objectContaining({ component_id: 'c1', rail: '5V', quantity: 2, designator: 'U2' })));

    await userEvent.click(screen.getByRole('button', { name: 'MPN1' }));
    await userEvent.keyboard('{Delete}');
    expect(state.remove).toHaveBeenCalledWith('p1', '1');
    expect(await screen.findByText(/Deleted U1/)).toBeInTheDocument();
    await userEvent.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(state.update).toHaveBeenCalledWith('p1', '1', { status: 'active' }));
  });

  it('lists the shortcuts with ?', async () => {
    await open();
    await userEvent.keyboard('?');
    const dialog = within(screen.getByRole('dialog', { name: 'Keyboard shortcuts' }));
    expect(dialog.getByText('Duplicate')).toBeInTheDocument();
    expect(dialog.getByText('Rotate a quarter turn clockwise')).toBeInTheDocument();
    localStorage.removeItem('fs.listshare');
  });
});
