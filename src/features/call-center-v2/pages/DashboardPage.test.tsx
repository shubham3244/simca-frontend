import { describe, expect, it } from 'vitest';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';

import { DashboardPage } from './DashboardPage';
import { authReducer } from '../../auth/store/auth.slice';
import type { UserRole } from '../../auth/store/auth.types';

/**
 * Renders the v2 dashboard with a seeded auth role. It's a pure mock-data page,
 * so the main risk is a panel throwing on a mismatched mock shape (render()
 * would throw before the assertions run). Role drives the ADMIN-only Batched
 * Invoices quick action.
 */
function renderDashboard(role?: UserRole) {
  const store = configureStore({
    reducer: { auth: authReducer },
    preloadedState: role
      ? {
          auth: {
            user: { id: 'u1', email: 'a@b.c', name: 'Test', role, tenantId: 't1' },
            isAuthenticated: true,
            isLoading: false,
          },
        }
      : undefined,
  });
  return render(
    <Provider store={store}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe('call-center-v2 DashboardPage (dashboard-only preview)', () => {
  it('mounts every panel on mock data without crashing', () => {
    renderDashboard();
    // GreetingStrip heading proves the panel tree mounted.
    expect(screen.getByRole('heading', { name: /Sarah/ })).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'Time window' })).toBeInTheDocument();
  });

  it('hides the ADMIN-only Batched Invoices quick action for non-admins', () => {
    renderDashboard('CSR');
    expect(screen.queryByText('Batched Invoices')).not.toBeInTheDocument();
  });

  it('shows the Batched Invoices quick action for ADMIN', () => {
    renderDashboard('ADMIN');
    expect(screen.getByText('Batched Invoices')).toBeInTheDocument();
  });
});
