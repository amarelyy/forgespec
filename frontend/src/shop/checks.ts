import type { ShopKit, ShopPart } from '../index';

/** One slot of the cart: the part picked for it and how many. A slot left out has no line. */
export interface CartLine {
  part: ShopPart;
  qty: number;
}
export type Cart = Record<string, CartLine | undefined>;

export interface Issue {
  /** Stable while the same problem stays, so a dismissed warning stays dismissed. */
  id: string;
  severity: 'error' | 'warning';
  title: string;
  detail: string;
  /** Rows to highlight. */
  slots: string[];
  /** Slots a quick fix may swap, together. */
  fix: string[];
}

export interface Stat {
  label: string;
  value: string;
  tone?: 'ok' | 'warn' | 'err';
}

export interface Result {
  issues: Issue[];
  stats: Stat[];
}

const n = (line: CartLine | undefined, key: string, fallback = 0) => line?.part.specs[key] ?? fallback;
const r1 = (v: number) => Math.round(v * 10) / 10;
const short = (l: CartLine) => l.part.name.replace(/\s*\(.*\)$/, '');

/** Checks a cart the way the rule engine checks a BOM: every rule that can be evaluated with what is in it. */
export function checkCart(kit: ShopKit, cart: Cart): Result {
  const issues: Issue[] = [];
  const add = (severity: Issue['severity'], id: string, title: string, detail: string, slots: string[], fix: string[] = slots.slice(0, 1)) =>
    issues.push({ id, severity, title, detail, slots, fix });

  for (const s of kit.slots)
    if (s.required && !cart[s.id])
      add('warning', `missing-${s.id}`, `No ${s.label.toLowerCase()} in the cart`, `The kit does not work without one. Leave it out only if you already have your own.`, [s.id]);

  const stats = kit.id === 'mini-drone' ? drone(cart, add) : kit.id === 'line-follower' ? lineFollower(cart, add) : kit.id === 'weather-station' ? weather(cart, add) : [];
  issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
  return { issues, stats };
}

type Add = (severity: Issue['severity'], id: string, title: string, detail: string, slots: string[], fix?: string[]) => void;

function drone(c: Cart, add: Add): Stat[] {
  const { motor, battery: bat, esc, fc, frame, props } = c;
  const stats: Stat[] = [];
  const motors = motor?.qty ?? 0;
  const needA = n(motor, 'current_a') * motors;
  const batA = n(bat, 'capacity_mah') / 1000 * n(bat, 'c_rating');

  if (motor && bat) {
    if (batA < needA)
      add('error', 'drone-battery-current', 'Battery too weak for these motors',
        `${motors} × ${short(motor)} pull up to ${needA} A at full throttle, but the ${short(bat)} gives at most ${Math.round(batA)} A. It will sag, overheat and can swell. Pick a battery that gives at least ${needA} A.`,
        ['battery', 'motor'], ['battery']);
    else if (batA < needA * 1.2)
      add('warning', 'drone-battery-headroom', 'Little headroom on the battery',
        `The battery gives ${Math.round(batA)} A and the motors need ${needA} A. It works, but punch-outs will sag the voltage and wear the pack.`, ['battery', 'motor'], ['battery']);
  }
  if (motor && esc && n(esc, 'current_a') < n(motor, 'current_a'))
    add('error', 'drone-esc-current', 'ESC too small for the motors',
      `Each ${short(motor)} draws up to ${n(motor, 'current_a')} A, the ESC is rated ${n(esc, 'current_a')} A per motor. It will burn out at full throttle.`, ['esc', 'motor'], ['esc']);

  const v = n(bat, 'voltage_max_v');
  if (bat) {
    for (const [slot, line, what] of [['motor', motor, 'motors'], ['esc', esc, 'ESC'], ['fc', fc, 'flight controller']] as const)
      if (line && n(line, 'voltage_max_v') && v > n(line, 'voltage_max_v'))
        add('error', `drone-voltage-${slot}`, `Battery voltage too high for the ${what}`,
          `A full ${short(bat)} sits at ${v} V; the ${short(line)} is rated up to ${n(line, 'voltage_max_v')} V.`, ['battery', slot], ['battery']);
  }
  if (frame && props && n(frame, 'prop_in') !== n(props, 'prop_in'))
    add('error', 'drone-props-frame', 'Propellers do not fit the frame',
      `The ${short(frame)} takes ${n(frame, 'prop_in')}" props, these are ${n(props, 'prop_in')}".`, ['props', 'frame'], ['props']);
  if (frame && motor && n(motor, 'prop_in') > n(frame, 'prop_in'))
    add('warning', 'drone-motor-frame', 'Motors are built for a bigger frame',
      `${short(motor)} motors are made for ${n(motor, 'prop_in')}" props; on a ${n(frame, 'prop_in')}" frame they are heavy and waste most of their power.`, ['motor', 'frame'], ['frame', 'props']);

  const weight = Object.values(c).reduce((s, l) => s + n(l, 'weight_g') * (l?.qty ?? 0), 0);
  if (weight) stats.push({ label: 'All-up weight', value: `${weight} g` });
  if (motor && weight) {
    const scale = bat ? Math.min(1.3, n(bat, 'voltage_v') / 14.8) : 1;
    const twr = (n(motor, 'thrust_g') * motors * scale) / weight;
    stats.push({ label: 'Thrust-to-weight', value: `${r1(twr)} : 1`, tone: twr < 1.3 ? 'err' : twr < 2 ? 'warn' : 'ok' });
    if (twr < 1.3)
      add('error', 'drone-twr', 'Too heavy to fly', `The motors lift ${r1(twr)}× the drone's weight. It needs at least 2× to fly well.`, ['motor', 'battery'], ['motor']);
    else if (twr < 2)
      add('warning', 'drone-twr', 'Sluggish: low thrust for the weight', `The motors lift ${r1(twr)}× the weight. Aim for 2× or more so it can climb and recover.`, ['motor', 'battery'], ['motor']);
    if (bat && twr > 0) {
      const hoverA = needA / twr;
      const min = (n(bat, 'capacity_mah') / 1000) * 0.8 / hoverA * 60;
      stats.push({ label: 'Flight time', value: `≈ ${r1(min)} min` });
    }
  }
  if (bat && motor) stats.push({ label: 'Battery current', value: `${Math.round(batA)} A of ${needA} A`, tone: batA < needA ? 'err' : batA < needA * 1.2 ? 'warn' : 'ok' });
  return stats;
}

