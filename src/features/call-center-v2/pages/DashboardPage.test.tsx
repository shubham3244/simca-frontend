import { describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';

import { DashboardPage } from './DashboardPage';

/**
 * Smoke test for the v2 dashboard-only preview. It's a pure mock-data page, so
 * the main risk is a panel throwing on a mismatched mock shape — render() would
 * throw before the assertions run. Wrapped in MemoryRouter for any NavLinks in
 * the queue panel.
 */
describe('call-center-v2 DashboardPage (dashboard-only preview)', () => {
  it('mounts every panel on mock data without crashing', () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );
    // GreetingStrip heading proves the panel tree mounted.
    expect(screen.getByRole('heading', { name: /Sarah/ })).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'Time window' })).toBeInTheDocument();
  });
});
