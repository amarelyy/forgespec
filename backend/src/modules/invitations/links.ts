import { Router } from 'express';
import { z } from 'zod';
import { AppContext } from '../../context';
import { many, one } from '../../db/pool';
import { notFound } from '../../lib/errors';
import { newId, newToken, sha256 } from '../../lib/ids';
import { parse } from '../../lib/validate';
import { projectAccess, requireAuth, userId } from '../../middleware/auth';
import { audit } from '../audit/service';
import { requireVerified } from '../auth/service';
import { notify } from '../notifications/service';

const role = z.enum(['viewer', 'editor']);
const LINK_DAYS = 7;

interface LinkRow {
  id: string;
  project_id: string;
  created_by: string;
  role: string;
  expires_at: string;
  revoked: boolean;
  project_name: string;
  inviter_name: string;
}

/**
 * Invite links: an admin makes a link with a role, shares it anywhere, and whoever opens it joins the project once
 * they are signed in (making an account first if they have none). Links last 7 days and can be switched off.
 * Only the hash of the token is stored, so a link can be shown once, when it is made.
 */
export function inviteLinkRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;
  const admin = projectAccess(db, 'admin');

  const live = async (token: string) =>
    one<LinkRow>(
      db,
      `select l.id, l.project_id, l.created_by, l.role, l.expires_at, l.revoked, p.name as project_name, u.name as inviter_name
         from project_invite_links l join projects p on p.id = l.project_id join users u on u.id = l.created_by
        where l.token_hash = $1`,
      [sha256(token)],
    ).then((l) => (l && !l.revoked && new Date(l.expires_at) > new Date() ? l : undefined));

  r.get('/projects/:id/invite-links', admin, async (req, res) => {
    res.json({
      links: await many(
        db,
        `select l.id, l.role, l.uses, l.expires_at, l.created_at, u.name as created_by_name
           from project_invite_links l join users u on u.id = l.created_by
          where l.project_id = $1 and not l.revoked and l.expires_at > now() order by l.created_at desc, l.id`,
        [req.params.id as string],
      ),
    });
  });

  r.post('/projects/:id/invite-links', admin, async (req, res) => {
    const { role: linkRole } = parse(z.object({ role }), req.body);
    await requireVerified(ctx, userId(req));
    const projectId = req.params.id as string;
    const token = newToken();
    const id = newId();
    const expires = new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString();
    await db.tx(async (q) => {
      await q.query('insert into project_invite_links (id, project_id, created_by, role, token_hash, expires_at) values ($1,$2,$3,$4,$5,$6)', [
        id,
        projectId,
        userId(req),
        linkRole,
        sha256(token),
        expires,
      ]);
      await audit(q, { projectId, userId: userId(req), action: 'member.link_created', entity: 'invite_link', entityId: id, detail: { role: linkRole } });
    });
    res.status(201).json({ link: { id, role: linkRole, uses: 0, expires_at: expires }, token, url: `${ctx.config.appUrl}/join/${token}` });
  });

  r.delete('/projects/:id/invite-links/:lid', admin, async (req, res) => {
    const { rowCount } = await db.query('update project_invite_links set revoked = true where id = $1 and project_id = $2 and not revoked', [req.params.lid as string, req.params.id as string]);
    if (!rowCount) throw notFound('Invite link', 'LINK_NOT_FOUND');
    res.status(204).end();
  });

  // What the link leads to, so the join page can say it before anyone signs in.
  r.get('/invite-links/:token', async (req, res) => {
    const link = await live(req.params.token as string);
    if (!link) throw notFound('Invite link (it may have expired or been switched off)', 'LINK_NOT_FOUND');
    res.json({ project: { name: link.project_name }, invited_by: link.inviter_name, role: link.role, expires_at: link.expires_at });
  });

  r.post('/invite-links/:token/join', requireAuth, async (req, res) => {
    const link = await live(req.params.token as string);
    if (!link) throw notFound('Invite link (it may have expired or been switched off)', 'LINK_NOT_FOUND');
    const me = userId(req);
    if (await one(db, 'select 1 from project_members where project_id = $1 and user_id = $2', [link.project_id, me])) {
      return void res.json({ project_id: link.project_id, joined: false });
    }
    await db.tx(async (q) => {
      await q.query('insert into project_members (project_id, user_id, role) values ($1,$2,$3)', [link.project_id, me, link.role]);
      await q.query('update project_invite_links set uses = uses + 1 where id = $1', [link.id]);
      await audit(q, { projectId: link.project_id, userId: me, action: 'member.joined_by_link', entity: 'invite_link', entityId: link.id, detail: { role: link.role } });
    });
    const who = await one<{ name: string }>(db, 'select name from users where id = $1', [me]);
    await notify(ctx, {
      userIds: [link.created_by],
      projectId: link.project_id,
      type: 'invitation_accepted',
      title: `${who?.name ?? 'Someone'} joined ${link.project_name} with your invite link`,
      body: `They joined as ${link.role}.`,
    });
    res.status(201).json({ project_id: link.project_id, joined: true });
  });

  return r;
}
