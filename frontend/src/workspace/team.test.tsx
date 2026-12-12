import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  verified: false,
  createLink: vi.fn(async () => ({ link: { id: 'l1', role: 'editor', uses: 0, expires_at: '2026-12-20T00:00:00Z' }, url: 'x', token: 'abc123' })),
}));
const project = { id: 'p1', name: 'Rover', description: '', role: 'admin', owner_id: 'u1', created_at: '', updated_at: '' };

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => ({ id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '', email_verified: state.verified }) },
    projects: { list: async () => [project], get: async () => project, templates: async () => [] },
    team: {
      members: async () => [{ user_id: 'u1', name: 'Ana', email: 'a@b.co', role: 'admin', avatar: null, username: 'ana' }],
      search: async () => [],
      pendingInvitations: async () => [],
      inviteLinks: async () => [],
      createInviteLink: state.createLink,
    },
    notifications: { list: async () => [], markRead: async () => undefined },
  },
}));

const open = async () => {
  const { default: WorkspaceRoutes } = await import('./WorkspaceRoutes');
  render(
    <MemoryRouter initialEntries={['/projects/rover/team']}>
      <WorkspaceRoutes />
    </MemoryRouter>,
  );
};

describe('Team page', () => {
  beforeEach(() => state.createLink.mockClear());

  it('asks for a verified email before showing the invite tools', async () => {
    state.verified = false;
    await open();
    expect(await screen.findByText('Verify your email to invite people')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send code to email' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create invite link' })).not.toBeInTheDocument();
    expect(await screen.findByText('@ana')).toBeInTheDocument();
  });

  it('confirms before making a link, then shows it once to copy', async () => {
    state.verified = true;
    await open();
    await userEvent.click(await screen.findByRole('button', { name: 'Create invite link' }));
    expect(state.createLink).not.toHaveBeenCalled();
    expect(screen.getByText(/Anyone with this link can join/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create link' }));
    expect(state.createLink).toHaveBeenCalledWith('p1', 'editor');
    expect(await screen.findByDisplayValue(/\/join\/abc123$/)).toBeInTheDocument();
  });
});
