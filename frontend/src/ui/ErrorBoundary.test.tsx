import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { RouteBoundary } from './ErrorBoundary';

const Broken = () => {
  throw new Error('boom');
};

describe('error boundary', () => {
  it('shows a message instead of a blank page, and recovers when you go to another page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <MemoryRouter initialEntries={['/bad']}>
        <Link to="/ok">Elsewhere</Link>
        <RouteBoundary>
          <Routes>
            <Route path="/bad" element={<Broken />} />
            <Route path="/ok" element={<p>Fine page</p>} />
          </Routes>
        </RouteBoundary>
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();

    await userEvent.click(screen.getByText('Elsewhere'));
    expect(screen.getByText('Fine page')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('lets a healthy page through', () => {
    render(
      <MemoryRouter>
        <RouteBoundary>
          <p>All good</p>
        </RouteBoundary>
      </MemoryRouter>,
    );
    expect(screen.getByText('All good')).toBeInTheDocument();
  });
});
