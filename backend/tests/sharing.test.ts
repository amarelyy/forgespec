import { describe, expect, it } from 'vitest';
import { testApp } from './helpers';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('account profile', () => {
  it('sets a username and a picture, and keeps usernames unique', async () => {
    const { signup, as } = await testApp();
    const a = as((await signup('Ana')).token);
    const b = as((await signup('Ben')).token);

    const set = await a.put('/profile').send({ username: 'Ana.Builds', avatar: PIXEL });
    expect(set.status).toBe(200);
    expect(set.body.user).toMatchObject({ username: 'ana.builds', avatar: PIXEL });

    expect((await b.put('/profile').send({ username: 'ana.builds' })).body.error.code).toBe('USERNAME_TAKEN');
    expect((await b.put('/profile').send({ username: 'no spaces' })).status).toBe(422);
    expect((await b.put('/profile').send({ avatar: 'data:text/html;base64,PGI+' })).status).toBe(422);

    expect((await a.put('/profile').send({ avatar: null })).body.user.avatar).toBeNull();
  });

  it('changes the email, which then needs confirming again', async () => {
    const { signup, as } = await testApp();
    const a = as((await signup('Ana')).token);
    const taken = (await signup('Ben')).email;
    expect((await a.get('/profile')).body.user.email_verified).toBe(true);
    expect((await a.put('/profile').send({ email: taken })).body.error.code).toBe('EMAIL_TAKEN');
    const moved = await a.put('/profile').send({ email: 'ana.new@example.com' });
    expect(moved.body.user).toMatchObject({ email: 'ana.new@example.com', email_verified: false });
  });
});

describe('email verification before sharing', () => {
  it('blocks invitations until the emailed code is entered', async () => {
    const { signup, as, mailer } = await testApp();
    const owner = await signup('Owner', { verified: false });
    const friend = await signup('Friend');
    const me = as(owner.token);
    const project = (await me.post('/projects').send({ name: 'Rover' })).body.project;

    const blocked = await me.post(`/projects/${project.id}/invitations`).send({ user_id: friend.id, role: 'editor' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    expect((await me.post(`/projects/${project.id}/invite-links`).send({ role: 'editor' })).status).toBe(403);

    const sent = await me.post('/profile/verify-email/send');
    expect(sent.status).toBe(200);
    const code = mailer.sent.at(-1)!.body.match(/\d{6}/)![0];
    expect(sent.body.dev_code).toBe(code);
    expect((await me.post('/profile/verify-email/send')).status).toBe(429);

    const wrong = code === '000000' ? '111111' : '000000';
    expect((await me.post('/profile/verify-email').send({ code: wrong })).body.error.code).toBe('WRONG_CODE');
    const ok = await me.post('/profile/verify-email').send({ code });
    expect(ok.body.user.email_verified).toBe(true);

    expect((await me.post(`/projects/${project.id}/invitations`).send({ user_id: friend.id, role: 'editor' })).status).toBe(201);
  });
});

describe('invite links', () => {
  it('lets someone join with a link, once, until it is switched off', async () => {
    const { signup, as, api } = await testApp();
    const owner = as((await signup('Owner')).token);
    const guest = as((await signup('Guest')).token);
    const project = (await owner.post('/projects').send({ name: 'Drone' })).body.project;

    const made = await owner.post(`/projects/${project.id}/invite-links`).send({ role: 'editor' });
    expect(made.status).toBe(201);
    expect(made.body.url).toMatch(/\/join\/[0-9a-f]{64}$/);
    const token = made.body.token as string;

    const peek = await api.get(`/api/v1/invite-links/${token}`);
    expect(peek.body).toMatchObject({ project: { name: 'Drone' }, role: 'editor' });
    expect((await guest.get(`/projects/${project.id}`)).status).toBe(404);

    expect((await guest.post(`/invite-links/${token}/join`)).body).toEqual({ project_id: project.id, joined: true });
    expect((await guest.post(`/invite-links/${token}/join`)).body.joined).toBe(false);
    const members = (await owner.get(`/projects/${project.id}/members`)).body.members;
    expect(members.find((m: { name: string }) => m.name === 'Guest').role).toBe('editor');

    const [link] = (await owner.get(`/projects/${project.id}/invite-links`)).body.links;
    expect(link.uses).toBe(1);
    expect((await guest.delete(`/projects/${project.id}/invite-links/${link.id}`)).status).toBe(403);
    expect((await owner.delete(`/projects/${project.id}/invite-links/${link.id}`)).status).toBe(204);
    expect((await api.get(`/api/v1/invite-links/${token}`)).status).toBe(404);
    expect((await owner.post(`/projects/${project.id}/invite-links`).send({ role: 'admin' })).status).toBe(422);
  });
});
