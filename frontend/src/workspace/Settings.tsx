import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import type {
  AuditEntry,
  Backup,
  Member,
  Notification,
  Project,
  Role,
} from "../index";
import { Avatar, pictureFromFile } from "./Avatar";
import { errorText, useSession } from "./context";
import { Modal } from "./Modal";
import { useProject, useProjects } from "./projects";

const ROLES: Role[] = ["viewer", "editor", "admin"];
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

type Tab = { id: string; label: string; render: () => ReactNode };

/**
 * Settings. Outside a project this is "Profile settings": the account and password, opened from the user menu at the
 * top right (notifications live behind the bell). Inside a project it is that project's own tabs:
 * members and roles, the audit log, and backups (the last two are admin only, as in the API).
 */
export function Settings() {
  const { api } = useSession();
  const id = useProject()?.id;
  const [params, setParams] = useSearchParams();
  const [project, setProject] = useState<Project | null>(null);

  useEffect(() => {
    setProject(null);
    if (id) api.projects.get(id).then(setProject, () => undefined);
  }, [api, id]);

  if (!id) {
    return (
      <section className="ws-page set-page">
        <div className="ws-pagehead">
          <div className="ws-titles">
            <Link className="ws-backlink" to="/dashboard">
              &larr; Back to projects
            </Link>
            <h1>Account settings</h1>
          </div>
        </div>
        <div className="set-panel">
          <Profile />
        </div>
      </section>
    );
  }

  const admin = project?.role === "admin";
  const tabs: Tab[] = [];
  if (project) {
    tabs.push({
      id: "members",
      label: "Members",
      render: () => <Members project={project} />,
    });
    if (admin) {
      tabs.push({
        id: "audit",
        label: "Audit log",
        render: () => <Audit projectId={project.id} />,
      });
      tabs.push({
        id: "backups",
        label: "Backups",
        render: () => <Backups projectId={project.id} />,
      });
    }
  }
  const active = tabs.find((t) => t.id === params.get("tab")) ?? tabs[0];

  return (
    <section className="ws-page set-page">
      <div className="ws-pagehead">
        <h1>{project ? `Settings: ${project.name}` : "Settings"}</h1>
      </div>

      {!active ? (
        <p className="ws-muted">Loading...</p>
      ) : (
        <div className="set-body">
          <nav className="set-tabs" aria-label="Settings sections">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`set-tab${t === active ? " is-on" : ""}`}
                aria-current={t === active ? "page" : undefined}
                onClick={() => setParams({ tab: t.id }, { replace: true })}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="set-panel">{active.render()}</div>
        </div>
      )}
    </section>
  );
}

