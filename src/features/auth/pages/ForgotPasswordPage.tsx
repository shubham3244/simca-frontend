import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import type { ApiErrorResponse } from '../../../types/api.types';
import { authApi } from '../api/auth.api';
import { AuthShell } from '../components/AuthShell';
import type { Portal } from '../store/auth.types';

interface ForgotPasswordPageProps {
  portal: Portal;
  portalLabel: string;
  portalTagline: string;
  /** Path back to this portal's login screen, e.g. "/call-center/login". */
  loginPath: string;
}

interface ForgotPasswordFormValues {
  email: string;
}

export function ForgotPasswordPage({
  portal,
  portalLabel,
  portalTagline,
  loginPath,
}: ForgotPasswordPageProps) {
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({ defaultValues: { email: '' } });

  useEffect(() => {
    if (!submitted) setFocus('email');
  }, [submitted, setFocus]);

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    setFormError(null);
    try {
      await authApi.requestPasswordReset({
        email: values.email.trim(),
        portal,
      });
      setSubmitted(true);
    } catch (rejected) {
      const err = rejected as ApiErrorResponse | undefined;

      // Inline field errors, if the BE ever sends a structured errors[] array.
      if (err?.errors?.length) {
        for (const fieldErr of err.errors) {
          if (fieldErr.field === 'email') {
            setError('email', { message: fieldErr.message });
          }
        }
      }

      // 400/422 — the email was rejected by server-side validation (it slipped
      // past the looser client regex). Surface it inline; nothing was sent.
      if (err?.statusCode === 400 || err?.statusCode === 422) {
        setFormError(err?.message ?? 'Please enter a valid email address.');
        return;
      }

      // 429 — rate-limited. Show inline so the user knows to wait, not silently
      // bounce them to "Check your email" where they'd search Mailpit in vain.
      // Safe to show explicitly: rate limit fires the same way for known and
      // unknown emails, so no enumeration leak.
      if (err?.statusCode === 429) {
        setFormError(
          err?.message ??
            'Too many reset requests for this email. Please try again in an hour.',
        );
        return;
      }

      // 5xx / network failure — a genuine fault, NOT an enumeration signal: the
      // backend returns 200 for both existing and non-existing emails, so we
      // never need to fake success to hide existence. Surface the error so the
      // user can retry instead of waiting for an email that was never sent.
      setFormError(
        err?.message ??
          'Something went wrong sending your reset link. Please try again.',
      );
    }
  };

  return (
    <AuthShell portalLabel={portalLabel} portalTagline={portalTagline}>
      {submitted ? (
        <SubmittedView loginPath={loginPath} />
      ) : (
        <>
          <h1 className="text-2xl font-bold text-foreground">
            Forgot your password?
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter the email tied to your {portalLabel} account and we'll send a
            link to reset your password.
          </p>

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="mt-8 flex flex-col gap-4"
            noValidate
          >
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              required
              error={errors.email?.message}
              {...register('email', {
                required: 'Email is required',
                pattern: {
                  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                  message: 'Enter a valid email address',
                },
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
              Send reset link
            </Button>

            <Link
              to={loginPath}
              className="mt-1 text-center text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              ← Back to sign in
            </Link>
          </form>
        </>
      )}
    </AuthShell>
  );
}

function SubmittedView({ loginPath }: { loginPath: string }) {
  return (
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
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      </div>
      <h1 className="mt-4 text-2xl font-bold text-foreground">
        Check your email
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        If we recognise that email, a reset link is on its way. The link
        expires in 30 minutes.
      </p>
      <p className="mt-4 text-sm text-muted-foreground">
        Didn't get the email? Check your spam folder, or try again in a few
        minutes.
      </p>
      <Link
        to={loginPath}
        className="mt-8 text-sm font-medium text-primary hover:underline"
      >
        ← Back to sign in
      </Link>
    </div>
  );
}
