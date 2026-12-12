import { useEffect, useState } from 'react';
import type { CollaboratorHit, InviteLink, PendingInvitation, Project, Role } from '../index';
import { errorText, useSession } from './context';
import { WsIcon } from './icons';
import { useProject } from './projects';
import { EmailCheck, Members } from './Settings';

const ROLE_LABEL: Record<Role, string> = { viewer: 'Viewer', editor: 'Editor', admin: 'Admin' };
const ROLE_HINT: Record<Role, string> = {
  viewer: 'can look at the BOM',
  editor: 'can change the BOM',
  admin: 'can also manage the team',
};
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Team: who works on this project, and the two ways to bring someone in (an invitation or a link). */
export function Team() {
  const { api } = useSession();
  const id = useProject()?.id;
  const [project, setProject] = useState<Project | null>(null);

  useEffect(() => {
    if (id) api.projects.get(id).then(setProject, () => undefined);
  }, [api, id]);

  if (!project) return <section className="ws-page"><p className="ws-muted">Loading...</p></section>;
  const admin = project.role === 'admin';

  return (
    <section className="ws-page tm-page">
      <div className="ws-pagehead">
        <h1>Team</h1>
      </div>
      {admin && <InviteTools project={project} />}
      <div className="tm-members">
        <Members project={project} withAdd={false} />
      </div>
    </section>
  );
}

/** Invite by name, or make a link. Both need a verified email; until then the email check takes their place. */
export function InviteTools({ project }: { project: Project }) {
  const { user } = useSession();
  if (!user.email_verified) {
    return (
      <div className="tm-gate">
        <EmailCheck />
      </div>
    );
  }
  return (
    <div className="tm-tools">
      <PeopleInvite project={project} />
      <LinkInvite project={project} />
    </div>
  );
}

