'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { loginSchema } from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';

type FieldErrors = Partial<Record<'email' | 'password', string>>;

export function LoginForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    // Quick check on the screen (the server checks again; this is just for faster help).
    const check = loginSchema.safeParse({ email, password });
    if (!check.success) {
      const f = z.flattenError(check.error).fieldErrors;
      setFieldErrors({ email: f.email?.[0], password: f.password?.[0] });
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      await apiFetch('/auth/login', { method: 'POST', json: check.data });
      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      setFormError(err instanceof ApiRequestError ? err.message : 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="login-form" aria-describedby={formError ? 'form-error' : undefined}>
      {formError && (
        <p id="form-error" role="alert" className="login-form__error">
          {formError}
        </p>
      )}

      <div className="login-form__field">
        <label htmlFor="email" className="login-form__label">
          Email <span aria-hidden="true" className="login-form__required">*</span>
        </label>
        <div className="login-form__input-wrap">
          <span className="login-form__leading-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5.5" width="17" height="13" rx="2" stroke="currentColor" strokeWidth="1.6" /><path d="m4.5 7 7.5 5.5L19.5 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
          <input
            id="email" type="email" autoComplete="username" value={email}
            placeholder="you@domain.com"
            onChange={(e) => setEmail(e.target.value)}
            aria-required="true" aria-invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? 'email-error' : undefined}
            className="login-form__input login-form__input--with-icon"
          />
        </div>
        {fieldErrors.email && <p id="email-error" className="login-form__field-error">{fieldErrors.email}</p>}
      </div>

      <div className="login-form__field">
        <label htmlFor="password" className="login-form__label">
          Password <span aria-hidden="true" className="login-form__required">*</span>
        </label>

        <div className="login-form__input-wrap">
          <span className="login-form__leading-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <rect
                x="5"
                y="10"
                width="14"
                height="11"
                rx="2"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <path
                d="M8 10V7a4 4 0 0 1 8 0v3"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <circle cx="12" cy="15.5" r="1" fill="currentColor" />
            </svg>
          </span>

          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            placeholder="Your password"
            onChange={(e) => setPassword(e.target.value)}
            aria-required="true"
            aria-invalid={!!fieldErrors.password}
            aria-describedby={
              fieldErrors.password ? 'password-error' : undefined
            }
            className="login-form__input login-form__input--with-icon login-form__input--with-toggle"
          />

          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            className="login-form__password-toggle"
          >
            {showPassword ? (
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 8.7 4.5 9.5 6-.3.6-1.2 1.8-2.7 2.9M6.2 6.2C4.3 7.4 3.1 9 2.5 11c.8 1.5 4.3 6 9.5 6 1 0 2-.2 2.9-.5"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.7" />
              </svg>
            )}
          </button>
        </div>

        {fieldErrors.password && <p id="password-error" className="mt-1 text-sm text-red-700">{fieldErrors.password}</p>}
      </div>

      <button
        type="submit" disabled={submitting}
        className="login-form__submit"
        aria-busy={submitting}
      >
        <span>{submitting ? 'Signing in…' : 'Sign in'}</span>
        {!submitting && <svg className="login-form__arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </button>
    </form>
  );
}