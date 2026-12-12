import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { KITS, PARTS } from '../../../backend/src/modules/shop/catalog';

const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const state = vi.hoisted(() => {
  const steps = (reached: number) =>
    ['placed', 'confirmed', 'packed', 'shipped', 'delivered'].map((id, n) => ({ id, label: { placed: 'Waiting for confirmation', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered' }[id]!, detail: `About ${id}`, at: n <= reached ? '2026-12-01T00:00:00Z' : null }));
  const tracking = (stage: string, reached: number) => ({
    stage, simulated: true, steps: steps(reached), courier: reached >= 3 ? 'JNE REG' : null, resi: reached >= 3 ? 'JN0000000001' : null, eta: '2026-12-04T00:00:00Z',
    events: [{ at: '2026-12-02T00:00:00Z', text: 'Picked up by JNE REG', place: 'Bandung' }, { at: '2026-12-01T00:00:00Z', text: 'Order placed' }],
  });
  const shipped = {
    id: 'o0', number: 1000, kit_id: 'line-follower', package_id: 'classic', lines: [{ slot: 'mcu', part_id: 'mcu-nano', name: 'Arduino Nano compatible', qty: 1, price: 55000 }],
    contact: { name: 'Ana', phone: '0812345678', address: 'x', place: { country: 'ID', street: 'Jl. Juanda 100', detail: 'RT 02/RW 05', village: 'Dago', district: 'Coblong', city: 'Kota Bandung', province: 'Jawa Barat', postal_code: '40135' } },
    subtotal: 55000, shipping: 25000, total: 80000, acknowledged: [], status: 'placed', created_at: '2026-12-01T00:00:00Z', tracking: tracking('shipped', 3),
  };
  return {
    shipped,
    order: vi.fn(async (input: { lines: { qty: number }[] }) => ({
      id: 'o1', number: 1001, kit_id: 'mini-drone', package_id: null, lines: input.lines.map((l) => ({ ...l, name: 'x', price: 1 })),
      contact: { name: 'Ana', phone: '0812345678', address: 'Jl. Merdeka 1' }, subtotal: 1, shipping: 25000, total: 25001, acknowledged: [], status: 'placed', created_at: '', tracking: tracking('placed', 0),
    })),
  };
});

const villages = [
  { id: '32.73.02.1001', name: 'Dago', postal: '40135' },
  { id: '32.73.02.1002', name: 'Lebak Siliwangi', postal: '40132' },
  { id: '32.73.02.1003', name: 'Sekeloa', postal: '40134' },
  { id: '32.73.02.1004', name: 'Cipaganti', postal: '40132' },
];
const geo = {
  province: { id: '32', name: 'Jawa Barat' },
  city: { id: '32.73', kind: 'Kota', name: 'Bandung' },
  district: { id: '32.73.02', name: 'Coblong' },
};

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [] },
    notifications: { list: async () => [] },
    shop: {
      kits: async () => KITS.map((k) => ({ id: k.id, name: k.name, tagline: k.tagline, tags: k.tags, from_price: 1_000_000, list_price: 1_176_000, packages: k.packages.length, house: true })),
      kit: async (id: string) => {
        const kit = KITS.find((k) => k.id === id)!;
        const ids = new Set(kit.slots.flatMap((s) => s.options));
        return { kit, parts: PARTS.filter((p) => ids.has(p.id)), shipping: 25000 };
      },
      orders: async () => [state.shipped],
      orderById: async (id: string) => {
        if (id !== 'o0') throw new Error('Order not found');
        return state.shipped;
      },
      order: state.order,
    },
    geo: {
      provinces: async () => [geo.province, { id: '31', name: 'DKI Jakarta' }],
      cities: async () => [geo.city, { id: '32.04', kind: 'Kabupaten', name: 'Bandung' }],
      districts: async () => [geo.district],
      villages: async () => villages,
      search: async (q: string) => villages.filter((v) => `${v.name} coblong bandung ${v.postal}`.toLowerCase().includes(q.toLowerCase().split(' ')[0]!)).map((village) => ({ ...geo, village })),
    },
  },
}));

