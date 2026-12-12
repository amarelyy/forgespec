import { Router } from 'express';
import { z } from 'zod';
import { AppContext } from '../../context';
import { many, one } from '../../db/pool';
import { conflict, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse } from '../../lib/validate';
import { projectAccess, requireAuth, userId } from '../../middleware/auth';
import { audit } from '../audit/service';
import { requireVerified } from '../auth/service';
import { notify } from '../notifications/service';

const role = z.enum(['viewer', 'editor', 'admin']);

interface InvitationRow {
  id: string;
  project_id: string;
  inviter_id: string;
  invitee_id: string;
  role: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  project_name: string;
}

/**
 * Working together on a project: an admin finds a registered user, sends an invitation, and the invitee gets a
 * notification (and an email, if mail is set up) where they accept or decline. Nobody is added until they accept.
 */
export function invitationRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;
  const admin = projectAccess(db, 'admin');

  // Search the accounts that already exist, by name or email. Admin only, at least 2 characters, a handful of results.
  r.get('/projects/:id/collaborator-search', admin, async (req, res) => {
    const { q } = parse(z.object({ q: z.string().trim().min(2).max(60) }), req.query);
    const projectId = req.params.id as string;
    const term = q.toLowerCase().replace(/[%_\\]/g, '');
    if (term.length < 2) return void res.json({ users: [] });
    const like = `%${term}%`;
    const [found, members, invited] = await Promise.all([
      many<{ id: string; name: string; email: string }>(db, 'select id, name, email from users where id <> $2 and (lower(name) like $1 or lower(email) like $1) order by name, id limit 8', [like, userId(req)]),
      many<{ user_id: string }>(db, 'select user_id from project_members where project_id = $1', [projectId]),
      many<{ invitee_id: string }>(db, `select invitee_id from project_invitations where project_id = $1 and status = 'pending'`, [projectId]),
    ]);
    const isMember = new Set(members.map((m) => m.user_id));
    const isInvited = new Set(invited.map((i) => i.invitee_id));
    res.json({ users: found.map((u) => ({ ...u, state: isMember.has(u.id) ? 'member' : isInvited.has(u.id) ? 'invited' : null })) });
  });

  r.get('/projects/:id/invitations', admin, async (req, res) => {
    res.json({
      invitations: await many(
        db,
        `select i.id, i.role, i.status, i.created_at, u.id as user_id, u.name, u.email
           from project_invitations i join users u on u.id = i.invitee_id
          where i.project_id = $1 and i.status = 'pending' order by i.created_at, i.id`,
        [req.params.id as string],
      ),
    });
  });

  r.post('/projects/:id/invitations', admin, async (req, res) => {
    const { user_id, role: newRole } = parse(z.object({ user_id: z.string().min(1), role }), req.body);
    const projectId = req.params.id as string;
    await requireVerified(ctx, userId(req));
    const invitee = await one<{ id: string; name: string; email: string }>(db, 'select id, name, email from users where id = $1', [user_id]);
    if (!invitee) throw notFound('User', 'USER_NOT_FOUND');
    if (await one(db, 'select 1 from project_members where project_id = $1 and user_id = $2', [projectId, invitee.id])) throw conflict('ALREADY_MEMBER', 'That user is already on this project');
    if (await one(db, `select 1 from project_invitations where project_id = $1 and invitee_id = $2 and status = 'pending'`, [projectId, invitee.id])) throw conflict('ALREADY_INVITED', 'That user already has a pending invitation');

    const id = newId();
    const [project, inviter] = await Promise.all([
      one<{ name: string }>(db, 'select name from projects where id = $1', [projectId]),
      one<{ name: string }>(db, 'select name from users where id = $1', [userId(req)]),
    ]);
    await db.tx(async (q) => {
      await q.query('insert into project_invitations (id, project_id, inviter_id, invitee_id, role) values ($1,$2,$3,$4,$5)', [id, projectId, userId(req), invitee.id, newRole]);
      await audit(q, { projectId, userId: userId(req), action: 'member.invite_sent', entity: 'invitation', entityId: id, detail: { email: invitee.email, role: newRole } });
    });
    await notify(ctx, {
      userIds: [invitee.id],
      projectId,
      type: 'invitation',
      invitationId: id,
      title: `${inviter?.name ?? 'Someone'} invited you to ${project?.name ?? 'a project'}`,
      body: `You would join as ${newRole}. Open ForgeSpec and accept or decline from your notifications.`,
    });
    res.status(201).json({ invitation: { id, user_id: invitee.id, name: invitee.name, email: invitee.email, role: newRole, status: 'pending' } });
  });

  r.delete('/projects/:id/invitations/:iid', admin, async (req, res) => {
    const { rowCount } = await db.query(`update project_invitations set status = 'cancelled', responded_at = now() where id = $1 and project_id = $2 and status = 'pending'`, [req.params.iid as string, req.params.id as string]);
    if (!rowCount) throw notFound('Pending invitation', 'INVITATION_NOT_FOUND');
    res.status(204).end();
  });

  const respond = (accept: boolean) => async (req: any, res: any) => {
    const me = userId(req);
    const inv = await one<InvitationRow>(
      db,
      'select i.id, i.project_id, i.inviter_id, i.invitee_id, i.role, i.status, p.name as project_name from project_invitations i join projects p on p.id = i.project_id where i.id = $1 and i.invitee_id = $2',
      [req.params.iid as string, me],
    );
    if (!inv) throw notFound('Invitation', 'INVITATION_NOT_FOUND');
    if (inv.status !== 'pending') throw conflict('INVITATION_CLOSED', `This invitation was already ${inv.status}`);
    const status = accept ? 'accepted' : 'declined';
    await db.tx(async (q) => {
      await q.query('update project_invitations set status = $2, responded_at = now() where id = $1', [inv.id, status]);
      if (accept && !(await one(q, 'select 1 from project_members where project_id = $1 and user_id = $2', [inv.project_id, me]))) {
        await q.query('insert into project_members (project_id, user_id, role) values ($1,$2,$3)', [inv.project_id, me, inv.role]);
      }
      await q.query('update notifications set read = true where invitation_id = $1', [inv.id]);
      await audit(q, { projectId: inv.project_id, userId: me, action: accept ? 'member.invite_accepted' : 'member.invite_declined', entity: 'invitation', entityId: inv.id, detail: { role: inv.role } });
    });
    const who = await one<{ name: string }>(db, 'select name from users where id = $1', [me]);
    await notify(ctx, {
      userIds: [inv.inviter_id],
      projectId: inv.project_id,
      type: accept ? 'invitation_accepted' : 'invitation_declined',
      title: `${who?.name ?? 'Someone'} ${accept ? 'accepted' : 'declined'} your invitation to ${inv.project_name}`,
      body: accept ? `They joined as ${inv.role}.` : '',
    });
    res.json({ invitation: { id: inv.id, status, role: inv.role }, project_id: inv.project_id });
  };
  r.post('/invitations/:iid/accept', requireAuth, respond(true));
  r.post('/invitations/:iid/decline', requireAuth, respond(false));

  return r;
}
