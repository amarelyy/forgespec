/**
 * The hero board's tour: the parts it stops on. The 5 V regulator first, then straight to the BME280 on the wrong rail
 * (so nobody waits long for the mistake), then the rest in the order power flows through the board.
 * Shared by the 3D board (which part lifts, which wires light up) and the text box under it.
 * Voltage ranges are the datasheet ranges from the sample catalogue (catalog.tsx).
 */

export type PowerWire = 'w-in' | 'w-rail' | 'w-core' | 'w-wrong';

export interface TourStop {
  /** Part id on the 3D board. */
  id: 'pwr' | 'reg' | 'ldo' | 'mcu' | 'xtal' | 'usb' | 'header' | 'sensor';
  /** Designator printed on the board. */
  ref: string;
  name: string;
  /** One plain sentence about what the part does here. */
  says: string;
  /** The supply check ForgeSpec runs on this part. Parts without a supply pin have none. */
  check?: { needs: string; gets: string; pass: boolean };
  /** Shown instead of a check. */
  note?: string;
  /** Power traces to light (3D). The 5 V wire into the sensor lights red. */
  power: PowerWire[];
  /** Signal traces to light (painted on the board). */
  signals: string[];
  /** Footprint for the corner brackets: centre x, centre z, width, depth (board units). */
  box: [number, number, number, number];
  /** How far the board is turned (radians) when it stops here, chosen so the part is at the front and readable. */
  face: number;
}

export const TOUR: TourStop[] = [
  {
    id: 'reg', ref: 'U2', name: 'LM7805 regulator',
    says: 'Turns the battery’s 9 V into the 5 V rail.',
    check: { needs: '7 – 35 V', gets: '9 V', pass: true },
    power: ['w-in', 'w-rail'], signals: [], box: [-2.6, -1.5, 1.3, 0.85], face: 0.75,
  },
  {
    id: 'sensor', ref: 'U4', name: 'BME280 sensor',
    says: 'Rated 1.71 to 3.6 V, but the 5 V rail runs straight into it.',
    check: { needs: '1.71 – 3.6 V', gets: '5 V', pass: false },
    power: ['w-wrong'], signals: ['w-sda', 'w-scl'], box: [3.0, 1.55, 0.95, 0.95], face: -0.65,
  },
  {
    id: 'pwr', ref: 'J1', name: 'Power input',
    says: 'A 9 V battery plugs in here.',
    note: 'Supplies 9 V',
    power: ['w-in'], signals: [], box: [-3.4, 1.95, 1.05, 0.75], face: 0.55,
  },
  {
    id: 'ldo', ref: 'U3', name: 'AMS1117-3.3 regulator',
    says: 'Steps the 5 V rail down to 3.3 V.',
    check: { needs: '4.75 – 15 V', gets: '5 V', pass: true },
    power: ['w-rail', 'w-core'], signals: [], box: [-1.4, 1.2, 1.05, 0.85], face: 0.45,
  },
  {
    id: 'mcu', ref: 'U1', name: 'STM32F407 microcontroller',
    says: 'The brain. Reads the sensor and drives the motors.',
    check: { needs: '1.8 – 3.6 V', gets: '3.3 V', pass: true },
    power: ['w-core'], signals: ['w-sda', 'w-scl', 'w-hdr'], box: [0.4, -0.1, 2.4, 2.4], face: -0.3,
  },
  {
    id: 'xtal', ref: 'Y1', name: '8 MHz crystal',
    says: 'Keeps the microcontroller’s clock on time.',
    note: 'No supply pin, nothing to check',
    power: [], signals: ['w-osc'], box: [0.62, 1.55, 0.8, 0.5], face: -0.38,
  },
  {
    id: 'usb', ref: 'J3', name: 'USB-C port',
    says: 'Programs the microcontroller. It can power the board too.',
    note: 'Supplies 5 V from the laptop',
    power: [], signals: ['w-usbn', 'w-usbp'], box: [3.6, -0.6, 0.85, 1.05], face: -1.05,
  },
  {
    id: 'header', ref: 'J2', name: '12-pin header',
    says: 'Wires out to the motor driver and the line sensors.',
    note: 'Six signal lines from U1',
    power: [], signals: ['w-hdr'], box: [1.9, -2.25, 3.2, 0.45], face: -1.9,
  },
];

/** How long the tour rests on a part, in ms. The failing part gets longer, so the red laser can be seen. */
export const dwellFor = (stop: TourStop) => (stop.check && !stop.check.pass ? 3800 : 1700);
