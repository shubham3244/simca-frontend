import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../../../test-utils';
import { ResetPasswordPage } from './ResetPasswordPage';

const resetPassword = vi.fn();

vi.mock('../api/auth.api', () => ({
  authApi: {
    resetPassword: (...args: unknown[]) => resetPassword(...args),
  },
}));

function renderPage(search = '?token=dev-reset-token') {
  return renderWithProviders(
    <Routes>
      <Route
        path="/call-center/reset-password"
        element={
          <ResetPasswordPage
            portalLabel="Call Center Portal"
            portalTagline="Manage customer claims."
            loginPath="/call-center/login"
          />
        }
      />
      <Route path="/call-center/login" element={<div>Login screen</div>} />
    </Routes>,
    { initialEntries: [`/call-center/reset-password${search}`] },
  );
}

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    resetPassword.mockReset();
  });

  it('renders the password form when a token is present in the URL', () => {
    renderPage();
    expect(
      screen.getByRole('heading', { name: /set a new password/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^new password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm password/i)).toBeInTheDocument();
  });

  it('shows an invalid-link state when no token is in the URL', () => {
    renderPage('');
    expect(
      screen.getByRole('heading', { name: /invalid reset link/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/^new password/i),
    ).not.toBeInTheDocument();
  });

  it('blocks submit when the confirm field does not match', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/^new password/i), 'longenough1');
    await user.type(screen.getByLabelText(/confirm password/i), 'different!');
    await user.click(
      screen.getByRole('button', { name: /update password/i }),
    );

    expect(
      await screen.findByText(/passwords do not match/i),
    ).toBeInTheDocument();
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('rejects passwords shorter than 8 characters', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/^new password/i), 'short');
    await user.type(screen.getByLabelText(/confirm password/i), 'short');
    await user.click(
      screen.getByRole('button', { name: /update password/i }),
    );

    expect(
      await screen.findByText(/must be at least 8 characters/i),
    ).toBeInTheDocument();
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('shows the success state when the backend accepts the reset', async () => {
    const user = userEvent.setup();
    resetPassword.mockResolvedValueOnce(undefined);
    renderPage();

    await user.type(screen.getByLabelText(/^new password/i), 'longenough1');
    await user.type(screen.getByLabelText(/confirm password/i), 'longenough1');
    await user.click(
      screen.getByRole('button', { name: /update password/i }),
    );

    expect(
      await screen.findByRole('heading', { name: /password updated/i }),
    ).toBeInTheDocument();
    expect(resetPassword).toHaveBeenCalledWith({
      token: 'dev-reset-token',
      newPassword: 'longenough1',
    });
  });

  it('surfaces a 410 expired-token error from the backend', async () => {
    const user = userEvent.setup();
    resetPassword.mockRejectedValueOnce({
      statusCode: 410,
      message: 'This reset link is invalid or has expired.',
    });
    renderPage();

    await user.type(screen.getByLabelText(/^new password/i), 'longenough1');
    await user.type(screen.getByLabelText(/confirm password/i), 'longenough1');
    await user.click(
      screen.getByRole('button', { name: /update password/i }),
    );

    expect(
      await screen.findByText(/invalid or has expired/i),
    ).toBeInTheDocument();
  });
});
