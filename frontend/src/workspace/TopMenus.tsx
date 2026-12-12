import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useSession } from './context';
import { ThemeToggle } from '../ui/ThemeToggle';
import { Avatar } from './Avatar';
import { WsIcon } from './icons';
import { Modal } from './Modal';
import { Notifications } from './Settings';

/** A small dropdown: closes on a click outside it or on Escape. */
export function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return { open, setOpen, ref };
}

/** Bell at the top right: a dot while something is unread, and the list opens beneath it. */
export function NotificationBell() {
  const { api } = useSession();
  const pop = usePopover();
  const [unread, setUnread] = useState(0);

  // Check now and every minute, so an invitation shows up without a reload.
  useEffect(() => {
    const check = () => api.notifications.list({ limit: 50 }).then((xs) => setUnread(xs.filter((n) => !n.read).length), () => undefined);
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [api]);

  return (
    <div className="ws-pop-wrap" ref={pop.ref}>
      <button
        type="button"
        className="ws-iconbtn ws-bell"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={pop.open}
        onClick={() => pop.setOpen((o) => !o)}
      >
        <WsIcon name="bell" />
        {unread > 0 && <span className="ws-badge" aria-hidden="true" />}
      </button>
      {pop.open && (
        <div className="ws-pop ws-notes" role="dialog" aria-label="Notifications">
          <Notifications onUnread={setUnread} />
        </div>
      )}
    </div>
  );
}

/** Head icon and name at the top right. Opens Profile settings and Log out; logging out always asks first. */
export function UserMenu({ projectPath }: { projectPath?: string }) {
  const { user, logout } = useSession();
  const pop = usePopover();
  const [asking, setAsking] = useState(false);
  const close = () => pop.setOpen(false);

  return (
    <div className="ws-pop-wrap" ref={pop.ref}>
      <button type="button" className="ws-userbtn" aria-haspopup="menu" aria-expanded={pop.open} title={user.email} onClick={() => pop.setOpen((o) => !o)}>
        {user.avatar ? (
          <Avatar name={user.name} src={user.avatar} size={30} />
        ) : (
          <span className="ws-avatar">
            <WsIcon name="user" />
          </span>
        )}
        <span className="ws-username">{user.name}</span>
      </button>
      {pop.open && (
        <div className="ws-pop ws-menu" role="menu">
          <ThemeToggle asMenuItem />
          {projectPath && (
            <Link role="menuitem" to={`${projectPath}/settings`} onClick={close}>
              Project settings
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            className="is-danger"
            onClick={() => {
              close();
              setAsking(true);
            }}
          >
            Log out
          </button>
        </div>
      )}
      {asking && (
        <Modal title="Are you sure?" onClose={() => setAsking(false)}>
          <p>You will be logged out of ForgeSpec.</p>
          <div className="ws-confirm">
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              No
            </button>
            <button type="button" className="btn btn-primary" onClick={logout}>
              Yes
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
