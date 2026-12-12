/**
 * The shop: ready-made kits for known projects. Each kit has slots (frame, motors, battery...), each slot a few parts
 * to pick from, and packages that fill the slots for a starting point. Prices are in rupiah.
 * Specs are plain numbers so the web app can check a cart before checkout (battery against motors, and so on).
 */

export interface ShopPart {
  id: string;
  name: string;
  /** One line on what makes this option different. */
  blurb: string;
  price: number;
  /** Made by the ForgeSpec team rather than bought in. */
  house?: boolean;
  specs: Record<string, number>;
}

export interface Slot {
  id: string;
  label: string;
  /** How many of the part one kit needs, e.g. 4 motors. */
  qty: number;
  /** The kit does not work without it (it can still be left out, with a warning). */
  required: boolean;
  options: string[];
}

export interface Package {
  id: string;
  name: string;
  summary: string;
  badge?: string;
  picks: Record<string, string | null>;
}

export interface Kit {
  id: string;
  name: string;
  tagline: string;
  description: string;
  tags: string[];
  slots: Slot[];
  packages: Package[];
}

export const SHIPPING = 25_000;

const p = (id: string, name: string, price: number, blurb: string, specs: Record<string, number>, house = false): ShopPart => ({ id, name, price, blurb, specs, ...(house ? { house } : {}) });