/** Fills the address by searching for the area, the quickest path. */
const fillAddress = async (dialog: ReturnType<typeof within>) => {
  await userEvent.type(dialog.getByRole('combobox', { name: /Find your area/ }), 'dago');
  await userEvent.click(await dialog.findByRole('option', { name: /Dago, Coblong, Kota Bandung, Jawa Barat/ }));
  expect(dialog.getByRole('combobox', { name: 'Postal code' })).toHaveValue('40135');
  expect(dialog.getByRole('status')).toHaveTextContent('40135 is the postal code for Dago, Coblong');
  await userEvent.type(dialog.getByLabelText('Street, building, house number'), 'Jl. Ir. H. Juanda 100');
};

/** Delivery page done: on to payment, and fill in a card the quickest way. */
const payByCard = async (dialog: ReturnType<typeof within>) => {
  await userEvent.click(dialog.getByRole('button', { name: 'Continue to payment' }));
  expect(await dialog.findByRole('heading', { name: 'Payment method' })).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: /Place order/ })).toBeDisabled();
  await userEvent.type(dialog.getByLabelText('Name on card'), 'Ana Putri');
  await userEvent.type(dialog.getByLabelText('Card number'), '4111111111111111');
  await userEvent.type(dialog.getByLabelText('Expiration date'), '1239');
  await userEvent.type(dialog.getByLabelText('CVV'), '123');
  await userEvent.click(dialog.getByRole('checkbox', { name: /same as the delivery details/ }));
  await userEvent.click(dialog.getByRole('checkbox', { name: /agree to the terms/ }));
};

const open = async (at = '/shop') => {
  const { default: WorkspaceRoutes } = await import('../workspace/WorkspaceRoutes');
  render(
    <MemoryRouter initialEntries={[at]}>
      <WorkspaceRoutes />
    </MemoryRouter>,
  );
};

