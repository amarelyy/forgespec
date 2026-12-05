import { useState } from 'react';
import { Link, NavLink, Outlet, useMatch } from 'react-router';
import { LogoMark } from '../ui/Sprite';
import { WsIcon, WsIconName } from './icons';
import { useProjects } from './projects';
import { NotificationBell, UserMenu } from './TopMenus';
import { CartButton } from '../shop/cart';

export interface ShellContext {
  /** Slot in the top bar where a page can place its own actions. */
  actions: HTMLElement | null;
}

type Item = [to: string, label: string, icon: WsIconName];

const PROJECT: Item[] = [
  ['bom', 'BOM', 'bom'],
  ['history', 'History', 'history'],
  ['sub-assemblies', 'Sub-asm', 'sub'],
  ['export', 'Export', 'export'],
];
const GLOBAL: Item[] = [
  ['library', 'Library', 'library'],
  ['rules', 'Rules', 'rules'],
  ['shop', 'Shop', 'cart'],
];

/** Top bar plus sidebar. Inside a project the sidebar adds the project tools and keeps you in the project. */
export function Shell() {
  const { find, path } = useProjects();
  const project = find(useMatch('/projects/:slug/*')?.params.slug);
  const projectId = project?.id;
  const onChecks = !!useMatch('/projects/:slug/compatibility'); // the same page as Rules
  const bare = !!useMatch('/settings'); // Profile settings is a plain page: no sidebar
  const inShop = !!useMatch('/shop/*') || !!useMatch('/projects/:slug/shop/*');
  const [actions, setActions] = useState<HTMLElement | null>(null);

  const base = project ? path(project) : '';
  const items: Item[] = projectId ? [...PROJECT, ...GLOBAL] : [['dashboard', 'Projects', 'dashboard'], ...GLOBAL];

  return (
    <div className={`ws${bare ? ' is-bare' : ''}`}>
      <header className="ws-top">
        <Link className="ws-brand" to="/dashboard">
          <LogoMark />
          ForgeSpec
        </Link>
        {project && (
          <>
            <span className="ws-slash" aria-hidden="true">
              /
            </span>
            <strong className="ws-project">{project?.name}</strong>
          </>
        )}
        <div className="ws-actions" ref={setActions} />
        <Link className="ws-about" to="/" title="What ForgeSpec is and how it works">
          <WsIcon name="info" />
          <span>Get to know us</span>
        </Link>
        {inShop && <CartButton />}
        <NotificationBell />
        <UserMenu projectPath={project ? path(project) : undefined} />
      </header>

      {!bare && (
      <nav className="ws-side" aria-label="Workspace">
        {projectId && (
          <Link to="/dashboard" className="ws-nav ws-back" aria-label="Back to projects" title="Back to projects">
            <WsIcon name="back" />
            Back
          </Link>
        )}
        {items.map(([to, label, icon], i) => (
          <NavLink key={to} to={`${base}/${to}`} className={({ isActive }) => `ws-nav${isActive || (to === 'rules' && onChecks) ? ' is-on' : ''}${projectId && i === PROJECT.length ? ' is-split' : ''}`}>
            <WsIcon name={icon} />
            {label}
          </NavLink>
        ))}
      </nav>
      )}

      <main className="ws-main">
        <Outlet context={{ actions } satisfies ShellContext} />
      </main>
    </div>
  );
}
