import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../test-utils';
import { ForgotPasswordPage } from './ForgotPasswordPage';

const requestPasswordReset = vi.fn();

vi.mock('../api/auth.api', () => ({
  authApi: {
    requestPasswordReset: (...args: unknown[]) => requestPasswordReset(...args),
  },
}));

function renderPage() {
  return renderWithProviders(
    <ForgotPasswordPage
      portal="CALL_CENTER"
      portalLabel="Call Center Portal"
      portalTagline="Manage customer claims."
      loginPath="/call-center/login"
    />,
    { initialEntries: ['/call-center/forgot-password'] },
  );
}

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    requestPasswordReset.mockReset();
  });

  it('renders the email form by default', () => {
    renderPage();
    expect(
      screen.getByRole('heading', { name: /forgot your password\?/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /send reset link/i }),
    ).toBeInTheDocument();
  });

  it('rejects an invalid email format', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/email/i), 'not-an-email');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(await screen.findByText(/enter a valid email/i)).toBeInTheDocument();
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it('shows the generic success state after a valid submission', async () => {
    const user = userEvent.setup();
    requestPasswordReset.mockResolvedValueOnce(undefined);
    renderPage();

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(
      await screen.findByRole('heading', { name: /check your email/i }),
    ).toBeInTheDocument();
    expect(requestPasswordReset).toHaveBeenCalledWith({
      email: 'alice@example.com',
      portal: 'CALL_CENTER',
    });
  });

  it('surfaces a real 5xx/network failure inline instead of faking success', async () => {
    const user = userEvent.setup();
    requestPasswordReset.mockRejectedValueOnce({
      statusCode: 500,
      message: 'internal',
    });
    renderPage();

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    // The BE returns 200 for both existing and non-existing emails, so a 5xx is
    // a genuine fault, not an enumeration signal — don't mask it as success and
    // strand the user waiting for an email that never sent. The error surfaces
    // in the alert banner (the server message, or a generic fallback).
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /check your email/i }),
    ).not.toBeInTheDocument();
  });

  it('surfaces a 400 (server-side email validation) inline, not a fake success', async () => {
    const user = userEvent.setup();
    requestPasswordReset.mockRejectedValueOnce({
      statusCode: 400,
      message: 'email must be an email',
    });
    renderPage();

    // Passes the loose client regex but the BE @IsEmail rejects it with 400.
    await user.type(screen.getByLabelText(/email/i), 'alice@example.co');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(
      await screen.findByText(/email must be an email/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /check your email/i }),
    ).not.toBeInTheDocument();
  });

  it('surfaces a 422 validation error inline (so devs catch typos)', async () => {
    const user = userEvent.setup();
    requestPasswordReset.mockRejectedValueOnce({
      statusCode: 422,
      message: 'Please fix the highlighted fields.',
      errors: [{ field: 'email', message: 'Enter a valid email' }],
    });
    renderPage();

    await user.type(screen.getByLabelText(/email/i), 'a@b.co');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(
      await screen.findByText(/please fix the highlighted fields/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /check your email/i }),
    ).not.toBeInTheDocument();
  });
});
