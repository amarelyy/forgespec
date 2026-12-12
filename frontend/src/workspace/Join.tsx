import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { errorText, useSession } from './context';
import { useProjects } from './projects';

/**
 * Opening an invite link while signed in: join the project, then go straight to its BOM. (Signed out, the login
 * dialog comes first and says which project the link is for.)
 */
export function Join() {
  const { token = '' } = useParams();
  const { api } = useSession();
  const { refresh, path } = useProjects();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // React runs effects twice in development; joining once is enough.
    started.current = true;
    api.inviteLinks.join(token).then(
      async (r) => {
        const list = await refresh();
        navigate(`${path(r.project_id, list)}/bom`, { replace: true });
      },
      (e) => setError(errorText(e)),
    );
  }, [api, token, refresh, path, navigate]);

  return (
    <section className="ws-page">
      <h1>Joining project</h1>
      {error ? (
        <>
          <p className="ws-error" role="alert">
            {error}
          </p>
          <p className="ws-muted">Ask whoever sent the link for a new one.</p>
          <Link className="btn ws-sm" to="/dashboard">
            Go to your projects
          </Link>
        </>
      ) : (
        <p className="ws-muted">Adding you to the project...</p>
      )}
    </section>
  );
}
