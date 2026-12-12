/** Who made ForgeSpec and what each person did. Shown at /about, inside the landing page's header and footer. */

interface Person {
  name: string;
  /** Student number, shown under the name when known. */
  nim?: string;
  role: string;
  did: string[];
}

export const TEAM: Person[] = [
  {
    name: 'Aurellia Safa Madrim',
    role: 'Full-stack developer',
    did: ['Product and UI design', 'Workspace and BOM board', 'Backend API and rules', 'DigiKey integration', 'Google sign-in', 'Render deployment'],
  },
  {
    name: 'Ursula Maurentti Amarely',
    nim: '24/533008/TK/59050',
    role: 'Frontend and DevOps',
    did: ['Vercel deployment', 'Dockerfile and docker-compose', 'CI/CD setup', 'GitHub sign-in', 'Board editor (rails and PCB boards)', 'Mini e-commerce feature', 'Workspace feature'],
  },
];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

export function About() {
  return (
    <section className="about" aria-labelledby="about-title">
      <div className="wrap">
        <h1 id="about-title" className="strip-title about-title">
          The team behind <span className="hl-ok">ForgeSpec</span>
        </h1>
        <ul className="about-team">
          {TEAM.map((p) => (
            <li key={p.name} className="about-person">
              <span className="about-mono" aria-hidden="true">
                {initials(p.name)}
              </span>
              <h2>{p.name}</h2>
              {p.nim && <p className="about-nim">{p.nim}</p>}
              <p className="about-role">{p.role}</p>
              <ul className="about-did" aria-label={`What ${p.name.split(' ')[0]} built`}>
                {p.did.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