describe('shop', () => {
  it('lists the kits and opens one with its packages', async () => {
    await open();
    const kits = within(await screen.findByRole('list', { name: 'Kits' }, { timeout: 4000 }));
    expect(kits.getByText('Line follower robot')).toBeInTheDocument();
    await userEvent.click(kits.getByRole('link', { name: /Mini drone/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mini drone' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ForgeSpec hand-built/, pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Market flight controller/, pressed: false })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Checks' })).getByText('All clear')).toBeInTheDocument();
  });

  it('shows the crossed-out normal price on a kit card', async () => {
    await open();
    const card = within(await screen.findByRole('link', { name: /Mini drone/ }, { timeout: 4000 }));
    expect(card.getByText('Normal price', { exact: false }).closest('s')).toHaveTextContent('Rp');
  });

  it('keeps every spec of a part in a closed dropdown', async () => {
    await open('/shop/mini-drone');
    const battery = within(await screen.findByRole('listitem', { name: 'Battery' }, { timeout: 4000 }));
    const specs = battery.getByText('Specifications').closest('details')!;
    expect(specs).not.toHaveAttribute('open');
    await userEvent.click(battery.getByText('Specifications'));
    expect(specs).toHaveAttribute('open');
    for (const label of ['Voltage', 'Max voltage', 'Capacity', 'Discharge rate', 'Weight']) expect(within(specs).getByText(label)).toBeInTheDocument();
  });

  it('a bigger motor pops a dismissable warning about the battery, with a fix', async () => {
    await open('/shop/mini-drone');
    const motors = within(await screen.findByRole('listitem', { name: 'Motors' }, { timeout: 4000 }));
    await userEvent.click(motors.getByRole('button', { name: 'Swap' }));
    const option = motors.getByRole('radio', { name: /2004 3000KV/ });
    expect(option).toHaveTextContent('Causes 1 problem');
    await userEvent.click(option);

    const popup = await screen.findByRole('alertdialog');
    expect(popup).toHaveTextContent('Battery too weak for these motors');
    await userEvent.click(within(popup).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    // Still listed in the summary, where the fix swaps the battery.
    const checks = within(screen.getByRole('region', { name: 'Checks' }));
    expect(checks.getByText('Battery too weak for these motors')).toBeInTheDocument();
    expect(checks.getByText('Conflicted')).toBeInTheDocument();
    await userEvent.click(checks.getByRole('button', { name: /Fix: use 4S 1300/ }));
    expect(checks.getByText('All clear')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Battery' })).getByText('4S 1300 mAh 120C LiPo')).toBeInTheDocument();
    expect(screen.getByText(/customised/)).toBeInTheDocument();
  });

  it('compares packages side by side, tries a part in one column and uses it', async () => {
    await open('/shop/mini-drone');
    await userEvent.click(await screen.findByRole('button', { name: 'Compare packages' }, { timeout: 4000 }));
    const dialog = within(screen.getByRole('dialog', { name: 'Compare Mini drone packages' }));
    for (const name of ['ForgeSpec hand-built', 'Market flight controller', 'HD cinematic']) expect(dialog.getByText(name, { selector: 'strong' })).toBeInTheDocument();
    expect(dialog.getAllByText('All clear')).toHaveLength(3);

    await userEvent.selectOptions(dialog.getByRole('combobox', { name: 'Motors in ForgeSpec hand-built' }), 'mot-2004');
    // Named under both parts it involves (motors, battery), and again in the checks.
    expect(dialog.getAllByText('Battery too weak for these motors')).toHaveLength(3);
    expect(dialog.getByText('Changed')).toBeInTheDocument();

    await userEvent.click(dialog.getAllByRole('button', { name: 'Use this' })[0]!);
    expect(screen.queryByRole('dialog', { name: 'Compare Mini drone packages' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Motors' })).getByText('2004 3000KV motor')).toBeInTheDocument();
    expect(screen.getByText(/customised/)).toBeInTheDocument();
  });

  it('adds kits to the cart, peeks at it on hover, and checks out from the drawer', async () => {
    localStorage.clear();
    await open('/shop/line-follower');
    await userEvent.click(await screen.findByRole('button', { name: /Add to cart/ }, { timeout: 4000 }));
    expect(screen.getByText('Added to your cart.')).toBeInTheDocument();
    const cartBtn = screen.getByRole('button', { name: 'Cart, 1 kit' });

    await userEvent.hover(cartBtn);
    const peek = within(await screen.findByRole('region', { name: 'Cart preview' }));
    expect(peek.getByText('Classic IR')).toBeInTheDocument();
    expect(await peek.findByText('#1000')).toBeInTheDocument();

    await userEvent.click(cartBtn);
    const drawer = within(screen.getByRole('dialog', { name: 'Cart and orders' }));
    await userEvent.click(drawer.getByRole('button', { name: /Show \d+ parts/ }));
    expect(drawer.getByText('Arduino Nano compatible (ATmega328P)')).toBeInTheDocument();
    await userEvent.click(drawer.getByRole('tab', { name: /My orders/ }));
    expect(within(screen.getByRole('dialog', { name: 'Cart and orders' })).getByText('Order #1000')).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cart and orders' })).getByRole('tab', { name: /Cart/ }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cart and orders' })).getByRole('button', { name: 'Checkout (1)' }));

    const dialog = within(await screen.findByRole('dialog', { name: 'Checkout' }));
    await userEvent.type(dialog.getByLabelText('Phone / WhatsApp'), '0812345678');
    await fillAddress(dialog);
    await payByCard(dialog);
    state.order.mockClear();
    await userEvent.click(dialog.getByRole('button', { name: /Place order/ }));
    await waitFor(() => expect(state.order).toHaveBeenCalledTimes(1));
    expect(state.order.mock.calls[0]![0]).toMatchObject({
      kit_id: 'line-follower',
      package_id: 'classic',
      contact: { place: { country: 'ID', village_id: '32.73.02.1001', postal_code: '40135', street: 'Jl. Ir. H. Juanda 100' } },
    });
    expect(await screen.findByRole('button', { name: 'Cart' })).toBeInTheDocument();
  });

  it('removes a part and buys it now without it', async () => {
    await open('/shop/mini-drone');
    const cam = within(await screen.findByRole('listitem', { name: 'FPV camera' }, { timeout: 4000 }));
    await userEvent.click(cam.getByRole('button', { name: 'Remove FPV camera' }));
    expect(cam.getByRole('button', { name: 'Add back' })).toBeInTheDocument();

    state.order.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Buy now' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Checkout' }));
    await userEvent.type(dialog.getByLabelText('Phone / WhatsApp'), '0812345678');
    await fillAddress(dialog);
    await payByCard(dialog);
    await userEvent.click(dialog.getByRole('button', { name: /Place order/ }));
    await waitFor(() => expect(state.order).toHaveBeenCalled());
    const sent = state.order.mock.calls[0]![0] as unknown as { lines: { slot: string }[]; package_id: string | null };
    expect(sent.lines.map((l) => l.slot)).not.toContain('camera');
    expect(sent.lines).toHaveLength(7);
    expect(sent.package_id).toBeNull();
    expect(await screen.findByText('#1001')).toBeInTheDocument();
  });

  it('picks an address step by step: postal codes come from the district, a shared code asks for the village', async () => {
    localStorage.clear();
    await open('/shop/mini-drone');
    await userEvent.click(await screen.findByRole('button', { name: 'Buy now' }, { timeout: 4000 }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Checkout' }));
    expect(dialog.getByRole('combobox', { name: /City/ })).toBeDisabled();

    const pick = async (box: RegExp | string, text: string, option: RegExp | string) => {
      await userEvent.type(dialog.getByRole('combobox', { name: box }), text);
      await userEvent.click(await dialog.findByRole('option', { name: option }));
    };
    await pick('Province', 'jawa', 'Jawa Barat');
    await pick(/City/, 'kota', 'Kota Bandung');
    await pick(/District/, 'cob', 'Coblong');
    // 40132 is shared by two villages, so the village stays open and the list narrows to them.
    await pick('Postal code', '4013', /^40132/);
    expect(dialog.getByRole('status')).toHaveTextContent('40132 covers several villages');
    await userEvent.click(dialog.getByRole('combobox', { name: /Village/ }));
    expect(dialog.getAllByRole('option').map((o) => o.textContent)).toEqual(['Lebak Siliwangi40132', 'Cipaganti40132']);
    await userEvent.click(dialog.getByRole('option', { name: /Cipaganti/ }));
    expect(dialog.getByRole('status')).toHaveTextContent('40132 is the postal code for Cipaganti, Coblong');

    // Another country switches to typed fields.
    await pick('Country', 'singa', 'Singapore');
    expect(dialog.queryByRole('combobox', { name: 'Province' })).not.toBeInTheDocument();
    expect(dialog.getByLabelText('City')).toBeInTheDocument();
  });

  it('popups can be maximised and restored', async () => {
    await open('/shop/mini-drone');
    await userEvent.click(await screen.findByRole('button', { name: 'Buy now' }, { timeout: 4000 }));
    const modal = await screen.findByRole('dialog', { name: 'Checkout' });
    await userEvent.click(within(modal).getByRole('button', { name: 'Maximise window' }));
    expect(modal).toHaveClass('is-max');
    await userEvent.click(within(modal).getByRole('button', { name: 'Restore window size' }));
    expect(modal).not.toHaveClass('is-max');
    await userEvent.click(within(modal).getByRole('button', { name: 'Close' }));

    await userEvent.click(screen.getByRole('button', { name: 'Compare packages' }));
    const cmp = screen.getByRole('dialog', { name: 'Compare Mini drone packages' });
    await userEvent.click(within(cmp).getByRole('button', { name: 'Maximise comparison' }));
    expect(cmp).toHaveClass('is-max');
  });

  it('tracks an order: progress steps, courier log, address', async () => {
    await open('/shop/orders/o0');
    expect(await screen.findByRole('heading', { level: 1, name: 'Line follower robot' }, { timeout: 4000 })).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: 'Delivery progress' }));
    expect(steps.getAllByRole('listitem').map((li) => li.className)).toEqual(['is-done', 'is-done', 'is-done', 'is-now', 'is-todo']);
    expect(steps.getByText('Shipped').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('JN0000000001')).toBeInTheDocument();
    expect(screen.getByText('Picked up by JNE REG')).toBeInTheDocument();
    expect(screen.getByText('Dago, Kec. Coblong')).toBeInTheDocument();
    expect(screen.getByText('Kota Bandung, Jawa Barat 40135')).toBeInTheDocument();
  });

  it('opens tracking from the orders tab', async () => {
    await open('/shop');
    await userEvent.click(await screen.findByRole('button', { name: 'Cart' }, { timeout: 4000 }));
    const drawer = within(screen.getByRole('dialog', { name: 'Cart and orders' }));
    await userEvent.click(drawer.getByRole('tab', { name: /My orders/ }));
    const orders = within(screen.getByRole('dialog', { name: 'Cart and orders' }));
    expect(await orders.findAllByText('Shipped')).toHaveLength(2);
    await userEvent.click(orders.getByRole('button', { name: 'Track order' }));
    expect(await screen.findByRole('list', { name: 'Delivery progress' })).toBeInTheDocument();
  });

  it('payment page: card or e-money, a checklist that ticks off, and nothing is sent', async () => {
    localStorage.clear();
    await open('/shop/mini-drone');
    await userEvent.click(await screen.findByRole('button', { name: 'Buy now' }, { timeout: 4000 }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Checkout' }));
    await userEvent.type(dialog.getByLabelText('Phone / WhatsApp'), '0812 3456 7890');
    await fillAddress(dialog);
    await userEvent.click(dialog.getByRole('button', { name: 'Continue to payment' }));

    // The delivery page is summarised, and can be reopened.
    expect(await dialog.findByText('0812 3456 7890', { selector: 'small' })).toBeInTheDocument();
    expect(dialog.getByRole('listitem', { current: 'step' })).toHaveTextContent('Payment');

    // Typing a card number picks the brand and groups the digits.
    await userEvent.click(dialog.getByRole('radio', { name: 'Mastercard' }));
    await userEvent.type(dialog.getByLabelText('Card number'), '4111111111111111');
    expect(dialog.getByLabelText('Card number')).toHaveValue('4111 1111 1111 1111');
    expect(dialog.getByRole('radio', { name: 'Visa' })).toBeChecked();

    // Ticking "same phone" fills the number from the delivery page.
    const phone = dialog.getByLabelText(/Phone number for the bank/);
    await userEvent.click(dialog.getByRole('checkbox', { name: /same as the delivery details/ }));
    expect(phone).toHaveValue('0812 3456 7890');
    await userEvent.click(dialog.getByRole('checkbox', { name: /same as the delivery details/ }));
    expect(phone).toHaveValue('');

    // E-money asks for a wallet and a number instead of the card.
    await userEvent.click(dialog.getByRole('radio', { name: 'E-money' }));
    expect(dialog.queryByLabelText('Card number')).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('radio', { name: 'OVO' }));
    await userEvent.click(dialog.getByRole('checkbox', { name: /same as the delivery details/ }));
    expect(dialog.getByLabelText('OVO phone number')).toHaveValue('0812 3456 7890');
    expect(dialog.getByRole('button', { name: /Place order/ })).toBeDisabled();
    await userEvent.click(dialog.getByRole('checkbox', { name: /agree to the terms/ }));
    expect(dialog.getByRole('button', { name: /Place order/ })).toBeEnabled();

    // Back to delivery keeps what was typed.
    await userEvent.click(dialog.getByRole('button', { name: 'Back to delivery' }));
    expect(dialog.getByLabelText('Phone / WhatsApp')).toHaveValue('0812 3456 7890');
    expect(localStorage.getItem('fs.address.u1')).not.toMatch(/4111/);
  });
});
