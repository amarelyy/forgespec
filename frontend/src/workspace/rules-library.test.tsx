import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const project = (id: string, name: string, role = 'admin') => ({ id, name, description: '', role, created_at: id, metrics: { component_count: 0, estimated_cost: 0, error_count: 0 } });
const rule = (id: string, name: string, category: string, extra: Record<string, unknown>) => ({ id, project_id: null, name, description: '', category, severity: 'warning', kind: 'single', applies_a: '', applies_b: '', formula: 'a.quantity > 0', enabled: true, builtin: false, created_at: '', updated_at: '', ...extra });
const state = vi.hoisted(() => ({ setActive: vi.fn(async () => ({ summary: {}, report: {} })), createLibrary: vi.fn(async () => ({})) }));

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [project('1', 'Plane'), project('2', 'Boat'), project('3', 'Shared', 'viewer')] },
    notifications: { list: async () => [] },
    rules: {
      library: async () => [
        rule('v1', 'Supply voltage', 'voltage', { builtin: true, project_ids: ['1', '2', '3'] }),
        rule('a1', 'Wing loading', 'Aerodynamics', { created_by: 'u1', project_ids: ['1'] }),
      ],
      setActive: state.setActive,
      createLibrary: state.createLibrary,
      check: async () => ({ valid: true, errors: [] }),
      builderMeta: async () => ({ attributes: [], kinds: [], functions: [], operators: [] }),
    },
  },
}));

const open = async () => {
  const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
  render(
    <MemoryRouter initialEntries={['/rules']}>
      <WorkspaceRoutes />
    </MemoryRouter>,
  );
  return within((await screen.findByRole('heading', { name: 'Aerodynamics' }, { timeout: 4000 })).closest('section')!);
};

describe('rule library', () => {
  it('stays in the main menu next to Projects', async () => {
    await open();
    expect(screen.getByRole('link', { name: 'Rules' })).toHaveAttribute('href', '/rules');
  });

  it('ticks a rule into a project', async () => {
    const group = await open();
    await userEvent.click(group.getByText(/Used in 1 of 3 projects/));
    // The picked rule opens in the panel beside the list.
    const pane = within(screen.getByRole('complementary', { name: 'Rule details' }));
    const boat = pane.getByRole('checkbox', { name: 'Boat' });
    expect(pane.getByRole('checkbox', { name: 'Plane' })).toBeChecked();
    expect(pane.getByRole('checkbox', { name: 'Shared' })).toBeDisabled(); // view only there
    await userEvent.click(boat);
    expect(state.setActive).toHaveBeenCalledWith('2', 'a1', true);
    expect(boat).toBeChecked();
  });

  it('adds a rule to the library without putting it in a project', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/Tick the projects that should use it/)).toBeInTheDocument();
    await userEvent.type(dialog.getByLabelText('Name'), 'Light');
    await userEvent.type(dialog.getByLabelText('Must be true'), 'a.quantity < 9');
    await userEvent.click(dialog.getByRole('button', { name: 'Add rule' }));
    expect(state.createLibrary).toHaveBeenCalledWith(expect.objectContaining({ name: 'Light' }));
  });
});
