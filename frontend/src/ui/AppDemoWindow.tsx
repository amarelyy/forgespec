import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BomItem, BomSpecValue, ItemIssue } from '../index';
import { BoardCanvas } from '../workspace/BoardCanvas';
import { money } from '../workspace/context';
import { WsIcon } from '../workspace/icons';
import type { WsIconName } from '../workspace/icons';
import { layoutBoard, railNames } from '../workspace/layout';
import { PartPanel } from '../workspace/PartPanel';
import { LogoMark } from './Sprite';
import '@xyflow/react/dist/style.css';
import '../workspace/workspace.css';

/**
 * The demo window: the real workspace screen (its board canvas, part panel and checks) at a fixed desktop size,
 * scaled to fit like a video, with a pretend cursor acting out the script below. All data is sample data.
 */

const W = 1240;
const H = 700;

// ---------- sample project: a line-follower robot ----------
const spec = (raw: string, value: number, unit: string): BomSpecValue => ({ raw, value, unit, status: 'ok', overridden: false });
const NO_RISK = { level: 'none' as const, reasons: [] };

function part(id: string, designator: string, mpn: string, manufacturer: string, name: string, category: string, rail: string, price: number, specs: Record<string, BomSpecValue>, extra: string[] = []): BomItem {
  return {
    id, project_id: 'demo', component_id: `c-${id}`, quantity: 1, unit_price: price, unit_price_override: null, line_total: price, supplier_url: '',
    designator, rail, extra_rails: extra, notes: '', status: 'active', created_at: '', updated_at: '',
    component: { id: `c-${id}`, mpn, manufacturer, name, category, package_type: '', datasheet_url: '', lifecycle_status: 'active', stock: 4200, source: 'api', supply_risk: NO_RISK },
    specs, compatibility: { status: 'ok', issues: [] },
  };
}

const BASE: BomItem[] = [
  part('reg', 'U1', 'LM7805CT', 'Texas Instruments', '5 V 1.5 A linear regulator', 'power', '5V', 0.62, {
    output_voltage: spec('5V', 5, 'V'), output_current_max: spec('1.5A', 1.5, 'A'), voltage_min: spec('7V ~ 35V', 7, 'V'), voltage_max: spec('7V ~ 35V', 35, 'V'),
  }),
  part('drv', 'U3', 'DRV8833PWPR', 'Texas Instruments', 'Dual H-bridge motor driver', 'ic', '5V', 1.85, {
    voltage_min: spec('2.7V ~ 10.8V', 2.7, 'V'), voltage_max: spec('2.7V ~ 10.8V', 10.8, 'V'), current_max: spec('1.5A', 1.5, 'A'),
  }),
  part('ldo', 'U2', 'AMS1117-3.3', 'Advanced Monolithic Systems', '3.3 V 1 A LDO regulator', 'power', '3V3', 0.18, {
    output_voltage: spec('3.3V', 3.3, 'V'), output_current_max: spec('1A', 1, 'A'), voltage_min: spec('4.75V ~ 15V', 4.75, 'V'), voltage_max: spec('4.75V ~ 15V', 15, 'V'),
  }, ['5V']),
  part('mcu', 'U4', 'STM32F407VGT6', 'STMicroelectronics', 'ARM Cortex-M4 microcontroller', 'mcu', '3V3', 11.2, {
    voltage_min: spec('1.8V ~ 3.6V', 1.8, 'V'), voltage_max: spec('1.8V ~ 3.6V', 3.6, 'V'), current_max: spec('240mA', 0.24, 'A'),
  }),
];
const SENSOR = part('bme', 'U5', 'BME280', 'Bosch Sensortec', 'Humidity, pressure and temperature sensor', 'sensor', '5V', 4.75, {
  voltage_min: spec('1.71V ~ 3.6V', 1.71, 'V'), voltage_max: spec('1.71V ~ 3.6V', 3.6, 'V'),
});
// The issue exactly as the rule engine words it (the panel strips the rule name and formula).
const WRONG_RAIL: ItemIssue = {
  rule_id: 'prebuilt-supply-voltage-range', rule_name: 'Supply voltage within input range', severity: 'error',
  message: 'Supply voltage within input range: U1 LM7805CT conflicts with U5 BME280 (between(a.output_voltage, b.voltage_min, b.voltage_max))',
  attributes: ['output_voltage', 'voltage_min', 'voltage_max'], item_ids: ['reg', 'bme'],
};
const COMMIT_MSG = 'Move BME280 to the 3.3 V rail';
const LINKS: [string, string][] = [['ldo', 'mcu']];
// The demo board is a still picture: no joints, boards, text or custom rail colours.

