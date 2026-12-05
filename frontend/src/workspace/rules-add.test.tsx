import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
const list = () => within(screen.getByRole('region', { name: 'Rule list' }));


const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const rule = (id: string, name: string, category: string, builtin = true) => ({ id, project_id: builtin ? null : 'p1', name, description: '', category, severity: 'error', kind: 'single', applies_a: '', applies_b: '', formula: 'a.quantity > 0', enabled: true, builtin, created_at: '', updated_at: '' });
const state = vi.hoisted(() => ({ create: vi.fn(async () => ({})), setActive: vi.fn(async () => ({ summary: {}, report: null })) }));

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [{ id: 'p1', name: 'Robot', description: '', role: 'admin', created_at: '1', metrics: { component_count: 1, estimated_cost: 0, error_count: 0 } }] },
    notifications: { list: async () => [] },
    rules: {
      forProject: async () => ({ prebuilt: [rule('v1', 'Supply voltage', 'voltage')], custom: [rule('c1', 'Wing loading', 'Aerodynamics', false), { ...rule('l1', 'Bus speed', 'Aerodynamics', false), project_id: null, active: false }] }),
      setActive: state.setActive,
      report: async () => ({
        summary: { errors: 1, warnings: 0, passed: 0, skipped: 0 },
        errors: [{ rule_id: 'c1', rule_name: 'Wing loading', severity: 'error', status: 'failed', message: 'Too heavy', attributes: [], items: [{ id: 'i1', mpn: 'M1', designator: 'U1' }] }],
        warnings: [], passed: [], skipped: [], evaluated_at: '',
      }),
      evaluate: async () => ({ summary: {}, report: { summary: { errors: 0, warnings: 0, passed: 1, skipped: 0 }, errors: [], warnings: [], passed: [], skipped: [], evaluated_at: '' } }),
      builderMeta: async () => ({ attributes: [{ key: 'quantity', label: 'Quantity', type: 'number', group: 'item', description: '' }], kinds: [], functions: ['abs(x)'], operators: [] }),
      check: async () => ({ valid: true, errors: [] }),
      createCustom: state.create,
    },
  },
}));

describe('project rules page', () => {
  it('groups a custom rule under its own name and shows what it found on the board', async () => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={['/projects/robot/compatibility']}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
    const group = await screen.findByRole('heading', { name: 'Aerodynamics' }, { timeout: 4000 });
    const card = within(group.closest('section')!);
    expect(card.getByText('Wing loading')).toBeInTheDocument();
    expect(card.getByText(/Too heavy/)).toBeInTheDocument();
    expect(card.getByRole('link', { name: 'U1' })).toHaveAttribute('href', '/projects/robot/bom?part=i1');
  });

  it('filters to failing rules with the tiles on top', async () => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={['/projects/robot/rules']}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
    await screen.findAllByText('Supply voltage', {}, { timeout: 4000 });
    await userEvent.click(screen.getByRole('button', { name: /1 Errors/ }));
    expect(list().queryByText('Supply voltage')).not.toBeInTheDocument();
    expect(list().getByText('Wing loading')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /1 Errors/ }));
    expect(list().getByText('Supply voltage')).toBeInTheDocument();
  });

  it('adds a rule in a new group', async () => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={['/projects/robot/compatibility']}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Add rule' }, { timeout: 4000 }));
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.selectOptions(dialog.getByLabelText('Group'), 'New group...');
    await userEvent.type(dialog.getByLabelText('Group name'), 'Thermal limits');
    await userEvent.type(dialog.getByLabelText('Name'), 'Hot part');
    await userEvent.type(dialog.getByLabelText('Must be true'), 'a.quantity > 0');
    await userEvent.click(dialog.getByRole('button', { name: 'Check formula' }));
    expect(await screen.findByText('The formula is valid.')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Add rule' }));
    expect(state.create).toHaveBeenCalledWith('p1', expect.objectContaining({ name: 'Hot part', category: 'Thermal limits', formula: 'a.quantity > 0' }));
  });

  it('keeps global rules the project does not use apart, and adds one', async () => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={['/projects/robot/rules']}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
    await screen.findAllByText('Wing loading', {}, { timeout: 4000 });
    expect(list().queryByText('Bus speed')).not.toBeInTheDocument();
    expect(screen.getByText('Made in this project')).toBeInTheDocument();
    expect(screen.getAllByText('Built in')[0]).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Available to add/ }));
    expect(list().getByText('Bus speed')).toBeInTheDocument();
    expect(screen.getAllByText('Your library')[0]).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use Bus speed in this project' }));
    expect(state.setActive).toHaveBeenCalledWith('p1', 'l1', true);
    expect(screen.getByRole('status')).toHaveTextContent(/now used in this project/);
  });
});