function lineFollower(c: Cart, add: Add): Stat[] {
  const { mcu, sensor, obstacle, driver, motor, battery: bat, chassis } = c;
  const stats: Stat[] = [];
  if (driver && motor) {
    if (n(motor, 'stall_a') > n(driver, 'peak_a'))
      add('error', 'lf-driver-stall', 'Motor driver too weak for the motors',
        `A stalled ${short(motor)} draws ${n(motor, 'stall_a')} A; the ${short(driver)} handles ${n(driver, 'peak_a')} A peak. It will cut out or burn when the robot hits a wall.`, ['driver', 'motor'], ['driver']);
    else if (n(motor, 'current_a') > n(driver, 'current_a'))
      add('error', 'lf-driver-current', 'Motor driver too weak for the motors', `The motors run at ${n(motor, 'current_a')} A, the driver at ${n(driver, 'current_a')} A.`, ['driver', 'motor'], ['driver']);
  }
  if (driver && bat && n(bat, 'voltage_max_v') > n(driver, 'voltage_max_v'))
    add('error', 'lf-driver-voltage', 'Battery voltage too high for the motor driver',
      `A full ${short(bat)} gives ${n(bat, 'voltage_max_v')} V; the ${short(driver)} is rated up to ${n(driver, 'voltage_max_v')} V.`, ['driver', 'battery'], ['driver']);
  if (mcu && bat) {
    if (n(bat, 'voltage_v') < n(mcu, 'vin_min_v'))
      add('error', 'lf-mcu-vin', 'Battery voltage too low for the controller',
        `The ${short(mcu)} needs at least ${n(mcu, 'vin_min_v')} V on its input; the ${short(bat)} gives ${n(bat, 'voltage_v')} V. It will brown out and reset.`, ['mcu', 'battery'], ['battery']);
    else if (n(bat, 'voltage_max_v') > n(mcu, 'vin_max_v'))
      add('error', 'lf-mcu-vin-high', 'Battery voltage too high for the controller', `The ${short(mcu)} takes up to ${n(mcu, 'vin_max_v')} V.`, ['mcu', 'battery'], ['battery']);
  }
  if (motor && bat) {
    const at = n(bat, 'voltage_v') - n(driver, 'drop_v');
    const ratio = at / n(motor, 'voltage_v');
    if (ratio < 0.7)
      add('warning', 'lf-motor-slow', 'Motors will run slow',
        `${short(motor)} motors are made for ${n(motor, 'voltage_v')} V but get about ${r1(at)} V${driver && n(driver, 'drop_v') > 1 ? ` (the ${short(driver)} drops ${n(driver, 'drop_v')} V)` : ''}. Expect about ${Math.round(ratio * 100)}% of the speed.`,
        ['motor', 'battery', 'driver'], ['battery']);
    else if (ratio > 1.5)
      add('warning', 'lf-motor-overvolt', 'Motors overdriven',
        `${short(motor)} motors are made for ${n(motor, 'voltage_v')} V but get about ${r1(at)} V. They will run hot and wear quickly unless you limit the PWM.`, ['motor', 'battery'], ['motor']);
    if (ratio > 0) stats.push({ label: 'Top speed', value: `≈ ${r1((n(motor, 'rpm') * Math.min(ratio, 1.5) * Math.PI * 0.043) / 60)} m/s` });
  }
  if (mcu) {
    for (const [slot, line] of [['sensor', sensor], ['obstacle', obstacle]] as const) {
      if (!line) continue;
      if (n(line, 'logic_min_v') > n(mcu, 'logic_v'))
        add('warning', `lf-logic-${slot}`, 'Needs a level shifter',
          `The ${short(line)} works at ${n(line, 'logic_min_v')} V only, the ${short(mcu)} at ${n(mcu, 'logic_v')} V. Its signals can damage the controller's pins without a level shifter.`, [slot, 'mcu'], [slot]);
    }
    if (sensor && n(sensor, 'adc') > n(mcu, 'adc'))
      add('warning', 'lf-adc', 'Not enough analog inputs',
        `The ${short(sensor)} has ${n(sensor, 'adc')} analog outputs but the ${short(mcu)} has ${n(mcu, 'adc')} free analog inputs.`, ['sensor', 'mcu'], ['mcu']);
    if (obstacle && n(obstacle, 'uart_needed') > n(mcu, 'uart_free'))
      add('error', 'lf-uart', 'No free serial port for the LiDAR',
        `The LiDAR talks over UART, and the ${short(mcu)}'s only UART is taken by USB. Pick a controller with a spare UART.`, ['obstacle', 'mcu'], ['mcu']);
  }
  if (obstacle && chassis && n(obstacle, 'weight_g') > 100 && n(chassis, 'weight_g') < 60)
    add('warning', 'lf-chassis-load', 'Heavy sensor on a small chassis',
      `The ${short(obstacle)} weighs ${n(obstacle, 'weight_g')} g; the ${short(chassis)} is made for light sensors and will tip over in turns.`, ['chassis', 'obstacle'], ['chassis']);

  const logicA = (n(mcu, 'current_ma') + n(sensor, 'current_ma') + n(obstacle, 'current_ma')) / 1000;
  const runA = n(motor, 'current_a') * (motor?.qty ?? 0) + logicA;
  if (bat && runA > n(bat, 'max_a'))
    add('error', 'lf-battery-current', 'Battery cannot supply the current',
      `Motors and electronics draw about ${r1(runA)} A, the ${short(bat)} gives at most ${n(bat, 'max_a')} A.`, ['battery'], ['battery']);
  if (bat && runA) stats.push({ label: 'Run time', value: `≈ ${Math.round((n(bat, 'capacity_mah') / 1000 / runA) * 60 * 0.8)} min` });
  if (runA) stats.push({ label: 'Current draw', value: `${r1(runA)} A` });
  return stats;
}