// ---------- the script ----------
type Phase = { ms: number; caption: number; target?: string; down?: boolean };
const SCRIPT: Phase[] = [
  { ms: 1300, caption: 0 }, //                         0 board, all checks pass
  { ms: 800, caption: 0, target: 'add' }, //           1 cursor to Add part
  { ms: 260, caption: 0, target: 'add', down: true }, //2 click
  { ms: 1100, caption: 0 }, //                         3 Add part window, typing
  { ms: 700, caption: 0 }, //                          4 result shows
  { ms: 700, caption: 0, target: 'pick' }, //          5 cursor to Add
  { ms: 260, caption: 0, target: 'pick', down: true }, //6 click
  { ms: 2600, caption: 1 }, //                         7 on the 5V rail: both parts fail
  { ms: 800, caption: 2, target: 'rail' }, //          8 cursor to the rail picker
  { ms: 700, caption: 2, target: 'opt' }, //           9 picker open, cursor to 3V3
  { ms: 260, caption: 2, target: 'opt', down: true }, //10 click
  { ms: 2000, caption: 2 }, //                         11 on 3V3: all pass
  { ms: 800, caption: 3, target: 'commit' }, //        12 cursor to Commit
  { ms: 260, caption: 3, target: 'commit', down: true }, //13 click
  { ms: 1300, caption: 3 }, //                         14 commit window, typing
  { ms: 600, caption: 3, target: 'save' }, //          15 cursor to Commit in the window
  { ms: 260, caption: 3, target: 'save', down: true }, //16 click
  { ms: 1800, caption: 3 }, //                         17 saved
  { ms: 800, caption: 4, target: 'invite' }, //        18 cursor to Invite
  { ms: 260, caption: 4, target: 'invite', down: true }, //19 click
  { ms: 1000, caption: 4 }, //                         20 invite window, typing a name
  { ms: 700, caption: 4, target: 'inv-pick' }, //      21 cursor to Invite on the result
  { ms: 260, caption: 4, target: 'inv-pick', down: true }, //22 click
  { ms: 700, caption: 4, target: 'inv-send' }, //      23 asked to confirm, cursor to Send invite
  { ms: 260, caption: 4, target: 'inv-send', down: true }, //24 click
  { ms: 2800, caption: 4 }, //                         25 sent
];
const TEAMMATE = 'Budi';
const REDUCED = 7; // reduced motion: hold on the moment the check fails

const SIDE: [string, WsIconName, boolean?][] = [
  ['BOM', 'bom', true], ['History', 'history'], ['Sub-asm', 'sub'], ['Team', 'team'], ['Export', 'export'], ['Library', 'library'], ['Rules', 'rules'],
];

interface Props {
  playing: boolean;
  reduce: boolean;
  onStep: (caption: number) => void;
}

