import { FormEvent, useState } from 'react';
import type { Project } from '../index';
import { errorText, useSession } from './context';
import { Modal } from './Modal';
import { useProjects } from './projects';
import { InviteTools } from './Team';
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

/** Bring people into a project from the dashboard: the same invite tools as the Team page (name or link). */
function CollaboratorsDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  return (
    <Modal title={`Add collaborators to ${project.name}`} onClose={onClose}>
      <div className="tm-dialog">
        <InviteTools project={project} />
      </div>
    </Modal>
  );
}
