import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const item = (id: string, extra: Record<string, unknown> = {}) => ({ item_id: id, component_id: 'c', mpn: `MPN-${id}`, name: 'Part', manufacturer: 'Acme', category: 'mcu', quantity: 1, unit_price: 2, designator: `U${id}`, rail: '5V', status: 'active', specs: {}, ...extra });
const v = (id: string, number: number, summary: string) => ({ id, number, summary, created_at: new Date().toISOString(), author_id: 'u1', author_name: 'Ana Lee', item_count: 2 });
const state = vi.hoisted(() => ({ compare: vi.fn(), commit: vi.fn(async () => ({ id: 'v3', number: 3, summary: 'x' })) }));

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [{ id: 'p1', name: 'Robot', description: '', role: 'admin', created_at: '1', metrics: { component_count: 1, estimated_cost: 0, error_count: 0 } }] },
    notifications: { list: async () => [] },
    versions: { list: async () => [v('v2', 2, 'Swap the regulator'), v('v1', 1, 'Initial version')], compare: state.compare, commit: state.commit },
  },
}));

state.compare.mockImplementation(async (_p: string, from: string, to: string) => ({
  from: { label: from, version: null },
  to: { label: to, version: null },
  summary: '',
  added: [item('3')],
  removed: [item('1')],
  modified: [{ item_id: '2', mpn: 'MPN-2', name: 'Part', changes: [{ field: 'quantity', previous: 1, current: 4 }], previous: item('2'), current: item('2', { quantity: 4 }) }],
  unchanged: 5,
}));

describe('version history', () => {
  it('lists commits and compares two versions side by side', async () => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={['/projects/robot/history']}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
    const commits = within(await screen.findByRole('complementary', { name: 'Commits' }, { timeout: 4000 }));
    expect(commits.getByText('Swap the regulator')).toBeInTheDocument();
    expect(commits.getAllByText(/Ana Lee/)).toHaveLength(2);
    // Opens on what changed since the last commit.
    expect(state.compare).toHaveBeenLastCalledWith('p1', 'v2', 'working');
    expect(await screen.findByText('+1 added')).toBeInTheDocument();
    expect(screen.getByText('5 unchanged')).toBeInTheDocument();
    const table = within(screen.getByRole('table'));
    expect(table.getByText('MPN-3')).toBeInTheDocument();
    expect(table.getByText('MPN-1')).toBeInTheDocument();
    expect(table.getByText('4', { selector: 'ins' })).toBeInTheDocument();

    await userEvent.click(commits.getByRole('button', { name: /v2: Swap the regulator/ }));
    expect(state.compare).toHaveBeenLastCalledWith('p1', 'v1', 'v2');
  });

  it('commits the current board', async () => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={['/projects/robot/history']}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /Commit current board/ }, { timeout: 4000 }));
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.type(dialog.getByLabelText(/What changed/), 'More LEDs');
    await userEvent.click(dialog.getByRole('button', { name: 'Commit' }));
    expect(state.commit).toHaveBeenCalledWith('p1', 'More LEDs');
  });
});