function Profile() {
  const { api, user, setUser } = useSession();
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username ?? "");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState<{
    ok: boolean;
    text: string;
    form: "name" | "password" | "photo";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const shown = name.trim() || user.name;
  const strength = passwordStrength(next);
  const handle = username.trim().toLowerCase();
  const accountChanged = (name.trim() && name.trim() !== user.name) || handle !== (user.username ?? "");

  const save = async (e: FormEvent, form: "name" | "password") => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (form === "name") {
        setUser(
          await api.auth.updateProfile({
            name: name.trim(),
            ...(handle !== (user.username ?? "") ? { username: handle || null } : {}),
          }),
        );
        setMsg({ ok: true, text: "Account saved.", form });
      } else {
        await api.auth.updateProfile({
          current_password: current,
          new_password: next,
        });
        setCurrent("");
        setNext("");
        setMsg({ ok: true, text: "Password changed.", form });
      }
    } catch (err) {
      setMsg({ ok: false, text: errorText(err), form });
    }
    setBusy(false);
  };

  const setPhoto = async (file: File | null | undefined) => {
    setMsg(null);
    try {
      const avatar = file ? await pictureFromFile(file) : null;
      setUser(await api.auth.updateProfile({ avatar }));
      setMsg({ ok: true, text: file ? "Picture updated." : "Picture removed.", form: "photo" });
    } catch (err) {
      // The resizer's own messages ("over 8 MB") are already written for people; server errors go through errorText.
      const fromServer = err instanceof Error && "status" in err;
      const text = fromServer
        ? errorText(err)
        : err instanceof Error && err.constructor === Error
          ? err.message
          : "Could not read that picture. Try another file.";
      setMsg({ ok: false, text, form: "photo" });
    }
  };

  const note = (form: "name" | "password" | "photo") =>
    msg?.form === form && (
      <p
        className={msg.ok ? "ws-muted" : "ws-error"}
        role={msg.ok ? "status" : "alert"}
      >
        {msg.text}
      </p>
    );

  return (
    <div className="pf">
      <div className="pf-hero">
        <Avatar name={shown} src={user.avatar} size={72} className="pf-photo" />
        <div className="pf-who">
          <strong>{shown}</strong>
          <span className="ws-muted">
            {user.username ? `@${user.username}` : "No username yet"} &middot; {user.email}
          </span>
          <span className="pf-photo-actions">
            <label className="btn ws-sm">
              {user.avatar ? "Change picture" : "Upload picture"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="pf-file"
                onChange={(e) => {
                  void setPhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {user.avatar && (
              <button type="button" className="ws-link" onClick={() => void setPhoto(null)}>
                Remove
              </button>
            )}
          </span>
          {note("photo")}
        </div>
      </div>

      {!user.username && (
        <p className="pf-nudge" role="note">
          Pick a username so teammates can find you when they invite people to a project.
        </p>
      )}

      <div className="pf-grid">
      <form className="ws-form set-card" onSubmit={(e) => save(e, "name")}>
        <h2>Account</h2>
        <label>
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label>
          Username
          <span className="pf-handle">
            <span aria-hidden="true">@</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. ana.builds"
              autoComplete="username"
              pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,29}"
              title="3 to 30 letters, numbers, dots, dashes or underscores"
              maxLength={30}
            />
          </span>

        </label>
        {note("name")}
        <button
          type="submit"
          className="btn btn-primary ws-sm"
          disabled={busy || !name.trim() || !accountChanged}
        >
          Save account
        </button>
      </form>

      <EmailCheck />

      <form className="ws-form set-card" onSubmit={(e) => save(e, "password")}>
        <h2>Password</h2>
        <label>
          Current password
          <input
            type={show ? "text" : "password"}
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </label>
        <label>
          New password
          <input
            type={show ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
          />
          <small className="ws-muted">At least 8 characters.</small>
        </label>
        <div className="pf-meter" data-level={strength.level} aria-live="polite">
          <span className="pf-bar" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <small>{next ? strength.label : "Strength shows as you type."}</small>
        </div>
        <label className="pf-show">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show passwords
        </label>
        {note("password")}
        <button
          type="submit"
          className="btn btn-primary ws-sm"
          disabled={busy || !current || next.length < 8}
        >
          Change password
        </button>
      </form>
      </div>
    </div>
  );
}

/**
 * Email: the address in a box (the arrow opens a field to change it) and, until it is confirmed, a warning on the
 * right with the button that emails a 6-digit code. Inviting people to a project needs a confirmed email.
 */
export function EmailCheck() {
  const { api, user, setUser } = useSession();
  const [editing, setEditing] = useState(false);
  const [next, setNext] = useState(user.email);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };
  const send = () =>
    run(async () => {
      const r = await api.auth.sendEmailCode();
      setSent(true);
      setDevCode(r.dev_code ?? "");
    });
  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => setUser(await api.auth.verifyEmail(code)));
  };
  const change = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setUser(await api.auth.updateProfile({ email: next.trim() }));
      setEditing(false);
      setSent(false);
      setCode("");
    });
  };

  // Two columns on two lines: "Email" level with the warning, the address box level with its button.
  return (
    <div className={`set-card em-card${user.email_verified ? " is-done" : ""}`}>
      <h2 className="em-label">Email</h2>
      <div className="em-box">
        <span className="em-addr">{user.email}</span>
        {user.email_verified && <span className="pill p-ok">Verified</span>}
        <button
          type="button"
          className="em-toggle"
          aria-expanded={editing}
          aria-label="Change email"
          title="Change email"
          onClick={() => (setEditing((o) => !o), setNext(user.email))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="ico">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
      {editing && (
        <form className="em-change" onSubmit={change}>
          <label className="sr-only" htmlFor="em-new">
            New email
          </label>
          <input id="em-new" type="email" autoComplete="email" value={next} onChange={(e) => setNext(e.target.value)} required />
          <button type="submit" className="btn btn-primary ws-sm" disabled={busy || !next.trim() || next.trim().toLowerCase() === user.email}>
            Save
          </button>
        </form>
      )}

      {!user.email_verified && (
        <>
          <p className="em-warn" role="note">
            <span className="em-bang" aria-hidden="true">
              !
            </span>
            Verify your email to invite people
          </p>
          {sent ? (
            <form className="em-verify" onSubmit={verify}>
              <label className="sr-only" htmlFor="em-code">
                Code from the email
              </label>
              <input
                id="em-code"
                className="pf-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6-digit code"
                pattern="\d{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                required
              />
              <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>
                Verify
              </button>
            </form>
          ) : (
            <button type="button" className="btn btn-primary em-send" onClick={send} disabled={busy}>
              Send code to email
            </button>
          )}
          {(sent || devCode) && (
            <p className="em-extra">
              {sent && (
                <button type="button" className="ws-link" onClick={send} disabled={busy}>
                  Send again
                </button>
              )}
              {devCode && (
                <span className="ws-muted">
                  Test code: <strong className="mono">{devCode}</strong>
                </span>
              )}
            </p>
          )}
        </>
      )}
      {error && (
        <p className="ws-error em-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** A rough guide, not a rule: the server only requires 8 characters. */
function passwordStrength(pw: string): { level: number; label: string } {
  if (!pw) return { level: 0, label: "" };
  const score =
    (pw.length >= 8 ? 1 : 0) +
    (pw.length >= 12 ? 1 : 0) +
    (/[a-z]/.test(pw) && /[A-Z]/.test(pw) ? 1 : 0) +
    (/\d/.test(pw) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(pw) ? 1 : 0);
  if (pw.length < 8) return { level: 1, label: "Too short" };
  const level = Math.min(4, Math.max(2, score - 1));
  return { level, label: ["", "", "Okay", "Good", "Strong"][level]! };
}

/** The notification list. Lives in the bell's dropdown; `onUnread` keeps the bell's dot in step. */
export function Notifications({ onUnread }: { onUnread?: (count: number) => void }) {
  const { api } = useSession();
  const { path, refresh } = useProjects();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState("");

  const load = () =>
    api.notifications
      .list({ limit: 50 })
      .then(setItems, (e) => setError(errorText(e)));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const read = async (n: Notification) => {
    await api.notifications.markRead(n.id).catch(() => undefined);
    setItems(
      (xs) =>
        xs?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null,
    );
  };
  const answer = async (n: Notification, accept: boolean) => {
    if (!n.invitation_id) return;
    try {
      const r = await (accept ? api.invitations.accept(n.invitation_id) : api.invitations.decline(n.invitation_id));
      setItems((xs) => xs?.map((x) => (x.id === n.id ? { ...x, read: true, invitation_status: r.invitation.status } : x)) ?? null);
      api.notifications.markRead(n.id).catch(() => undefined);
      if (accept) void refresh(); // the new project shows up in the list and gets an address
    } catch (e) {
      setError(errorText(e));
      load(); // someone may have cancelled it meanwhile
    }
  };
  const readAll = async () => {
    await api.notifications.markAllRead().catch((e) => setError(errorText(e)));
    setItems((xs) => xs?.map((x) => ({ ...x, read: true })) ?? null);
  };
  const unread = items?.filter((n) => !n.read).length ?? 0;
  useEffect(() => {
    if (items) onUnread?.(unread);
  }, [items, unread, onUnread]);

  return (
    <div className="set-card">
      <div className="ws-pagehead">
        <h2>Notifications</h2>
        <button
          type="button"
          className="btn ws-sm"
          onClick={readAll}
          disabled={!unread}
        >
          Mark all as read
        </button>
      </div>

      {error && (
        <p className="ws-error" role="alert">
          {error}
        </p>
      )}
      {!items && !error && <p className="ws-muted">Loading...</p>}
      {items?.length === 0 && <p className="ws-muted">Nothing yet.</p>}
      <ul className="set-notes">
        {items?.map((n) => (
          <li key={n.id} className={n.read ? undefined : "is-unread"}>
            <span>
              <strong>{n.title}</strong>
              <small>{n.body}</small>
              <small className="ws-muted">{when(n.created_at)}</small>
            </span>
            <span className="set-note-acts">
              {n.invitation_status === 'pending' && (
                <span className="ws-note-actions">
                  <button type="button" className="btn btn-primary ws-sm" onClick={() => answer(n, true)}>
                    Accept
                  </button>
                  <button type="button" className="btn ws-sm" onClick={() => answer(n, false)}>
                    Decline
                  </button>
                </span>
              )}
              {n.invitation_status && n.invitation_status !== 'pending' && (
                <span className="ws-note-status">
                  {n.invitation_status === 'accepted' ? 'Accepted' : n.invitation_status === 'declined' ? 'Declined' : 'Cancelled'}
                </span>
              )}
              {n.project_id && n.invitation_status !== 'pending' && n.invitation_status !== 'declined' && n.invitation_status !== 'cancelled' && (
                <Link
                  className="ws-link"
                  to={`${path(n.project_id)}/bom`}
                  onClick={() => read(n)}
                >
                  Open project
                </Link>
              )}
              {!n.read && (
                <button
                  type="button"
                  className="ws-link"
                  onClick={() => read(n)}
                >
                  Mark read
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The project's members and roles. The Team page brings people in its own way, so it leaves out the add form. */
export function Members({ project, withAdd = true }: { project: Project; withAdd?: boolean }) {
  const { api, user } = useSession();
  const navigate = useNavigate();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<Member | null>(null);
  const admin = project.role === "admin";

  const load = () =>
    api.team
      .members(project.id)
      .then(setMembers, (e) => setError(errorText(e)));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, project.id]);

  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };

  const invite = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api.team.invite(project.id, email.trim(), role);
      setEmail("");
    });
  };

  const remove = async (m: Member) => {
    setLeaving(null);
    if (m.user_id === user.id) {
      try {
        await api.team.remove(project.id, m.user_id);
        navigate("/dashboard");
      } catch (e) {
        setError(errorText(e));
      }
    } else run(() => api.team.remove(project.id, m.user_id));
  };

  return (
    <div className="set-stack">
      <div className="set-card">
        <h2>Members</h2>
        {error && (
          <p className="ws-error" role="alert">
            {error}
          </p>
        )}
        {!members && !error && <p className="ws-muted">Loading...</p>}
        {members && (
          <div className="set-scroll">
            <table className="ws-table set-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.user_id}>
                    <td>
                      <span className="set-person">
                        <Avatar name={m.name} src={m.avatar} size={28} />
                        <span>
                          {m.name}
                          {m.user_id === user.id && (
                            <span className="ws-muted"> (you)</span>
                          )}
                          {m.username && <small className="ws-muted">@{m.username}</small>}
                        </span>
                      </span>
                    </td>
                    <td>{m.email}</td>
                    <td>
                      {admin ? (
                        <select
                          aria-label={`Role for ${m.name}`}
                          value={m.role}
                          disabled={busy}
                          onChange={(e) =>
                            run(() =>
                              api.team.setRole(
                                project.id,
                                m.user_id,
                                e.target.value as Role,
                              ),
                            )
                          }
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r[0]!.toUpperCase() + r.slice(1)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="ws-role">{m.role}</span>
                      )}
                    </td>
                    <td>
                      {(admin || m.user_id === user.id) && (
                        <button
                          type="button"
                          className="ws-link ws-danger"
                          disabled={busy}
                          onClick={() => setLeaving(m)}
                        >
                          {m.user_id === user.id ? "Leave" : "Remove"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {admin && withAdd && (
        <form className="ws-form set-card" onSubmit={invite}>
          <h2>Add a member</h2>
          <div className="set-row">
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              Role
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r[0]!.toUpperCase() + r.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="submit"
            className="btn btn-primary ws-sm"
            disabled={busy || !email.trim()}
          >
            Add member
          </button>
        </form>
      )}

      {leaving && (
        <Modal
          title={
            leaving.user_id === user.id
              ? "Leave this project?"
              : `Remove ${leaving.name}?`
          }
          onClose={() => setLeaving(null)}
        >
          <p>
            {leaving.user_id === user.id
              ? `You will lose access to ${project.name}. An admin can add you again.`
              : `${leaving.name} will lose access to ${project.name}. You can add them again later.`}
          </p>
          <div className="ws-panel-actions">
            <button
              type="button"
              className="btn ws-sm"
              onClick={() => setLeaving(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary ws-sm"
              onClick={() => remove(leaving)}
            >
              {leaving.user_id === user.id ? "Leave project" : "Remove member"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const PAGE = 50;

/** Who did what, newest first. `detail` is free-form JSON from the API, shown as short key: value pairs. */
function Audit({ projectId }: { projectId: string }) {
  const { api } = useSession();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.audit.list(projectId, { limit: PAGE }).then(
      (es) => {
        setEntries(es);
        setDone(es.length < PAGE);
      },
      (e) => setError(errorText(e)),
    );
  }, [api, projectId]);

  const more = async () => {
    try {
      const es = await api.audit.list(projectId, {
        limit: PAGE,
        offset: entries?.length ?? 0,
      });
      setEntries((xs) => [...(xs ?? []), ...es]);
      setDone(es.length < PAGE);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const detail = (d: Record<string, unknown>) =>
    Object.entries(d)
      .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
      .map(([k, v]) => `${k.replace(/_/g, " ")}: ${String(v)}`)
      .join(", ");

  return (
    <div className="set-card">
      <h2>Audit log</h2>
      {error && (
        <p className="ws-error" role="alert">
          {error}
        </p>
      )}
      {!entries && !error && <p className="ws-muted">Loading...</p>}
      {entries?.length === 0 && <p className="ws-muted">No activity yet.</p>}
      {!!entries?.length && (
        <div className="set-scroll">
          <table className="ws-table set-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">Action</th>
                <th scope="col">Detail</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((a) => (
                <tr key={a.id}>
                  <td>{when(a.created_at)}</td>
                  <td>{a.user_name ?? "System"}</td>
                  <td>
                    <code>{a.action}</code>
                  </td>
                  <td className="set-wrap">{detail(a.detail)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {entries && !done && (
        <button type="button" className="btn ws-sm" onClick={more}>
          Load older entries
        </button>
      )}
    </div>
  );
}

function Backups({ projectId }: { projectId: string }) {
  const { api } = useSession();
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{
    kind: "restore" | "delete";
    backup: Backup;
  } | null>(null);

  const load = () =>
    api.backups.list(projectId).then(setBackups, (e) => setError(errorText(e)));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, projectId]);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setError("");
    setNote("");
    setConfirm(null);
    try {
      setNote(await fn());
      await load();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };

  const create = () =>
    run(async () => (await api.backups.create(projectId), "Backup saved."));
  const restore = (b: Backup) =>
    run(
      async () =>
        `Restored ${(await api.backups.restore(projectId, b.id)).restored_items} parts from ${when(b.created_at)}.`,
    );
  const remove = (b: Backup) =>
    run(
      async () => (
        await api.backups.remove(projectId, b.id),
        "Backup deleted."
      ),
    );
  const kb = (n: number) =>
    n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;

  return (
    <div className="set-card">
      <div className="ws-pagehead">
        <h2>Backups</h2>
        <button
          type="button"
          className="btn btn-primary ws-sm"
          onClick={create}
          disabled={busy}
        >
          Back up now
        </button>
      </div>
      <p className="ws-muted">A full copy of the BOM.</p>
      {error && (
        <p className="ws-error" role="alert">
          {error}
        </p>
      )}
      {note && (
        <p className="ws-muted" role="status">
          {note}
        </p>
      )}
      {!backups && !error && <p className="ws-muted">Loading...</p>}
      {backups?.length === 0 && <p className="ws-muted">No backups yet.</p>}
      {!!backups?.length && (
        <div className="set-scroll">
          <table className="ws-table set-table">
            <thead>
              <tr>
                <th scope="col">Saved</th>
                <th scope="col">By</th>
                <th scope="col">Parts</th>
                <th scope="col">Size</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.id}>
                  <td>{when(b.created_at)}</td>
                  <td>{b.created_by_name ?? "-"}</td>
                  <td>{b.item_count ?? "-"}</td>
                  <td>{kb(b.size_bytes)}</td>
                  <td className="set-acts">
                    <button
                      type="button"
                      className="ws-link"
                      disabled={busy}
                      onClick={() => setConfirm({ kind: "restore", backup: b })}
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      className="ws-link ws-danger"
                      disabled={busy}
                      onClick={() => setConfirm({ kind: "delete", backup: b })}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirm && (
        <Modal
          title={
            confirm.kind === "restore"
              ? "Restore this backup?"
              : "Delete this backup?"
          }
          onClose={() => setConfirm(null)}
        >
          <p>
            {confirm.kind === "restore"
              ? `The BOM will be replaced with the copy from ${when(confirm.backup.created_at)}. Back up now first if you want to keep the current one.`
              : `The backup from ${when(confirm.backup.created_at)} will be deleted for good.`}
          </p>
          <div className="ws-panel-actions">
            <button
              type="button"
              className="btn ws-sm"
              onClick={() => setConfirm(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary ws-sm"
              onClick={() =>
                confirm.kind === "restore"
                  ? restore(confirm.backup)
                  : remove(confirm.backup)
              }
            >
              {confirm.kind === "restore" ? "Restore backup" : "Delete backup"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