export default function AppDemoWindow({ playing, reduce, onStep }: Props) {
  const [phase, setPhase] = useState(reduce ? REDUCED : 0);
  const [typed, setTyped] = useState(0);
  const [scale, setScale] = useState(1);
  const [cursor, setCursor] = useState({ x: W * 0.55, y: H * 0.6 });
  const viewport = useRef<HTMLDivElement>(null);
  const app = useRef<HTMLDivElement>(null);

  // Scale the fixed-size screen to the width it is given, like a video.
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => setPhase((p) => (p + 1) % SCRIPT.length), SCRIPT[phase]!.ms);
    return () => clearTimeout(id);
  }, [playing, phase]);

  useEffect(() => onStep(SCRIPT[phase]!.caption), [phase, onStep]);

  // Typing in the two windows, one character at a time.
  const typing = phase === 3 ? 'BME280' : phase === 14 ? COMMIT_MSG : phase === 20 ? TEAMMATE.toLowerCase() : '';
  useEffect(() => {
    setTyped(0);
    if (!typing || !playing) return;
    const per = phase === 3 || phase === 20 ? 110 : 34;
    const id = window.setInterval(() => setTyped((n) => (n >= typing.length ? n : n + 1)), per);
    return () => clearInterval(id);
  }, [typing, phase, playing]);

  // State of the board at this point in the script.
  const added = phase >= 7;
  const moved = phase >= 11;
  const items = useMemo(() => {
    if (!added) return BASE;
    if (moved) return [...BASE, { ...SENSOR, rail: '3V3' }];
    const flag = (i: BomItem): BomItem => ({ ...i, compatibility: { status: 'error', issues: [WRONG_RAIL] } });
    return [flag(BASE[0]!), ...BASE.slice(1), flag(SENSOR)];
  }, [added, moved]);
  const lanes = useMemo(() => layoutBoard(items), [items]);
  const selected = added ? 'bme' : null;
  const item = items.find((i) => i.id === selected) ?? null;
  const problems = items.filter((i) => i.compatibility.status !== 'ok');
  const total = items.reduce((s, i) => s + (i.line_total ?? 0), 0);
  const addOpen = phase >= 3 && phase <= 6;
  const pickerOpen = phase === 9 || phase === 10;
  const commitOpen = phase >= 14 && phase <= 16;
  const saved = phase >= 17 && phase <= 19;
  const inviteOpen = phase >= 20;
  const inviteSent = phase === 25;
  const step = SCRIPT[phase]!;

  // The cursor glides to whatever the script points at.
  useLayoutEffect(() => {
    if (!step.target || !app.current) return;
    const el = app.current.querySelector<HTMLElement>(`[data-demo="${step.target}"]`) ?? (step.target === 'rail' ? app.current.querySelector<HTMLElement>('.ws-panel select') : null);
    if (!el) return;
    const a = app.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setCursor({ x: (r.left - a.left + r.width * 0.55) / scale, y: (r.top - a.top + r.height * 0.6) / scale });
  }, [step.target, scale, phase]);

  // Where the rail picker's list opens: under the real select in the part panel.
  const [menuAt, setMenuAt] = useState({ x: 0, y: 0, w: 0 });
  useLayoutEffect(() => {
    if (!pickerOpen || !app.current) return;
    const sel = app.current.querySelector<HTMLElement>('.ws-panel select');
    if (!sel) return;
    const a = app.current.getBoundingClientRect();
    const r = sel.getBoundingClientRect();
    setMenuAt({ x: (r.left - a.left) / scale, y: (r.bottom - a.top) / scale + 2, w: r.width / scale });
  }, [pickerOpen, scale]);

  return (
    <div ref={viewport} className="demo-viewport" style={{ height: H * scale }}>
      <div ref={app} className={`demo-app${phase === SCRIPT.length - 1 ? ' is-ending' : ''}`} style={{ transform: `scale(${scale})` }} inert aria-hidden="true">
        <div className="ws">
          <header className="ws-top">
            <span className="ws-brand">
              <LogoMark />
            </span>
            <span className="ws-slash">/</span>
            <strong className="ws-project">Line follower</strong>
            <div className="ws-actions">
              <div className="ws-switch">
                <button type="button" aria-pressed="true">Canvas</button>
                <button type="button" aria-pressed="false">Split</button>
                <button type="button" aria-pressed="false">List</button>
              </div>
              <span className="ws-role">admin</span>
              <button type="button" className={`btn ws-sm ws-invite${step.down && step.target === 'invite' ? ' is-down' : ''}`} data-demo="invite">
                <WsIcon name="team" />
                Invite
              </button>
              <button type="button" className={`btn btn-primary ws-sm${step.down && step.target === 'commit' ? ' is-down' : ''}`} data-demo="commit">
                Commit
              </button>
            </div>
            <span className="ws-iconbtn ws-bell">
              <WsIcon name="bell" />
            </span>
            <span className="ws-userbtn">
              <span className="ws-avatar">
                <WsIcon name="user" />
              </span>
              <span className="ws-username">Ana</span>
            </span>
          </header>

          <nav className="ws-side">
            <span className="ws-nav ws-back">
              <WsIcon name="back" />
              Back
            </span>
            {SIDE.map(([label, icon, on], i) => (
              <span key={label} className={`ws-nav${on ? ' is-on' : ''}${i === 5 ? ' is-split' : ''}`}>
                <WsIcon name={icon} />
                {label}
              </span>
            ))}
          </nav>

          <main className="ws-main">
            {/* The demo always shows the side panel (board checks, then the sensor). */}
            <div className="ws-board has-panel">
              <div className="ws-stage view-canvas">
                <div className="ws-canvas">
                  <BoardCanvas
                    lanes={lanes}
                    selected={selected}
                    canEdit
                    links={LINKS}
                    joints={{}}
                    rotations={{}}
                    shifts={{}}
                    pcbs={[]}
                    silks={[]}
                    railColors={{}}
                    picked={null}
                    onTap={() => undefined}
                    onDrop={() => undefined}
                    onJointMove={() => undefined}
                    onJointRemove={() => undefined}
                    onShift={() => undefined}
                    onPick={() => undefined}
                    onPcbResize={() => undefined}
                    onGroupMove={() => undefined}
                    onSelect={() => undefined}
                    onWire={() => undefined}
                    onUnwire={() => undefined}
                    onLink={() => undefined}
                    onUnlink={() => undefined}
                    onMove={() => undefined}
                    onRailMove={() => undefined}
                    onRailResize={() => undefined}
                  />
                </div>
                <div className="ws-tools">
                  <button type="button" className={`btn btn-primary ws-sm${step.down && step.target === 'add' ? ' is-down' : ''}`} data-demo="add">
                    <WsIcon name="plus" />
                    Add part
                  </button>
                  <button type="button" className="btn ws-sm">Add rail</button>
                  <button type="button" className="btn ws-sm">Auto-layout</button>
                </div>
                {saved && <p className="ws-toast">Saved version 15: {COMMIT_MSG}</p>}
              </div>

              <aside className={`ws-panel${item ? ' is-part' : ''}`}>
                {item ? (
                  <PartPanel item={item} rails={railNames(items)} canEdit onClose={() => undefined} onPatch={() => undefined} onOverride={() => undefined} onReset={() => undefined} onRemove={() => undefined} />
                ) : (
                  <>
                    <h2>Board checks</h2>
                    <p className="ws-muted">
                      Select a part to edit it. Drag from a part port to another rail to wire it there too, or to another part to wire the two together.
                    </p>
                    <p className="pill p-ok ws-allok">All checks pass</p>
                  </>
                )}
              </aside>

              <footer className="ws-status">
                <span className={problems.length ? 'is-error' : ''}>{problems.length} parts with errors</span>
                <span>0 with warnings</span>
                <span>{items.length} parts</span>
                <span>Total {money(total)}</span>
              </footer>
            </div>
          </main>
        </div>

        {pickerOpen && (
          <ul className="ws-pop ws-menu demo-menu" style={{ left: menuAt.x, top: menuAt.y, width: menuAt.w }}>
            <li>5V</li>
            <li data-demo="opt" className="is-hover">3V3</li>
          </ul>
        )}

        {(addOpen || commitOpen) && (
          <div className="demo-backdrop">
            <div className="dialog ws-modal demo-modal">
              <div className="ws-modal-body">
                <div className="ws-modal-head">
                  <h2>{addOpen ? 'Add part' : 'Commit version'}</h2>
                  <span className="ws-iconbtn">
                    <WsIcon name="close" />
                  </span>
                </div>
                {addOpen ? (
                  <>
                    <div className="ws-form">
                      <label>
                        Part number or name
                        <input readOnly value={phase === 3 ? 'BME280'.slice(0, typed) : 'BME280'} placeholder="e.g. LM7805" />
                      </label>
                      <label>
                        Connect to rail
                        <select value="5V" disabled={false} onChange={() => undefined}>
                          <option value="5V">5V</option>
                        </select>
                      </label>
                    </div>
                    {phase === 3 && typed >= 2 && <p className="ws-muted">Searching...</p>}
                    {phase >= 4 && (
                      <ul className="ws-results">
                        <li>
                          <span>
                            <strong className="mono">BME280</strong>
                            <small>Supply 1.71 to 3.6 V</small>
                            <small>Bosch Sensortec | {money(4.75)}</small>
                          </span>
                          <button type="button" className={`btn btn-primary ws-sm${phase === 6 ? ' is-down' : ''}`} data-demo="pick">
                            Add
                          </button>
                        </li>
                      </ul>
                    )}
                  </>
                ) : (
                  <div className="ws-form">
                    <label>
                      What changed? (optional)
                      <input readOnly value={phase === 14 ? COMMIT_MSG.slice(0, typed) : COMMIT_MSG} />
                    </label>
                    <button type="button" className={`btn btn-primary ws-sm${phase === 16 ? ' is-down' : ''}`} data-demo="save">
                      Commit
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {inviteOpen && (
          <div className="demo-backdrop">
            <div className="dialog ws-modal demo-modal">
              <div className="ws-modal-body">
                <div className="ws-modal-head">
                  <h2>Add collaborators to Line follower</h2>
                  <span className="ws-iconbtn">
                    <WsIcon name="close" />
                  </span>
                </div>
                <div className="ws-form">
                  <label>
                    Name or email
                    <input readOnly value={phase === 20 ? TEAMMATE.toLowerCase().slice(0, typed) : TEAMMATE.toLowerCase()} />
                  </label>
                </div>
                {phase >= 21 && (
                  <ul className="ws-people">
                    <li className={phase === 23 || phase === 24 ? 'is-asking' : undefined}>
                      <span className="who">
                        <strong>{TEAMMATE} Santoso</strong>
                        <small>budi@example.com</small>
                      </span>
                      {inviteSent ? (
                        <span className="ws-role">Invited</span>
                      ) : phase >= 23 ? (
                        <span className="tm-confirm">
                          <span>
                            Invite as <b>Editor</b>?
                          </span>
                          <button type="button" className={`btn btn-primary ws-sm${phase === 24 ? ' is-down' : ''}`} data-demo="inv-send">
                            Send invite
                          </button>
                        </span>
                      ) : (
                        <button type="button" className={`btn ws-sm${phase === 22 ? ' is-down' : ''}`} data-demo="inv-pick">
                          Invite
                        </button>
                      )}
                    </li>
                  </ul>
                )}
                {inviteSent && <p className="tm-ok">Invitation sent to {TEAMMATE}. They join when they accept it.</p>}
              </div>
            </div>
          </div>
        )}

        {!reduce && (
          <svg className={`demo-cursor${step.down ? ' is-down' : ''}`} style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }} viewBox="0 0 24 24" width="26" height="26">
            <path d="M4 2l15 11-6.5 1.2L16.5 21l-3 1.4-3.6-6.6L4 20z" />
          </svg>
        )}
      </div>
    </div>
  );
}
