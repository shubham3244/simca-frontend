import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import type { ApiErrorResponse } from '../../../types/api.types';
import { authApi } from '../api/auth.api';
import { AuthShell } from '../components/AuthShell';

interface ResetPasswordPageProps {
  portalLabel: string;
  portalTagline: string;
  /** Path back to this portal's login screen, e.g. "/call-center/login". */
  loginPath: string;
}

interface ResetPasswordFormValues {
  newPassword: string;
  confirmPassword: string;
}

export function ResetPasswordPage({
  portalLabel,
  portalTagline,
  loginPath,
}: ResetPasswordPageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (token && !success) setFocus('newPassword');
  }, [token, success, setFocus]);

  // If the user lands here without a token, show an explicit error rather
  // than letting them fill the form and only fail on submit.
  if (!token) {
    return (
      <AuthShell portalLabel={portalLabel} portalTagline={portalTagline}>
        <h1 className="text-2xl font-bold text-foreground">Invalid reset link</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This link is missing its token. Request a new reset link from the sign
          in page.
        </p>
        <Link
          to={loginPath}
          className="mt-8 inline-block text-sm font-medium text-primary hover:underline"
        >
          ← Back to sign in
        </Link>
      </AuthShell>
    );
  }

  const onSubmit = async (values: ResetPasswordFormValues) => {
    setFormError(null);
    try {
      await authApi.resetPassword({
        token,
        newPassword: values.newPassword,
      });
      setSuccess(true);
      // Give the user a moment to read the success state before bouncing.
      setTimeout(() => {
        navigate(loginPath, { replace: true });
      }, 1800);
    } catch (rejected) {
      const err = rejected as ApiErrorResponse | undefined;

      if (err?.errors?.length) {
        for (const fieldErr of err.errors) {
          if (fieldErr.field === 'newPassword') {
            setError('newPassword', { message: fieldErr.message });
          }
        }
      }

      setFormError(err?.message ?? 'Unable to reset password. Please try again.');
    }
  };

  if (success) {
    return (
      <AuthShell portalLabel={portalLabel} portalTagline={portalTagline}>
        <div className="flex flex-col items-center text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <svg
              className="size-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <h1 className="mt-4 text-2xl font-bold text-foreground">
            Password updated
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            You can now sign in with your new password. Redirecting you to the
            sign in page…
          </p>
          <Link
            to={loginPath}
            className="mt-6 text-sm font-medium text-primary hover:underline"
          >
            Continue to sign in →
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell portalLabel={portalLabel} portalTagline={portalTagline}>
      <h1 className="text-2xl font-bold text-foreground">Set a new password</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose a password you haven't used on this account before.
      </p>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="mt-8 flex flex-col gap-4"
        noValidate
      >
        <Input
          label="New password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          required
          error={errors.newPassword?.message}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="pointer-events-auto text-muted-foreground hover:text-foreground"
            >
              {showPassword ? (
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              ) : (
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          }
          {...register('newPassword', {
            required: 'Password is required',
            minLength: { value: 8, message: 'Must be at least 8 characters' },
          })}
        />

        <Input
          label="Confirm password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Type it again"
          required
          error={errors.confirmPassword?.message}
          {...register('confirmPassword', {
            required: 'Please confirm your password',
            validate: (value) =>
              value === watch('newPassword') || 'Passwords do not match',
          })}
        />

        {formError && (
          <div
            role="alert"
            className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {formError}
          </div>
        )}

        <Button
          type="submit"
          size="lg"
          isLoading={isSubmitting}
          className="mt-2 w-full"
        >
          Update password
        </Button>

        <Link
          to={loginPath}
          className="mt-1 text-center text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          ← Back to sign in
        </Link>
      </form>
    </AuthShell>
  );
}
