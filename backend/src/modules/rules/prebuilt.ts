import { RuleDef } from './engine';

/**
 * Pre-built, global, read-only rules (Rule Engine > Pre-built Rules).
 * Seeded into the `rules` table with project_id = NULL on migrate.
 *
 * Each rule has a `category` (voltage, current, physical) that the Rules page groups by.
 *
 * The BOM has no netlist, so electrical cross-checks only compare parts on the
 * same `rail` (an optional label on each BOM line, empty = default rail).
 */
export const PREBUILT_RULES: RuleDef[] = [
  {
    id: 'prebuilt-supply-voltage-range',
    category: 'voltage',
    name: 'Supply voltage within input range',
    description: 'A power part\'s output voltage must lie inside the supply range of every consumer on the same rail.',
    severity: 'error',
    kind: 'pair',
    applies_a: 'a.category == "power" and not (a.output_voltage == 0)',
    applies_b: 'b.category != "power" and a.rail == b.rail',
    formula: 'between(a.output_voltage, b.voltage_min, b.voltage_max)',
  },
  {
    id: 'prebuilt-current-budget',
    category: 'current',
    name: 'Supply current budget',
    description: 'Total current drawn by consumers on a rail must not exceed what the supply can deliver.',
    severity: 'error',
    kind: 'aggregate',
    applies_a: 'a.category == "power"',
    applies_b: 'b.category != "power" and a.rail == b.rail',
    formula: 'sum(b.current_max * b.quantity) <= a.output_current_max * a.quantity',
  },
  {
    id: 'prebuilt-supply-voltage-sanity',
    category: 'voltage',
    name: 'Supply range is valid',
    description: 'Minimum supply voltage cannot be greater than maximum. Usually a unit-parsing mistake.',
    severity: 'warning',
    kind: 'single',
    applies_a: '',
    applies_b: '',
    formula: 'a.voltage_min <= a.voltage_max',
  },
  {
    id: 'prebuilt-current-headroom',
    category: 'current',
    name: 'Supply keeps 20% headroom',
    description: 'A supply that is loaded past 80% of its rating runs hot and sags under spikes. Keep some margin.',
    severity: 'warning',
    kind: 'aggregate',
    applies_a: 'a.category == "power"',
    applies_b: 'b.category != "power" and a.rail == b.rail',
    formula: 'sum(b.current_max * b.quantity) <= 0.8 * a.output_current_max * a.quantity',
  },
  {
    id: 'prebuilt-logic-levels',
    category: 'voltage',
    name: 'Logic levels match',
    description: 'A part driving a higher logic level than its neighbour on the same rail tolerates can damage it.',
    severity: 'warning',
    kind: 'pair',
    applies_a: 'a.logic_voltage > 0',
    applies_b: 'b.logic_voltage > 0 and a.rail == b.rail',
    formula: 'a.logic_voltage <= b.logic_voltage + 0.3',
  },
  {
    id: 'prebuilt-temp-sanity',
    category: 'thermal',
    name: 'Temperature range is valid',
    description: 'The lowest operating temperature cannot be above the highest. Usually a unit-parsing mistake.',
    severity: 'warning',
    kind: 'single',
    applies_a: '',
    applies_b: '',
    formula: 'a.temp_min_c <= a.temp_max_c',
  },
  {
    id: 'prebuilt-fits-board',
    category: 'physical',
    name: 'Component fits on board',
    description: 'Footprint of a component must fit inside the PCB or enclosure footprint (either orientation).',
    severity: 'warning',
    kind: 'pair',
    applies_a: 'a.category == "pcb" or a.category == "enclosure"',
    applies_b: 'b.category != "pcb" and b.category != "enclosure"',
    formula:
      'min(b.width_mm, b.length_mm) <= min(a.width_mm, a.length_mm) and max(b.width_mm, b.length_mm) <= max(a.width_mm, a.length_mm)',
  },
  {
    id: 'prebuilt-fits-height',
    category: 'physical',
    name: 'Component fits under enclosure height',
    description: 'Height of a component must not exceed the enclosure height.',
    severity: 'warning',
    kind: 'pair',
    applies_a: 'a.category == "enclosure"',
    applies_b: 'b.category != "pcb" and b.category != "enclosure"',
    formula: 'b.height_mm <= a.height_mm',
  },
];