function weather(c: Cart, add: Add): Stat[] {
  const { power, mcu, air, charger, boost, case: box } = c;
  const stats: Stat[] = [];
  const avgMa = ['mcu', 'climate', 'rain', 'wind', 'air', 'display'].reduce((s, k) => s + n(c[k], 'avg_ma'), 0);
  const needWh = (avgMa / 1000) * 3.7 * 24;
  stats.push({ label: 'Average draw', value: `${r1(avgMa)} mA` });
  if (power && !n(power, 'mains')) {
    const harvest = n(power, 'solar_w') * 3.5 * 0.6; // ~3.5 sun hours a day, 60% after panel and charger losses
    const days = (n(power, 'capacity_mah') / 1000) * 3.7 / Math.max(needWh, 0.001);
    stats.push({ label: 'Energy a day', value: `${r1(needWh)} Wh of ${r1(harvest)} Wh`, tone: harvest < needWh ? 'err' : harvest < needWh * 2 ? 'warn' : 'ok' });
    stats.push({ label: 'Runs without sun', value: days > 60 ? '60+ days' : `≈ ${r1(days)} days`, tone: days < 1 ? 'err' : days < 3 ? 'warn' : 'ok' });
    if (harvest < needWh)
      add('error', 'ws-solar-budget', 'Solar panel cannot keep up',
        `The station uses about ${r1(needWh)} Wh a day; the ${short(power)} collects about ${r1(harvest)} Wh on a normal day. The battery will run flat. Pick a bigger panel or a lower-power display.`, ['power'], ['power']);
    else if (harvest < needWh * 2)
      add('warning', 'ws-solar-margin', 'Thin solar margin',
        `It collects ${r1(harvest)} Wh a day for ${r1(needWh)} Wh used. A rainy week will drain it.`, ['power'], ['power']);
    if (!charger && !n(mcu, 'has_charger'))
      add('error', 'ws-charger', 'Solar needs a charge controller',
        `A panel wired straight to the cell overcharges it. Add the solar charger, or use the ForgeSpec WS-1 board that has one built in.`, ['charger', 'power'], ['charger']);
    if (!box)
      add('warning', 'ws-enclosure', 'Sensors in the open sun read hot',
        'Outdoors, direct sun can add 5–10 °C to the reading and rain will reach the board. Add the radiation shield.', ['case'], ['case']);
  }
  if (air && power && n(power, 'supply_v') < n(air, 'supply_v') && !boost)
    add('error', 'ws-air-5v', 'Air-quality sensor needs 5 V',
      `The ${short(air)}'s fan needs ${n(air, 'supply_v')} V; the ${short(power)} gives ${n(power, 'supply_v')} V. Add the 5 V boost converter.`, ['air', 'boost', 'power'], ['boost']);
  if (charger && mcu && n(mcu, 'has_charger'))
    add('warning', 'ws-charger-twice', 'Two chargers', `The ${short(mcu)} already charges the battery; the extra charger is not needed.`, ['charger', 'mcu'], ['charger']);
  return stats;
}

