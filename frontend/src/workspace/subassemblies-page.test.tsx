import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const project = { id: 'p1', name: 'Robot', description: '', role: 'admin', created_at: '1', metrics: { component_count: 2, estimated_cost: 0, error_count: 0 } };
const sa = (id: string, name: string, preview: { designator: string; mpn: string; rail: string }[]) => ({ id, name, description: '', created_at: '2026-01-02T00:00:00Z', source_project_id: 'p1', item_count: preview.length, preview });
const item = (id: string, d: string, rail: string) => ({ id, project_id: 'p1', component_id: 'c', quantity: 1, designator: d, rail, extra_rails: [], component: { mpn: `MPN${id}`, name: 'Part' }, specs: {}, compatibility: { status: 'ok', issues: [] } });
const state = vi.hoisted(() => ({ create: vi.fn(async () => ({ sub_assembly_id: 's9', item_count: 1 })) }));

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [project] },
    notifications: { list: async () => [] },
    bom: { list: async () => ({ items: [item('1', 'U1', '5V'), item('2', 'U2', '3V3')], totals: {} }) },
    subAssemblies: {
      list: async () => [sa('s1', 'Buck stage', [{ designator: 'U1', mpn: 'LM2596', rail: '5V' }]), sa('s2', 'Sensor pod', [{ designator: 'U3', mpn: 'BME280', rail: '3V3' }])],
      create: state.create,
      remove: async () => ({}),
    },
  },
}));

const open = async () => {
  const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
  render(
    <MemoryRouter initialEntries={['/projects/robot/sub-assemblies']}>
      <WorkspaceRoutes />
    </MemoryRouter>,
  );
};

describe('sub-assemblies page', () => {
  it('shows the saved list, and the picked one with its parts by rail', async () => {
    await open();
    expect(await screen.findByRole('article', { name: 'Buck stage' }, { timeout: 4000 })).toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search sub-assemblies' }), 'bme');
    const list = within(screen.getByRole('complementary', { name: 'Saved sub-assemblies' }));
    expect(list.queryByText('Buck stage')).not.toBeInTheDocument();
    await userEvent.click(list.getByRole('button', { name: /Sensor pod/ }));
    const detail = within(screen.getByRole('article', { name: 'Sensor pod' }));
    expect(detail.getByText('BME280')).toBeInTheDocument();
    expect(detail.getByRole('button', { name: /Add to Robot/ })).toBeInTheDocument();
  });

  it('saves a whole rail picked with one tick', async () => {
    await open();
    await userEvent.click(await screen.findByRole('tab', { name: /Save from this project/ }, { timeout: 4000 }));
    await userEvent.click(screen.getByRole('checkbox', { name: '5V' }));
    expect(screen.getByText('1 part selected')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Name'), 'Power');
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 part' }));
    expect(state.create).toHaveBeenCalledWith('p1', expect.objectContaining({ name: 'Power', item_ids: ['1'] }));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved "Power"');
  });
});
