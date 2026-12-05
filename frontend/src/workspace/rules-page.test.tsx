import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
const list = () => within(screen.getByRole('region', { name: 'Rule list' }));


const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const rule = (id: string, name: string, category: string, extra: Record<string, unknown> = {}) => ({
  id, project_id: null, name, description: `${name} description`, category, severity: 'error', kind: 'pair', applies_a: '', applies_b: '', formula: 'a.x < b.y', enabled: true, builtin: true, created_at: '', updated_at: '', ...extra,
});

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [{ id: 'p1', name: 'Robot', description: '', role: 'admin', created_at: '1', metrics: { component_count: 0, estimated_cost: 0, error_count: 0 } }] },
    notifications: { list: async () => [] },
    rules: {
      report: async () => ({ summary: { errors: 0, warnings: 0, passed: 0, skipped: 0 }, errors: [], warnings: [], passed: [], skipped: [], evaluated_at: '' }),
      forProject: async () => ({ custom: [], prebuilt: [
        rule('v1', 'Supply voltage within input range', 'voltage'),
        rule('v2', 'Supply range is valid', 'voltage', { severity: 'warning' }),
        rule('c1', 'Supply current budget', 'current'),
        rule('p1', 'Component fits on board', 'physical', { severity: 'warning' }),
      ] }),
    },
  },
}));

describe('rules page', () => {
  const open = async () => {
    const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
    render(
      <MemoryRouter initialEntries={['/projects/robot/compatibility']}>
        <WorkspaceRoutes />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: 'Voltage' }, { timeout: 4000 });
  };

  it('lists the rules under the group they are about', async () => {
    await open();
    const voltage = within(screen.getByRole('heading', { name: 'Voltage' }).closest('section')!);
    expect(voltage.getByText('Supply voltage within input range')).toBeInTheDocument();
    expect(voltage.getByText('Supply range is valid')).toBeInTheDocument();
    expect(voltage.queryByText('Supply current budget')).not.toBeInTheDocument();
    expect(within(screen.getByRole('heading', { name: 'Current' }).closest('section')!).getByText('Supply current budget')).toBeInTheDocument();
    expect(within(screen.getByRole('heading', { name: 'Physical fit' }).closest('section')!).getByText('Component fits on board')).toBeInTheDocument();
  });

  it('narrows the list with search and with the group buttons', async () => {
    await open();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search rules' }), 'budget');
    expect(screen.queryByRole('heading', { name: 'Voltage' })).not.toBeInTheDocument();
    expect(list().getByText('Supply current budget')).toBeInTheDocument();

    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search rules' }));
    await userEvent.click(screen.getByRole('button', { name: 'Physical fit' }));
    expect(screen.queryByRole('heading', { name: 'Voltage' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Physical fit' })).toBeInTheDocument();
  });
});