export interface Fix {
  /** `part: null` takes an optional part out. */
  changes: { slot: string; part: ShopPart | null }[];
  /** Price difference of the swap, in rupiah. */
  delta: number;
}

/**
 * The cheapest swap, among the slots the issue names, that clears it without adding a new error.
 * Tries every combination of options for those slots, so "bigger frame" can also bring the bigger props.
 */
export function quickFix(kit: ShopKit, parts: Map<string, ShopPart>, cart: Cart, issue: Issue): Fix | null {
  const before = checkCart(kit, cart);
  const known = new Set(before.issues.map((i) => i.id));
  const slots = issue.fix.map((id) => kit.slots.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => !!s);
  // A swap beats taking a part out; removal is only offered when no swap works.
  let best: Fix | null = null;
  let drop: Fix | null = null;

  const walk = (k: number, trial: Cart, changes: Fix['changes']) => {
    if (k === slots.length) {
      if (!changes.length) return;
      const after = checkCart(kit, trial);
      if (after.issues.some((i) => i.id === issue.id || (i.severity === 'error' && !known.has(i.id)))) return;
      const delta = changes.reduce((s, ch) => s + (ch.part?.price ?? 0) * (trial[ch.slot]?.qty ?? 0) - (cart[ch.slot] ? cart[ch.slot]!.part.price * cart[ch.slot]!.qty : 0), 0);
      if (changes.some((ch) => !ch.part)) {
        if (!drop || delta < drop.delta) drop = { changes, delta };
      } else if (!best || delta < best.delta) best = { changes, delta };
      return;
    }
    const slot = slots[k]!;
    walk(k + 1, trial, changes);
    if (!slot.required && cart[slot.id]) walk(k + 1, { ...trial, [slot.id]: undefined }, [...changes, { slot: slot.id, part: null }]);
    for (const id of slot.options) {
      const part = parts.get(id);
      if (!part || cart[slot.id]?.part.id === id) continue;
      walk(k + 1, { ...trial, [slot.id]: { part, qty: cart[slot.id]?.qty ?? slot.qty } }, [...changes, { slot: slot.id, part }]);
    }
  };
  walk(0, cart, []);
  return best ?? drop;
}
