import { FormEvent, useEffect, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router";
import type {
  AttributeDef,
  Component,
  CustomPartInput,
  ParsedQuantity,
  Project,
} from "../index";
import { CATEGORY_LABEL, formatSpec, keySpecs, partBlurb, readableSpec, specLabel } from "../ui/format";
import { errorText, money, useSession } from "./context";
import { WsIcon } from "./icons";
import { nextDesignator, railLabel } from "./layout";
import { Modal } from "./Modal";
import { useProject, useProjects } from "./projects";

const PAGE = 25;
type Source = "" | "api" | "custom";

/** Component Library (US-03, US-04): full search with filters, part detail, and the Custom Part Creator. */
export function Library() {
  return (
    <Routes>
      <Route index element={<Browse />} />
      <Route path="new" element={<PartForm />} />
      <Route path=":cid/edit" element={<PartForm />} />
    </Routes>
  );
}

function Browse() {
  const { api } = useSession();
  // Arriving from the landing page with a part ("?q=ESP32-WROOM-32E") starts with it searched.
  const [search] = useSearchParams();
  const [q, setQ] = useState(() => search.get("q") ?? "");
  const [category, setCategory] = useState("");
  const [source, setSource] = useState<Source>("");
  const [volts, setVolts] = useState("");
  const [results, setResults] = useState<Component[] | null>(null);
  const [total, setTotal] = useState(0);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Component | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // "Full detail" from a board part opens the library on that part (?part=<component id>).
  const wanted = search.get("part");
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    api.library.get(wanted).then(
      (c) => live && setSelected(c),
      (e) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [api, wanted]);

  // "Works at 5 V": the part's supply range has to include that voltage.
  const v = Number(volts);
  const spec =
    volts.trim() && Number.isFinite(v)
      ? [`voltage_min:lte:${v}`, `voltage_max:gte:${v}`]
      : undefined;
  const params = {
    q: q.trim() || undefined,
    category: category || undefined,
    source: source || undefined,
    spec,
    limit: PAGE,
  };
  const key = JSON.stringify(params);

  useEffect(() => {
    let live = true;
    setError("");
    const t = setTimeout(() => {
      api.library.search(params).then(
        (r) => {
          if (!live) return;
          setResults(r.results);
          setTotal(r.total);
          setWarnings(r.warnings);
        },
        (e) => live && setError(errorText(e)),
      );
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, key]);

  const more = async () => {
    if (!results) return;
    setLoadingMore(true);
    try {
      const r = await api.library.search({ ...params, offset: results.length });
      setResults([...results, ...r.results]);
    } catch (e) {
      setError(errorText(e));
    }
    setLoadingMore(false);
  };

  const removed = (id: string) => {
    setResults((r) => r?.filter((c) => c.id !== id) ?? null);
    setTotal((n) => n - 1);
    setSelected(null);
  };

  return (
    <section className="ws-page lib-page">
      <div className="ws-pagehead">
        <h1>Component Library</h1>
        <Link className="btn btn-primary ws-sm" to="new">
          <WsIcon name="plus" />
          Create Custom Part
        </Link>
      </div>

      <form
        className="lib-filters"
        role="search"
        onSubmit={(e) => e.preventDefault()}
      >
        <label className="lib-q">
          Part number or name
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. LM7805, BME280"
            autoFocus
          />
        </label>
        <label>
          Category
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {Object.entries(CATEGORY_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Source
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as Source)}
          >
            <option value="">All parts</option>
            <option value="api">Distributor parts</option>
            <option value="custom">Your custom parts</option>
          </select>
        </label>
        <label>
          Works at (V)
          <input
            inputMode="decimal"
            value={volts}
            onChange={(e) => setVolts(e.target.value)}
            placeholder="e.g. 5"
          />
        </label>
      </form>

      {warnings.map((w) => (
        <p key={w} className="ws-muted">
          {w}
        </p>
      ))}
      {error && (
        <p className="ws-error" role="alert">
          {error}
        </p>
      )}

      <div className="lib-body">
        <div className="lib-list">
          <p className="ws-muted" aria-live="polite">
            {results === null
              ? "Searching..."
              : `${total} ${total === 1 ? "part" : "parts"}`}

          </p>
          {results?.length === 0 && (
            <p>
              No parts match. <Link to="new">Create a custom part</Link> if
              yours is not in the catalogue.
            </p>
          )}
          <ul className="ws-results lib-results">
            {results?.map((c) => (
              <li
                key={c.id}
                className={selected?.id === c.id ? "is-sel" : undefined}
              >
                <button
                  type="button"
                  className="lib-row"
                  aria-pressed={selected?.id === c.id}
                  onClick={() => setSelected(c)}
                >
                  <span className="lib-row-top">
                    <strong className="mono">{c.mpn}</strong>
                    {c.source === "custom" && (
                      <span className="ws-role">Custom</span>
                    )}
                  </span>
                  <small>{c.name}</small>
                  <small>
                    {keySpecs(c)
                      .slice(0, 2)
                      .map((s) => `${s.label} ${s.value}`)
                      .join(" | ") || c.manufacturer}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          {results && results.length < total && (
            <button
              type="button"
              className="btn ws-sm"
              onClick={more}
              disabled={loadingMore}
            >
              {loadingMore ? "Loading..." : "Load more"}
            </button>
          )}
        </div>

        <aside className="lib-detail" aria-label="Part detail">
          {selected ? (
            <PartDetail key={selected.id} part={selected} onRemoved={removed} />
          ) : (
            <p className="ws-muted">Pick a part.</p>
          )}
        </aside>
      </div>
    </section>
  );
}

function PartDetail({
  part,
  onRemoved,
}: {
  part: Component;
  onRemoved: (id: string) => void;
}) {
  const { api, user } = useSession();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const mine = part.source === "custom" && part.owner_id === user.id;
  const specs = Object.entries(part.specs);

  const remove = async () => {
    try {
      await api.library.removeCustom(part.id);
      onRemoved(part.id);
    } catch (e) {
      setError(errorText(e));
      setConfirm(false);
    }
  };

  return (
    <>
      <section className="pp-section" aria-labelledby="lib-component">
        <div className="pp-bar">
          <h2 id="lib-component">Component</h2>
          {part.source === "custom" && <span className="pp-bartag">Custom</span>}
        </div>
        <p className="pp-mpn mono">{part.mpn}</p>
        <p className="pp-blurb">{partBlurb(part)}</p>
        <dl className="pp-specs is-text">
          {[
            ["Manufacturer", part.manufacturer || "-"],
            ["Category", CATEGORY_LABEL[part.category] ?? part.category],
            ["Package", part.package_type || "-"],
            ["Lifecycle", part.lifecycle_status],
            ["Stock", part.stock === null ? "-" : part.stock.toLocaleString()],
            ["Price", part.price === null ? "-" : money(part.price)],
          ].map(([k, v]) => (
            <div key={k} className="pp-spec">
              <dt>{k}</dt>
              <dd className={k === "Lifecycle" ? "cap" : undefined}>{v}</dd>
            </div>
          ))}
        </dl>
        {part.supply_risk.level !== "none" && (
          <p className="pp-risk">Supply risk: {part.supply_risk.reasons.join(", ")}.</p>
        )}
      </section>

      <section className="pp-section" aria-labelledby="lib-specs">
        <div className="pp-bar">
          <h2 id="lib-specs">Specifications</h2>
        </div>
        {specs.length === 0 ? (
          <p className="ws-muted">No specifications yet</p>
        ) : (
          <dl className="pp-specs">
            {specs.map(([k, s]) => (
              <div key={k} className={`pp-spec${s.status === "failed" ? " is-bad" : ""}`}>
                <dt>{specLabel(k)}</dt>
                {/* The datasheet's own wording stays one hover away for anyone checking the parse. */}
                <dd title={s.raw ? `Datasheet: ${s.raw}` : undefined}>{readableSpec(s) || "Unknown"}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {part.datasheet_url && (
        <a href={part.datasheet_url} target="_blank" rel="noreferrer">
          Open datasheet
        </a>
      )}

      <AddToProject part={part} />

      {mine && (
        <div className="ws-panel-actions">
          <Link className="btn ws-sm" to={`${part.id}/edit`}>
            Edit part
          </Link>
          <button
            type="button"
            className="btn ws-sm ws-danger"
            onClick={() => setConfirm(true)}
          >
            Delete part
          </button>
        </div>
      )}
      {error && (
        <p className="ws-error" role="alert">
          {error}
        </p>
      )}

      {confirm && (
        <Modal title="Delete this part?" onClose={() => setConfirm(false)}>
          <p>
            <strong className="mono">{part.mpn}</strong> will be removed from
            your custom parts. Parts already in a BOM stay there.
          </p>
          <div className="ws-panel-actions">
            <button
              type="button"
              className="btn ws-sm"
              onClick={() => setConfirm(false)}
            >
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-primary ws-sm"
              onClick={remove}
            >
              Delete part
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Adds the part to a project's BOM. Inside a project that project is preselected. */
function AddToProject({ part }: { part: Component }) {
  const { api } = useSession();
  const current = useProject()?.id;
  const { path } = useProjects();
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState(current ?? "");
  const [rails, setRails] = useState<string[]>([""]);
  const [rail, setRail] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.projects.list().then(
      (ps) => {
        const editable = ps.filter((p) => p.role !== "viewer");
        setProjects(editable);
        setProject((p) => p || editable[0]?.id || "");
      },
      () => undefined,
    );
  }, [api]);

  useEffect(() => {
    setRails([""]);
    setRail("");
    if (!project) return;
    api.bom.list(project).then(
      (b) => setRails([...new Set(["", ...b.items.map((i) => i.rail)])]),
      () => undefined,
    );
  }, [api, project]);

  if (!projects.length) return null;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const { items } = await api.bom.list(project);
      await api.bom.add(project, {
        component_id: part.id,
        rail,
        designator: nextDesignator(items),
      });
      const name =
        projects.find((p) => p.id === project)?.name ?? "the project";
      setMessage({ ok: true, text: `Added to ${name}.` });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) });
    }
    setBusy(false);
  };

  return (
    <form className="lib-add" onSubmit={add}>
      <h3>Add to a project</h3>
      <div className="lib-add-fields">
        {!current && (
          <label>
            Project
            <select
              value={project}
              onChange={(e) => setProject(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Rail
          <select value={rail} onChange={(e) => setRail(e.target.value)}>
            {rails.map((r) => (
              <option key={r} value={r}>
                {railLabel(r)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button
        type="submit"
        className="btn btn-primary ws-sm"
        disabled={busy || !project}
      >
        {busy ? "Adding..." : "Add to BOM"}
      </button>
      {message && (
        <p
          className={message.ok ? "ws-muted" : "ws-error"}
          role={message.ok ? "status" : "alert"}
        >
          {message.text}
          {message.ok && (
            <>
              {" "}
              <Link to={`${path(project)}/bom`}>Open the board</Link>
            </>
          )}
        </p>
      )}
    </form>
  );
}

/** Custom Part Creator (US-04): every spec is typed the way a datasheet writes it and parsed live. */
function PartForm() {
  const { api } = useSession();
  const { cid } = useParams();
  const inProject = useProject();
  const { path } = useProjects();
  const navigate = useNavigate();
  const [attrs, setAttrs] = useState<AttributeDef[]>([]);
  const [form, setForm] = useState({
    name: "",
    mpn: "",
    manufacturer: "",
    category: "other",
    package_type: "",
    description: "",
    datasheet_url: "",
    price: "",
    stock: "",
  });
  const [specs, setSpecs] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(!cid);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const back = inProject ? `${path(inProject)}/library` : "/library";

  useEffect(() => {
    api.rules.attributes().then(
      (a) =>
        setAttrs(
          a.filter(
            (x) =>
              x.type === "number" &&
              (x.group === "electrical" || x.group === "physical"),
          ),
        ),
      () => undefined,
    );
  }, [api]);

  useEffect(() => {
    if (!cid) return;
    api.library.get(cid).then(
      (c) => {
        setForm({
          name: c.name,
          mpn: c.mpn,
          manufacturer: c.manufacturer,
          category: c.category,
          package_type: c.package_type,
          description: c.description,
          datasheet_url: c.datasheet_url,
          price: c.price === null ? "" : String(c.price),
          stock: c.stock === null ? "" : String(c.stock),
        });
        setSpecs(
          Object.fromEntries(
            Object.entries(c.specs).map(([k, s]) => [
              k,
              s.raw || formatSpec(s),
            ]),
          ),
        );
        setLoaded(true);
      },
      (e) => setError(errorText(e)),
    );
  }, [api, cid]);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const input: CustomPartInput = {
      name: form.name.trim(),
      mpn: form.mpn.trim() || undefined,
      manufacturer: form.manufacturer.trim(),
      category: form.category,
      package_type: form.package_type.trim(),
      description: form.description,
      datasheet_url: form.datasheet_url.trim(),
      price: form.price.trim() ? Number(form.price) : null,
      stock: form.stock.trim() ? Math.round(Number(form.stock)) : null,
      specs: Object.fromEntries(
        Object.entries(specs)
          .filter(([, v]) => v.trim())
          .map(([k, v]) => [k, v.trim()]),
      ),
    };
    try {
      if (cid) await api.library.updateCustom(cid, input);
      else await api.library.createCustom(input);
      navigate(back);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  if (!loaded)
    return (
      <section className="ws-page">
        {error ? (
          <p className="ws-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="ws-muted">Loading part...</p>
        )}
      </section>
    );

  return (
    <section className="ws-page">
      <div className="ws-pagehead">
        <h1>{cid ? "Edit custom part" : "Create custom part"}</h1>
        <Link className="btn ws-sm" to={back}>
          Back to the library
        </Link>
      </div>

      <form className="ws-form lib-form" onSubmit={submit}>
        <fieldset>
          <legend>Part</legend>
          <div className="lib-grid">
            <label>
              Name
              <input
                value={form.name}
                onChange={set("name")}
                required
                autoFocus
              />
            </label>
            <label>
              Part number
              <input
                value={form.mpn}
                onChange={set("mpn")}
                placeholder="Made up if you leave it empty"
              />
            </label>
            <label>
              Manufacturer
              <input value={form.manufacturer} onChange={set("manufacturer")} />
            </label>
            <label>
              Category
              <select value={form.category} onChange={set("category")}>
                {Object.entries(CATEGORY_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              Package
              <input
                value={form.package_type}
                onChange={set("package_type")}
                placeholder="e.g. DIP-8, module"
              />
            </label>
            <label>
              Unit price ($)
              <input
                inputMode="decimal"
                value={form.price}
                onChange={set("price")}
              />
            </label>
            <label>
              Stock
              <input
                inputMode="numeric"
                value={form.stock}
                onChange={set("stock")}
              />
            </label>
            <label>
              Datasheet link
              <input
                type="url"
                value={form.datasheet_url}
                onChange={set("datasheet_url")}
                placeholder="https://"
              />
            </label>
          </div>
          <label>
            Description
            <input value={form.description} onChange={set("description")} />
          </label>
        </fieldset>

        <fieldset>
          <legend>Specs</legend>
          <p className="ws-muted">
            As written, like <code>3.3V</code>
          </p>
          <div className="lib-grid">
            {attrs.map((a) => (
              <SpecField
                key={a.key}
                attr={a}
                value={specs[a.key] ?? ""}
                onChange={(v) => setSpecs((s) => ({ ...s, [a.key]: v }))}
              />
            ))}
          </div>
        </fieldset>

        {error && (
          <p className="ws-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary ws-sm"
          disabled={busy || !form.name.trim()}
        >
          {busy ? "Saving..." : cid ? "Save changes" : "Create part"}
        </button>
      </form>
    </section>
  );
}

/** One spec input with the unit parser's reading shown underneath as you type. */
function SpecField({
  attr,
  value,
  onChange,
}: {
  attr: AttributeDef;
  value: string;
  onChange: (v: string) => void;
}) {
  const { api } = useSession();
  const [parsed, setParsed] = useState<ParsedQuantity | null>(null);

  useEffect(() => {
    setParsed(null);
    if (!value.trim()) return;
    let live = true;
    const t = setTimeout(() => {
      api.library.parse(value.trim(), { attribute: attr.key }).then(
        (p) => live && setParsed(p),
        () => undefined,
      );
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [api, attr.key, value]);

  const id = `spec-${attr.key}`;
  return (
    <label htmlFor={id}>
      {attr.label}
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={
          attr.unit
            ? `in ${attr.unit === "degC" ? "°C" : attr.unit}`
            : undefined
        }
        aria-describedby={`${id}-read`}
      />
      <small
        id={`${id}-read`}
        className={`lib-read${parsed?.status === "failed" ? " is-bad" : ""}`}
        aria-live="polite"
      >
        {parsed &&
          (parsed.status === "failed"
            ? parsed.note || "Could not read this value."
            : `Reads as ${formatSpec({ ...parsed, status: "ok" })}${parsed.status === "ambiguous" ? " (check this)" : ""}`)}
      </small>
    </label>
  );
}
