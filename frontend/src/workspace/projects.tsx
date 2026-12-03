import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useOutletContext, useParams } from 'react-router';
import type { Project } from '../index';
import { useSession } from './context';

/** "My Robot v2!" becomes "my-robot-v2": the part of the address that names a project. */
export const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'project';

/** One address per project. Two projects with the same name get -2, -3, ... in the order they were created. */
export function projectSlugs(projects: Project[]): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const p of [...projects].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    const base = slugify(p.name);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    out.set(p.id, slug);
  }
  return out;
}

interface Projects {
  projects: Project[];
  /** Read the list again (after creating a project, or when an address is not known yet). */
  refresh: () => Promise<Project[]>;
  /** The project an address segment names. Old links that still carry the id work too. */
  find: (param: string | undefined) => Project | undefined;
  /** `/projects/<name>` for a project or an id; pass `list` right after a refresh. */
  path: (project: Project | string, list?: Project[]) => string;
}

const ProjectsContext = createContext<Projects | null>(null);

export function useProjects(): Projects {
  const c = useContext(ProjectsContext);
  if (!c) throw new Error('useProjects needs a ProjectsProvider');
  return c;
}

/** The project in the current address, if the address names one. */
export function useProject(): Project | undefined {
  const { slug } = useParams();
  return useProjects().find(slug);
}

/** Loads the project list once so every page can turn a project into its address and back. */
export function ProjectsProvider({ children }: { children: ReactNode }) {
  const { api } = useSession();
  const [projects, setProjects] = useState<Project[] | null>(null);

  const refresh = useCallback(async () => {
    const list = await api.projects.list().catch(() => [] as Project[]);
    setProjects(list);
    return list;
  }, [api]);
  useEffect(() => void refresh(), [refresh]);

  const value = useMemo<Projects>(() => {
    const list = projects ?? [];
    const slugs = projectSlugs(list);
    return {
      projects: list,
      refresh,
      find: (param) => (param ? list.find((p) => slugs.get(p.id) === param) ?? list.find((p) => p.id === param) : undefined),
      path: (project, other) => {
        const id = typeof project === 'string' ? project : project.id;
        return `/projects/${(other ? projectSlugs(other) : slugs).get(id) ?? id}`;
      },
    };
  }, [projects, refresh]);

  if (!projects) return <p className="ws-wait">Loading workspace...</p>;
  return <ProjectsContext.Provider value={value}>{children}</ProjectsContext.Provider>;
}

/** Wraps every /projects/<name>/... page: sends old id links to the name address, and says so when there is no such project. */
export function ProjectGate() {
  const { slug } = useParams();
  const { find, path, refresh } = useProjects();
  const { pathname, search } = useLocation();
  const shell = useOutletContext(); // the Shell's top bar slot: pass it on, or the board page has nothing to put its buttons in
  const project = find(slug);
  const [checked, setChecked] = useState(false);

  // A project made or shared since the list was read is not known yet: look once more before giving up.
  useEffect(() => {
    if (!project && !checked) refresh().finally(() => setChecked(true));
  }, [project, checked, refresh]);

  if (project) {
    const own = path(project);
    return slug === project.id ? <Navigate to={pathname.replace(`/projects/${slug}`, own) + search} replace /> : <Outlet context={shell} />;
  }
  if (!checked) return <p className="ws-wait">Loading board...</p>;
  return (
    <section className="ws-page">
      <p className="ws-error" role="alert">
        Project not found.
      </p>
      <Link className="btn ws-sm" to="/dashboard">
        Back to projects
      </Link>
    </section>
  );
}
