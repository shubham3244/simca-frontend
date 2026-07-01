import { describe, expect, it } from 'vitest';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';

import { Topbar } from './Topbar';
import { authReducer } from '../../../auth/store/auth.slice';

describe('call-center-v2 Topbar', () => {
  it('exposes a Log out action in the avatar menu', () => {
    const store = configureStore({
      reducer: { auth: authReducer },
      preloadedState: {
        auth: {
          user: { id: 'u1', email: 'a@b.c', name: 'Dev Admin', role: 'ADMIN' as const, tenantId: 't1' },
          isAuthenticated: true,
          isLoading: false,
        },
      },
    });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <Topbar />
        </MemoryRouter>
      </Provider>,
    );
    // Avatar shows the real logged-in user; menu opens on clicking it.
    expect(screen.getByText('Dev Admin')).toBeInTheDocument();
    expect(screen.queryByText('Log out')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Dev Admin'));
    expect(screen.getByText('Log out')).toBeInTheDocument();
  });
});