export const PARTS: ShopPart[] = [
  // ---- Mini drone (3-inch quad) ----
  p('fs-frame-3', 'ForgeSpec Carbon 3" frame', 285_000, 'Designed in-house, 145 mm wheelbase, 3 mm arms', { weight_g: 38, prop_in: 3 }, true),
  p('frame-3', '3" carbon frame', 210_000, 'Common market frame, 4 mm arms', { weight_g: 44, prop_in: 3 }),
  p('frame-5', '5" freestyle frame', 340_000, 'Bigger frame for 5" props and heavier motors', { weight_g: 112, prop_in: 5 }),
  p('fs-fc-f4', 'ForgeSpec FS-F4 flight controller', 650_000, 'Hand-built by the ForgeSpec team, F405 MCU, 2–6S input', { voltage_max_v: 25.2, weight_g: 7 }, true),
  p('fc-f405', 'F405 mini flight controller', 520_000, 'Off-the-shelf 20×20 board, 2–6S input', { voltage_max_v: 25.2, weight_g: 6 }),
  p('fc-f722', 'F722 flight controller', 780_000, 'Faster MCU, more UARTs, 3–6S input', { voltage_max_v: 25.2, weight_g: 8 }),
  p('fs-esc-25', 'ForgeSpec 4-in-1 ESC 25A', 590_000, 'Hand-built, 25 A per motor, up to 4S', { current_a: 25, voltage_max_v: 16.8, weight_g: 9 }, true),
  p('esc-35', '4-in-1 ESC 35A', 720_000, '35 A per motor, up to 6S', { current_a: 35, voltage_max_v: 25.2, weight_g: 12 }),
  p('esc-45', '4-in-1 ESC 45A', 890_000, '45 A per motor, up to 6S', { current_a: 45, voltage_max_v: 25.2, weight_g: 15 }),
  p('mot-1404', '1404 3800KV motor', 95_000, 'Light and efficient, ~280 g thrust each', { current_a: 9, voltage_max_v: 16.8, thrust_g: 280, weight_g: 9, prop_in: 3 }),
  p('mot-1505', '1505 3600KV motor', 135_000, 'Punchier, ~420 g thrust each', { current_a: 14, voltage_max_v: 16.8, thrust_g: 420, weight_g: 14, prop_in: 3 }),
  p('mot-2004', '2004 3000KV motor', 185_000, 'Much faster, ~650 g thrust each, up to 6S', { current_a: 24, voltage_max_v: 25.2, thrust_g: 650, weight_g: 24, prop_in: 3 }),
  p('mot-2207', '2207 2400KV racing motor', 260_000, 'Race power, ~1250 g thrust each, needs 5" props', { current_a: 38, voltage_max_v: 25.2, thrust_g: 1250, weight_g: 33, prop_in: 5 }),
  p('props-3', '3" tri-blade props (8 pcs)', 25_000, 'Two sets of four', { weight_g: 8, prop_in: 3 }),
  p('props-5', '5" tri-blade props (8 pcs)', 45_000, 'For 5" frames', { weight_g: 18, prop_in: 5 }),
  p('bat-3s-650', '3S 650 mAh 75C LiPo', 145_000, '11.1 V, up to 49 A', { voltage_v: 11.1, voltage_max_v: 12.6, capacity_mah: 650, c_rating: 75, weight_g: 58 }),
  p('bat-4s-650', '4S 650 mAh 75C LiPo', 195_000, '14.8 V, up to 49 A', { voltage_v: 14.8, voltage_max_v: 16.8, capacity_mah: 650, c_rating: 75, weight_g: 78 }),
  p('bat-4s-850', '4S 850 mAh 100C LiPo', 245_000, '14.8 V, up to 85 A', { voltage_v: 14.8, voltage_max_v: 16.8, capacity_mah: 850, c_rating: 100, weight_g: 100 }),
  p('bat-4s-1300', '4S 1300 mAh 120C LiPo', 365_000, '14.8 V, up to 156 A', { voltage_v: 14.8, voltage_max_v: 16.8, capacity_mah: 1300, c_rating: 120, weight_g: 165 }),
  p('bat-6s-1100', '6S 1100 mAh 120C LiPo', 520_000, '22.2 V, up to 132 A', { voltage_v: 22.2, voltage_max_v: 25.2, capacity_mah: 1100, c_rating: 120, weight_g: 190 }),
  p('rx-elrs', 'ExpressLRS 2.4 GHz receiver', 185_000, 'Long range, low latency', { weight_g: 1 }),
  p('cam-analog', 'Analog FPV camera + 400 mW VTX', 450_000, 'Low latency video', { weight_g: 12 }),
  p('cam-hd', 'Digital HD FPV camera system', 1_650_000, 'Sharp 720p video, heavier', { weight_g: 32 }),

  // ---- Line follower robot ----
  p('fs-lf-chassis', 'ForgeSpec LF-1 PCB chassis', 120_000, 'Hand-built: the circuit board is the chassis', { weight_g: 40 }, true),
  p('lf-acrylic', '2WD acrylic chassis + caster', 65_000, 'Roomy deck for bigger sensors', { weight_g: 90 }),
  p('mcu-nano', 'Arduino Nano compatible (ATmega328P)', 55_000, '5 V logic, 8 analog inputs, one shared UART', { logic_v: 5, vin_min_v: 7, vin_max_v: 12, uart_free: 0, adc: 8, current_ma: 25 }),
  p('mcu-esp32', 'ESP32 DevKit', 85_000, '3.3 V logic, Wi-Fi and Bluetooth, two free UARTs', { logic_v: 3.3, vin_min_v: 5, vin_max_v: 15, uart_free: 2, adc: 8, current_ma: 80 }),
  p('fs-lf-brain', 'ForgeSpec LF Brain (RP2040)', 210_000, 'Hand-built controller with on-board regulator, 5–16 V in', { logic_v: 3.3, vin_min_v: 5, vin_max_v: 16, uart_free: 2, adc: 4, current_ma: 40 }, true),
  p('sen-ir5', '5-channel IR line sensor', 45_000, 'Classic black-line tracking, 5 V outputs', { logic_min_v: 5, logic_max_v: 5, adc: 5, current_ma: 60 }),
  p('sen-qtr8', '8-channel analog IR array', 120_000, 'Smooth, precise line position, 3.3–5 V', { logic_min_v: 3.3, logic_max_v: 5, adc: 8, current_ma: 100 }),
  p('sen-colour', 'TCS34725 colour sensor (I²C)', 70_000, 'Follows coloured lines and reads colour marks', { logic_min_v: 3.3, logic_max_v: 5, adc: 0, current_ma: 20 }),
  p('obs-ultra', 'HC-SR04 ultrasonic sensor', 18_000, 'Cheap obstacle distance, 5 V only', { logic_min_v: 5, logic_max_v: 5, current_ma: 15 }),
  p('obs-tof', 'VL53L1X time-of-flight sensor', 95_000, 'Laser distance up to 4 m, 3.3–5 V', { logic_min_v: 3.3, logic_max_v: 5, current_ma: 20 }),
  p('obs-lidar', '2D 360° LiDAR', 1_150_000, 'Maps the room around the robot, needs a free UART', { logic_min_v: 3.3, logic_max_v: 5, current_ma: 500, uart_needed: 1, weight_g: 190 }),
  p('drv-tb6612', 'TB6612FNG motor driver', 25_000, '1.2 A per motor (3.2 A peak), up to 13.5 V', { current_a: 1.2, peak_a: 3.2, voltage_max_v: 13.5, drop_v: 0.3 }),
  p('drv-drv8833', 'DRV8833 motor driver', 30_000, '1.5 A per motor, up to 10.8 V', { current_a: 1.5, peak_a: 2, voltage_max_v: 10.8, drop_v: 0.3 }),
  p('drv-l298n', 'L298N motor driver', 35_000, '2 A per motor, up to 35 V, but drops ~2 V', { current_a: 2, peak_a: 3, voltage_max_v: 35, drop_v: 2 }),
  p('mot-n20-300', 'N20 6 V 300 RPM gear motor', 45_000, 'Steady and easy to tune', { voltage_v: 6, current_a: 0.1, stall_a: 0.8, rpm: 300 }),
  p('mot-n20-1000', 'N20 6 V 1000 RPM gear motor', 55_000, 'Fast, for racing tracks', { voltage_v: 6, current_a: 0.25, stall_a: 1.6, rpm: 1000 }),
  p('mot-jga25', 'JGA25 12 V 500 RPM gear motor', 95_000, 'Strong, carries heavy sensors', { voltage_v: 12, current_a: 0.35, stall_a: 2.8, rpm: 500 }),
  p('bat-2x18650', '2× 18650 Li-ion pack (7.4 V 2600 mAh)', 160_000, 'Safe, long running', { voltage_v: 7.4, voltage_max_v: 8.4, capacity_mah: 2600, max_a: 10 }),
  p('bat-4xaa', '4× AA NiMH pack (4.8 V)', 60_000, 'Easy to recharge, weak', { voltage_v: 4.8, voltage_max_v: 5.6, capacity_mah: 2000, max_a: 2 }),
  p('bat-3s-1000', '3S LiPo 1000 mAh 25C (11.1 V)', 175_000, 'High voltage for 12 V motors', { voltage_v: 11.1, voltage_max_v: 12.6, capacity_mah: 1000, max_a: 25 }),
  p('lf-wheels', '43 mm rubber wheels (pair)', 30_000, 'Grippy tyres for N20 and JGA25 shafts', {}),

  // ---- Weather station ----
  p('ws-esp32c3', 'ESP32-C3 mini board', 65_000, 'Wi-Fi, deep sleep, 3.3 V logic', { logic_v: 3.3, avg_ma: 4, has_charger: 0 }),
  p('fs-ws-board', 'ForgeSpec WS-1 station board', 340_000, 'Hand-built ESP32-S3 board with solar charger on board', { logic_v: 3.3, avg_ma: 5, has_charger: 1 }, true),
  p('ws-bme280', 'BME280 temp / humidity / pressure', 65_000, 'All three in one tiny sensor', { logic_min_v: 3.3, logic_max_v: 3.6, avg_ma: 0.01 }),
  p('ws-sht31', 'SHT31 + BMP390 precision pair', 185_000, '±0.2 °C and ±0.5 hPa, research grade', { logic_min_v: 3.3, logic_max_v: 5, avg_ma: 0.02 }),
  p('ws-dht22', 'DHT22 temp / humidity', 35_000, 'Cheap, no pressure, ±0.5 °C', { logic_min_v: 3.3, logic_max_v: 5, avg_ma: 0.05 }),
  p('ws-rain', 'Tipping-bucket rain gauge', 210_000, 'Rainfall in mm, no power needed', { avg_ma: 0 }),
  p('ws-wind', 'Cup anemometer + wind vane', 450_000, 'Wind speed and direction', { avg_ma: 0.5 }),
  p('ws-pm25', 'PMS5003 PM2.5 air-quality sensor', 280_000, 'Fine dust, needs a 5 V supply', { supply_v: 5, avg_ma: 20 }),
  p('ws-oled', '0.96" OLED display', 45_000, 'Always on, bright', { avg_ma: 20 }),
  p('ws-epaper', '2.9" e-paper display', 165_000, 'Readable in sun, no power between updates', { avg_ma: 0.1 }),
  p('ws-usb', 'USB 5 V wall adapter', 55_000, 'Mains power indoors or on a balcony', { supply_v: 5, solar_w: 0, capacity_mah: 0, mains: 1 }),
  p('ws-solar1', '18650 cell + 1 W solar panel', 150_000, 'Small and cheap off-grid power', { supply_v: 3.7, solar_w: 1, capacity_mah: 3000, mains: 0 }),
  p('ws-solar3', '18650 cell + 3 W solar panel', 230_000, 'Off-grid for low-power setups', { supply_v: 3.7, solar_w: 3, capacity_mah: 3000, mains: 0 }),
  p('ws-solar6', '2× 18650 + 6 W solar panel', 390_000, 'Off-grid with headroom for cloudy weeks', { supply_v: 3.7, solar_w: 6, capacity_mah: 6000, mains: 0 }),
  p('ws-charger', 'TP4056 solar charge module', 15_000, 'Charges the cell from the panel safely', {}),
  p('ws-boost', 'MT3608 5 V boost converter', 15_000, 'Gives 5 V sensors their supply from a 3.7 V cell', { boost_v: 5 }),
  p('ws-case', 'Radiation shield enclosure', 175_000, 'Keeps sun and rain off the sensors', {}),
];