/** Find people who already have an account, by name, username or email, and invite them after a confirm step. */
export function PeopleInvite({ project }: { project: Project }) {
  const { api } = useSession();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CollaboratorHit[]>([]);
  const [pending, setPending] = useState<PendingInvitation[]>([]);
  const [role, setRole] = useState<Role>('editor');
  const [asking, setAsking] = useState<CollaboratorHit | null>(null);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const term = q.trim();

  const loadPending = () => api.team.pendingInvitations(project.id).then(setPending, () => undefined);
  useEffect(() => void loadPending(), [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Search a moment after typing stops; an older, slower answer never replaces a newer one.
  useEffect(() => {
    if (term.length < 2) return setHits([]);
    let stale = false;
    const t = setTimeout(() => {
      api.team.search(project.id, term).then(
        (xs) => !stale && (setHits(xs), setError('')),
        (e) => !stale && setError(errorText(e)),
      );
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [api, project.id, term]);

  const invite = async (u: CollaboratorHit) => {
    setAsking(null);
    try {
      await api.team.sendInvitation(project.id, u.id, role);
      setSent(`Invitation sent to ${u.name}. They join when they accept it.`);
      setHits((xs) => xs.map((x) => (x.id === u.id ? { ...x, state: 'invited' } : x)));
      void loadPending();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const cancel = async (i: PendingInvitation) => {
    try {
      await api.team.cancelInvitation(project.id, i.id);
      setPending((xs) => xs.filter((x) => x.id !== i.id));
      setHits((xs) => xs.map((x) => (x.id === i.user_id ? { ...x, state: null } : x)));
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="set-card tm-card">
      <h2>Invite by name</h2>
      <div className="tm-search">
        <label>
          Name or email
          <input type="search" value={q} onChange={(e) => (setQ(e.target.value), setSent(''), setAsking(null))} placeholder="e.g. ana or ana@example.com" />
        </label>
        <RolePick value={role} onChange={setRole} allowAdmin />
      </div>
      {error && <p className="ws-error" role="alert">{error}</p>}
      {sent && <p className="tm-ok" role="status">{sent}</p>}
      {term.length >= 2 && !hits.length && !error && <p className="ws-muted">No match. Send a link.</p>}
      {hits.length > 0 && (
        <ul className="ws-people" aria-label="Search results">
          {hits.map((u) => (
            <li key={u.id} className={asking?.id === u.id ? 'is-asking' : undefined}>
              <span className="who">
                <strong>{u.name}</strong>
                <small>{u.email}</small>
              </span>
              {u.state ? (
                <span className="ws-role">{u.state === 'member' ? 'Already a member' : 'Invited'}</span>
              ) : asking?.id === u.id ? (
                <span className="tm-confirm">
                  <span>
                    Invite as <b>{ROLE_LABEL[role]}</b>?
                  </span>
                  <button type="button" className="btn btn-primary ws-sm" onClick={() => invite(u)}>
                    Send invite
                  </button>
                  <button type="button" className="ws-link" onClick={() => setAsking(null)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button type="button" className="btn ws-sm" onClick={() => setAsking(u)}>
                  Invite
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {pending.length > 0 && (
        <>
          <p className="ws-sub">Waiting for an answer</p>
          <ul className="ws-people" aria-label="Pending invitations">
            {pending.map((i) => (
              <li key={i.id}>
                <span className="who">
                  <strong>{i.name}</strong>
                  <small>
                    {i.email} · {ROLE_LABEL[i.role]}
                  </small>
                </span>
                <button type="button" className="btn ws-sm" onClick={() => cancel(i)}>
                  Withdraw
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** A link anyone can open to join, after signing in or making an account. Shown once, lasts 7 days. */
function LinkInvite({ project }: { project: Project }) {
  const { api } = useSession();
  const [links, setLinks] = useState<InviteLink[]>([]);
  const [role, setRole] = useState<Role>('editor');
  const [asking, setAsking] = useState(false);
  const [fresh, setFresh] = useState<{ url: string; role: Role } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const load = () => api.team.inviteLinks(project.id).then(setLinks, (e) => setError(errorText(e)));
  useEffect(() => void load(), [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const make = async () => {
    setAsking(false);
    setError('');
    try {
      const r = await api.team.createInviteLink(project.id, role);
      // The server knows its own public address; the browser's is the one people will open here.
      setFresh({ url: `${window.location.origin}/join/${r.token}`, role });
      setCopied(false);
      void load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const copy = async () => {
    if (!fresh) return;
    try {
      await navigator.clipboard.writeText(fresh.url);
      setCopied(true);
    } catch {
      setError('Could not copy. Select the link and copy it yourself.');
    }
  };
  const revoke = async (l: InviteLink) => {
    try {
      await api.team.revokeInviteLink(project.id, l.id);
      setLinks((xs) => xs.filter((x) => x.id !== l.id));
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="set-card tm-card">
      <h2>Invite with a link</h2>
      {fresh ? (
        <div className="tm-fresh">
          <label>
            Your new link ({ROLE_LABEL[fresh.role]}, works for 7 days)
            <span className="tm-url">
              <input readOnly value={fresh.url} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-primary ws-sm" onClick={copy}>
                <WsIcon name="copy" />
                {copied ? 'Copied' : 'Copy'}
              </button>
            </span>
          </label>
          <small className="ws-muted">Shown once. Copy it now.</small>
          <button type="button" className="ws-link" onClick={() => setFresh(null)}>
            Make another link
          </button>
        </div>
      ) : asking ? (
        <div className="tm-confirm tm-confirm-block" role="group" aria-label="Confirm the link">
          <span>
            Anyone with this link can join <b>{project.name}</b> as <b>{ROLE_LABEL[role]}</b> ({ROLE_HINT[role]}) for 7 days.
          </span>
          <span className="tm-confirm-acts">
            <button type="button" className="btn btn-primary ws-sm" onClick={make}>
              Create link
            </button>
            <button type="button" className="ws-link" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </span>
        </div>
      ) : (
        <div className="tm-search">
          <RolePick value={role} onChange={setRole} />
          <button type="button" className="btn ws-sm tm-make" onClick={() => setAsking(true)}>
            <WsIcon name="link" />
            Create invite link
          </button>
        </div>
      )}
      {error && <p className="ws-error" role="alert">{error}</p>}
      {links.length > 0 && (
        <>
          <p className="ws-sub">Links that still work</p>
          <ul className="ws-people" aria-label="Active invite links">
            {links.map((l) => (
              <li key={l.id}>
                <span className="who">
                  <strong>{ROLE_LABEL[l.role]} link</strong>
                  <small>
                    Used {l.uses} {l.uses === 1 ? 'time' : 'times'} · until {day(l.expires_at)}
                  </small>
                </span>
                <button type="button" className="btn ws-sm" onClick={() => revoke(l)}>
                  Turn off
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function RolePick({ value, onChange, allowAdmin = false }: { value: Role; onChange: (r: Role) => void; allowAdmin?: boolean }) {
  return (
    <label>
      Joins as
      <select value={value} onChange={(e) => onChange(e.target.value as Role)}>
        <option value="viewer">Viewer</option>
        <option value="editor">Editor</option>
        {allowAdmin && <option value="admin">Admin</option>}
      </select>
    </label>
  );
}
