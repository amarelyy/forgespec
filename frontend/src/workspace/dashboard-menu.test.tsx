import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '', email_verified: true };
const project = (id: string, name: string, role: string) => ({ id, name, description: '', role, created_at: `2026-01-0${id}`, metrics: { component_count: 1, estimated_cost: 11.2, error_count: 0 } });
const state = vi.hoisted(() => ({ remove: vi.fn(async () => undefined), send: vi.fn(async () => ({})), accept: vi.fn(async () => ({ invitation: { id: 'i1', status: 'accepted', role: 'editor' }, project_id: 'p9' })) }));

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [project('1', 'Big robot', 'admin'), project('2', 'Shared', 'editor')], remove: state.remove, templates: async () => [] },
    team: {
      search: async () => [{ id: 'u2', name: 'Budi', email: 'budi@x.co', state: null }],
      pendingInvitations: async () => [],
      sendInvitation: state.send,
      cancelInvitation: async () => undefined,
      inviteLinks: async () => [],
    },
    invitations: { accept: state.accept, decline: async () => undefined },
    notifications: {
      list: async () => [{ id: 'n1', type: 'invitation', title: 'Invitation', body: 'Budi invited you', read: false, created_at: '2026-01-01', project_id: null, invitation_id: 'i1', invitation_status: 'pending', invitation_role: 'editor' }],
      markRead: async () => undefined,
    },
  },
}));

const open = async () => {
  const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <WorkspaceRoutes />
    </MemoryRouter>,
  );
  await screen.findByText('Big robot', undefined, { timeout: 4000 });
};

describe('project card menu', () => {
  beforeEach(() => vi.clearAllMocks());

  it('only offers the menu on projects you administer', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Options for Big robot' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Options for Shared' })).not.toBeInTheDocument();
  });

  it('deletes only after the project name is typed', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Options for Big robot' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const go = screen.getByRole('button', { name: 'Delete project' });
    expect(go).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Project name'), 'Big rob');
    expect(go).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Project name'), 'ot');
    await userEvent.click(go);
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith('1'));
    await waitFor(() => expect(screen.queryByText('Big robot')).not.toBeInTheDocument());
  });

  it('finds a user and sends an invitation', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Options for Big robot' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Add collaborators' }));
    await userEvent.type(screen.getByRole('searchbox'), 'bu');
    await userEvent.click(await screen.findByRole('button', { name: 'Invite' }));
    expect(state.send).not.toHaveBeenCalled(); // asks first
    await userEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    expect(state.send).toHaveBeenCalledWith('1', 'u2', 'editor');
  });

  it('answers an invitation from the bell', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(state.accept).toHaveBeenCalledWith('i1');
    expect(await screen.findByText('Accepted')).toBeInTheDocument();
  });
});