export const KITS: Kit[] = [
  {
    id: 'mini-drone',
    name: 'Mini drone',
    tagline: 'A 3-inch FPV quadcopter kit for self-assembly.',
    description: 'Everything for a 3-inch quadcopter: frame, flight controller, ESC, four motors, props, battery, radio and FPV camera. Start from the ForgeSpec hand-built electronics or from market parts, then swap anything.',
    tags: ['Drone', 'FPV', '3-inch'],
    slots: [
      { id: 'frame', label: 'Frame', qty: 1, required: true, options: ['fs-frame-3', 'frame-3', 'frame-5'] },
      { id: 'fc', label: 'Flight controller', qty: 1, required: true, options: ['fs-fc-f4', 'fc-f405', 'fc-f722'] },
      { id: 'esc', label: 'ESC (4-in-1)', qty: 1, required: true, options: ['fs-esc-25', 'esc-35', 'esc-45'] },
      { id: 'motor', label: 'Motors', qty: 4, required: true, options: ['mot-1404', 'mot-1505', 'mot-2004', 'mot-2207'] },
      { id: 'props', label: 'Propellers', qty: 1, required: true, options: ['props-3', 'props-5'] },
      { id: 'battery', label: 'Battery', qty: 1, required: true, options: ['bat-3s-650', 'bat-4s-650', 'bat-4s-850', 'bat-4s-1300', 'bat-6s-1100'] },
      { id: 'rx', label: 'Radio receiver', qty: 1, required: true, options: ['rx-elrs'] },
      { id: 'camera', label: 'FPV camera', qty: 1, required: false, options: ['cam-analog', 'cam-hd'] },
    ],
    packages: [
      {
        id: 'forgespec',
        name: 'ForgeSpec hand-built',
        badge: 'Made by ForgeSpec',
        summary: 'Our own flight controller, ESC and frame, tested together on the bench.',
        picks: { frame: 'fs-frame-3', fc: 'fs-fc-f4', esc: 'fs-esc-25', motor: 'mot-1404', props: 'props-3', battery: 'bat-4s-650', rx: 'rx-elrs', camera: 'cam-analog' },
      },
      {
        id: 'market',
        name: 'Market flight controller',
        summary: 'A popular off-the-shelf F405 stack with punchier motors.',
        picks: { frame: 'frame-3', fc: 'fc-f405', esc: 'esc-35', motor: 'mot-1505', props: 'props-3', battery: 'bat-4s-850', rx: 'rx-elrs', camera: 'cam-analog' },
      },
      {
        id: 'hd',
        name: 'HD cinematic',
        summary: 'F722 controller, digital HD video and a bigger battery for longer shots.',
        picks: { frame: 'frame-3', fc: 'fc-f722', esc: 'esc-35', motor: 'mot-1505', props: 'props-3', battery: 'bat-4s-1300', rx: 'rx-elrs', camera: 'cam-hd' },
      },
    ],
  },
  {
    id: 'line-follower',
    name: 'Line follower robot',
    tagline: 'A two-wheel robot for line and colour tracking.',
    description: 'Chassis, controller, line sensor, motor driver, motors, wheels and battery. Pick classic IR line tracking, a colour sensor for coloured tracks, or a 360° LiDAR for mapping and obstacle avoidance.',
    tags: ['Robot', 'Education', 'Competition'],
    slots: [
      { id: 'chassis', label: 'Chassis', qty: 1, required: true, options: ['fs-lf-chassis', 'lf-acrylic'] },
      { id: 'mcu', label: 'Controller', qty: 1, required: true, options: ['mcu-nano', 'mcu-esp32', 'fs-lf-brain'] },
      { id: 'sensor', label: 'Line sensor', qty: 1, required: true, options: ['sen-ir5', 'sen-qtr8', 'sen-colour'] },
      { id: 'obstacle', label: 'Obstacle / mapping sensor', qty: 1, required: false, options: ['obs-ultra', 'obs-tof', 'obs-lidar'] },
      { id: 'driver', label: 'Motor driver', qty: 1, required: true, options: ['drv-tb6612', 'drv-drv8833', 'drv-l298n'] },
      { id: 'motor', label: 'Motors', qty: 2, required: true, options: ['mot-n20-300', 'mot-n20-1000', 'mot-jga25'] },
      { id: 'wheels', label: 'Wheels', qty: 1, required: true, options: ['lf-wheels'] },
      { id: 'battery', label: 'Battery', qty: 1, required: true, options: ['bat-2x18650', 'bat-4xaa', 'bat-3s-1000'] },
    ],
    packages: [
      {
        id: 'classic',
        name: 'Classic IR',
        summary: 'Five IR sensors on a black line: the classic starter robot.',
        picks: { chassis: 'lf-acrylic', mcu: 'mcu-nano', sensor: 'sen-ir5', obstacle: null, driver: 'drv-tb6612', motor: 'mot-n20-300', wheels: 'lf-wheels', battery: 'bat-2x18650' },
      },
      {
        id: 'colour',
        name: 'Colour line, ForgeSpec edition',
        badge: 'Made by ForgeSpec',
        summary: 'Our PCB chassis and RP2040 brain with a colour sensor and fast motors.',
        picks: { chassis: 'fs-lf-chassis', mcu: 'fs-lf-brain', sensor: 'sen-colour', obstacle: 'obs-tof', driver: 'drv-drv8833', motor: 'mot-n20-1000', wheels: 'lf-wheels', battery: 'bat-2x18650' },
      },
      {
        id: 'lidar',
        name: 'LiDAR explorer',
        summary: 'Line tracking plus a 360° LiDAR to map the room and avoid obstacles.',
        picks: { chassis: 'lf-acrylic', mcu: 'mcu-esp32', sensor: 'sen-qtr8', obstacle: 'obs-lidar', driver: 'drv-tb6612', motor: 'mot-jga25', wheels: 'lf-wheels', battery: 'bat-3s-1000' },
      },
    ],
  },
  {
    id: 'weather-station',
    name: 'Weather station',
    tagline: 'A weather station powered by mains or solar.',
    description: 'A connected weather station: controller, climate sensors, optional rain, wind and air-quality sensors, a display and power. Run it from a wall plug or leave it outside on solar.',
    tags: ['IoT', 'Solar', 'Outdoor'],
    slots: [
      { id: 'mcu', label: 'Controller', qty: 1, required: true, options: ['ws-esp32c3', 'fs-ws-board'] },
      { id: 'climate', label: 'Climate sensor', qty: 1, required: true, options: ['ws-bme280', 'ws-sht31', 'ws-dht22'] },
      { id: 'rain', label: 'Rain gauge', qty: 1, required: false, options: ['ws-rain'] },
      { id: 'wind', label: 'Wind sensor', qty: 1, required: false, options: ['ws-wind'] },
      { id: 'air', label: 'Air-quality sensor', qty: 1, required: false, options: ['ws-pm25'] },
      { id: 'display', label: 'Display', qty: 1, required: false, options: ['ws-oled', 'ws-epaper'] },
      { id: 'power', label: 'Power', qty: 1, required: true, options: ['ws-usb', 'ws-solar1', 'ws-solar3', 'ws-solar6'] },
      { id: 'charger', label: 'Solar charger', qty: 1, required: false, options: ['ws-charger'] },
      { id: 'boost', label: '5 V boost converter', qty: 1, required: false, options: ['ws-boost'] },
      { id: 'case', label: 'Enclosure', qty: 1, required: false, options: ['ws-case'] },
    ],
    packages: [
      {
        id: 'balcony',
        name: 'Balcony basic',
        summary: 'Temperature, humidity and pressure on a small screen, powered from a plug.',
        picks: { mcu: 'ws-esp32c3', climate: 'ws-bme280', rain: null, wind: null, air: null, display: 'ws-oled', power: 'ws-usb', charger: null, boost: null, case: null },
      },
      {
        id: 'offgrid',
        name: 'Solar off-grid',
        badge: 'Made by ForgeSpec',
        summary: 'Our WS-1 board with a built-in charger, precision sensors, rain gauge and solar power.',
        picks: { mcu: 'fs-ws-board', climate: 'ws-sht31', rain: 'ws-rain', wind: null, air: null, display: 'ws-epaper', power: 'ws-solar3', charger: null, boost: null, case: 'ws-case' },
      },
      {
        id: 'air',
        name: 'Air quality',
        summary: 'Adds a PM2.5 sensor for haze and dust, with a big solar panel to feed it.',
        picks: { mcu: 'ws-esp32c3', climate: 'ws-bme280', rain: null, wind: null, air: 'ws-pm25', display: 'ws-epaper', power: 'ws-solar6', charger: 'ws-charger', boost: 'ws-boost', case: 'ws-case' },
      },
    ],
  },
];

export const partById = new Map(PARTS.map((x) => [x.id, x]));

/** Kits are on sale: the shop front shows a normal price this much higher, crossed out. What is charged never changes. */
export const DISCOUNT = 0.15;

/** The crossed-out "normal" price for a sale price, rounded to the nearest thousand rupiah. */
export const listPrice = (price: number) => Math.round(price / (1 - DISCOUNT) / 1000) * 1000;

/** The lowest price a kit can be bought at with one of its packages, for the shop front. */
export function fromPrice(kit: Kit): number {
  return Math.min(
    ...kit.packages.map((pk) =>
      kit.slots.reduce((sum, s) => {
        const id = pk.picks[s.id];
        return sum + (id ? partById.get(id)!.price * s.qty : 0);
      }, 0),
    ),
  );
}
