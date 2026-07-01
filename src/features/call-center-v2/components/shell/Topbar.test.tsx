import { describe, expect, it } from 'vitest';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';

import { Topbar } from './Topbar';
import { authReducer } from '../../../auth/store/auth.slice';

describe('call-center-v2 Topbar', () => {
  it('exposes a Log out action in the avatar menu', () => {
    const store = configureStore({ reducer: { auth: authReducer } });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <Topbar />
        </MemoryRouter>
      </Provider>,
    );
    // Menu is closed initially, then opens on clicking the avatar.
    expect(screen.queryByText('Log out')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Sarah Johnson'));
    expect(screen.getByText('Log out')).toBeInTheDocument();
  });
});
