import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { KITS, PARTS } from '../../../backend/src/modules/shop/catalog';

const user = { id: 'u1', email: 'a@b.co', name: 'Ana', created_at: '' };
const state = vi.hoisted(() => ({
  order: vi.fn(async (input: { lines: { qty: number }[] }) => ({
    id: 'o1', number: 1001, kit_id: 'mini-drone', package_id: null, lines: input.lines.map((l) => ({ ...l, name: 'x', price: 1 })),
    contact: { name: 'Ana', phone: '0812345678', address: 'Jl. Merdeka 1' }, subtotal: 1, shipping: 25000, total: 25001, acknowledged: [], status: 'placed', created_at: '',
  })),
}));

vi.mock('../ui/api', () => ({
  api: {
    isAuthenticated: true,
    auth: { profile: async () => user, logout: async () => undefined },
    projects: { list: async () => [] },
    notifications: { list: async () => [] },
    shop: {
      kits: async () => KITS.map((k) => ({ id: k.id, name: k.name, tagline: k.tagline, tags: k.tags, from_price: 1_000_000, packages: k.packages.length, house: true })),
      kit: async (id: string) => {
        const kit = KITS.find((k) => k.id === id)!;
        const ids = new Set(kit.slots.flatMap((s) => s.options));
        return { kit, parts: PARTS.filter((p) => ids.has(p.id)), shipping: 25000 };
      },
      orders: async () => [{ id: 'o0', number: 1000, kit_id: 'line-follower', package_id: 'classic', lines: [{ slot: 'mcu', part_id: 'mcu-nano', name: 'Arduino Nano compatible', qty: 1, price: 55000 }], contact: {}, subtotal: 55000, shipping: 25000, total: 80000, acknowledged: [], status: 'placed', created_at: '2026-12-01T00:00:00Z' }],
      order: state.order,
    },
  },
}));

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
    expect(screen.getByText('Every part works with the others.')).toBeInTheDocument();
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
    await userEvent.click(checks.getByRole('button', { name: /Fix: use 4S 1300/ }));
    expect(screen.getByText('Every part works with the others.')).toBeInTheDocument();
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
    expect(dialog.getByText('Battery too weak for these motors')).toBeInTheDocument();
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
    await userEvent.type(dialog.getByLabelText('Shipping address'), 'Jl. Merdeka 1, Bandung');
    state.order.mockClear();
    await userEvent.click(dialog.getByRole('button', { name: /Place order/ }));
    await waitFor(() => expect(state.order).toHaveBeenCalledTimes(1));
    expect(state.order.mock.calls[0]![0]).toMatchObject({ kit_id: 'line-follower', package_id: 'classic' });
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
    await userEvent.type(dialog.getByLabelText('Shipping address'), 'Jl. Merdeka 1, Bandung');
    await userEvent.click(dialog.getByRole('button', { name: /Place order/ }));
    await waitFor(() => expect(state.order).toHaveBeenCalled());
    const sent = state.order.mock.calls[0]![0] as unknown as { lines: { slot: string }[]; package_id: string | null };
    expect(sent.lines.map((l) => l.slot)).not.toContain('camera');
    expect(sent.lines).toHaveLength(7);
    expect(sent.package_id).toBeNull();
    expect(await screen.findByText('#1001')).toBeInTheDocument();
  });
});
