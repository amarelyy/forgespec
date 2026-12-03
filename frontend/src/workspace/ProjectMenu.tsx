import { FormEvent, useEffect, useState } from 'react';
import type { CollaboratorHit, PendingInvitation, Project, Role } from '../index';
import { errorText, useSession } from './context';
import { Modal } from './Modal';
import { useProjects } from './projects';
import { usePopover } from './TopMenus';

/** The three dots at the top right of a project card: add collaborators, or delete the project. */
export function ProjectMenu({ project, onDeleted }: { project: Project; onDeleted: (id: string) => void }) {
  const pop = usePopover();
  const [dialog, setDialog] = useState<'people' | 'delete' | null>(null);
  const open = (d: 'people' | 'delete') => {
    pop.setOpen(false);
    setDialog(d);
  };
  return (
    <div className="ws-cardmenu ws-pop-wrap" ref={pop.ref}>
      <button type="button" className="ws-iconbtn" aria-label={`Options for ${project.name}`} aria-haspopup="menu" aria-expanded={pop.open} onClick={() => pop.setOpen((o) => !o)}>
        <span className="ws-dots" aria-hidden="true">⋮</span>
      </button>
      {pop.open && (
        <div className="ws-pop ws-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => open('people')}>
            Add collaborators
          </button>
          <button type="button" role="menuitem" className="is-danger" onClick={() => open('delete')}>
            Delete
          </button>
        </div>
      )}
      {dialog === 'people' && <CollaboratorsDialog project={project} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <DeleteProjectDialog project={project} onClose={() => setDialog(null)} onDeleted={onDeleted} />}
    </div>
  );
}

/** Deleting cannot be undone, so the project's name has to be typed out first. */
function DeleteProjectDialog({ project, onClose, onDeleted }: { project: Project; onClose: () => void; onDeleted: (id: string) => void }) {
  const { api } = useSession();
  const { refresh } = useProjects();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = typed === project.name;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!matches) return;
    setBusy(true);
    try {
      await api.projects.remove(project.id);
      onDeleted(project.id);
      void refresh();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Delete project" onClose={onClose}>
      <form className="ws-form" onSubmit={submit}>
        <p className="ws-warn" role="alert">
          Warning: this deletes <strong>{project.name}</strong> with its parts, versions and backups, for everyone who has access. It cannot be undone.
        </p>
        <label>
          Type <strong>{project.name}</strong> to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" aria-label="Project name" />
        </label>
        {error && <p className="ws-error" role="alert">{error}</p>}
        <div className="ws-confirm">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn ws-btn-danger" disabled={!matches || busy}>
            {busy ? 'Deleting...' : 'Delete project'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Find people who already have an account, by name or email, and invite them. They join when they accept. */
function CollaboratorsDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const { api } = useSession();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CollaboratorHit[]>([]);
  const [pending, setPending] = useState<PendingInvitation[]>([]);
  const [roles, setRoles] = useState<Record<string, Role>>({});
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
    try {
      await api.team.sendInvitation(project.id, u.id, roles[u.id] ?? 'editor');
      setSent(`Invitation sent to ${u.name}.`);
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
    <Modal title={`Add collaborators to ${project.name}`} onClose={onClose}>
      <div className="ws-form">
        <label>
          Search by name or email
          <input type="search" value={q} onChange={(e) => (setQ(e.target.value), setSent(''))} autoFocus placeholder="e.g. ana or ana@example.com" />
        </label>
        {error && <p className="ws-error" role="alert">{error}</p>}
        {sent && <p className="ws-muted" role="status">{sent}</p>}
        {term.length >= 2 && !hits.length && !error && <p className="ws-muted">No registered user matches.</p>}
        {hits.length > 0 && (
          <ul className="ws-people" aria-label="Search results">
            {hits.map((u) => (
              <li key={u.id}>
                <span className="who">
                  <strong>{u.name}</strong>
                  <small>{u.email}</small>
                </span>
                {u.state ? (
                  <span className="ws-role">{u.state === 'member' ? 'Already a member' : 'Invited'}</span>
                ) : (
                  <span className="ws-invrow">
                    <select aria-label={`Role for ${u.name}`} value={roles[u.id] ?? 'editor'} onChange={(e) => setRoles((r) => ({ ...r, [u.id]: e.target.value as Role }))}>
                      <option value="viewer">Viewer</option>
                      <option value="editor">Editor</option>
                      <option value="admin">Admin</option>
                    </select>
                    <button type="button" className="btn btn-primary ws-sm" onClick={() => invite(u)}>
                      Invite
                    </button>
                  </span>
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
                      {i.email} · {i.role}
                    </small>
                  </span>
                  <button type="button" className="btn ws-sm" onClick={() => cancel(i)}>
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
