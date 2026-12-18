'use client';

import AuthPanel from '../AuthPanel';
import React, { useState, useEffect, Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ResetPasswordSchema, ResetPasswordInput, ApiResponse } from '@ems/shared';
import { apiClient } from '../../../lib/api-client';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AxiosError } from 'axios';
import { Eye, EyeOff, ArrowRight, Lock } from 'lucide-react';

function ResetPasswordForm() {
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(ResetPasswordSchema),
  });

  useEffect(() => {
    setValue('token', token ?? '');
    setError(null);
  }, [token, setValue]);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => router.push('/login'), 3000);
    return () => clearTimeout(timer);
  }, [success, router]);

  const onSubmit = async (data: ResetPasswordInput) => {
    if (!data.token) {
      setError('Reset token is missing');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await apiClient.post('/auth/reset-password', {
        token: data.token,
        password: data.password,
      });
      setSuccess(true);
    } catch (err) {
      const axiosError = err as AxiosError<ApiResponse>;
      setError(
        axiosError.response?.data?.message ||
          'Failed to reset password. The link may have expired.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthPanel submitting={isSubmitting}>
      <h1>
        Reset <em>Password</em>
      </h1>
      {success ? (
        <p className="login-caption" role="status">
          Your password has been reset. Redirecting you to login…
        </p>
      ) : !token ? (
        <>
          <p role="alert" className="login-error">
            Password reset token is missing from the URL link
          </p>
          <Link href="/forgot-password" className="login-submit">
            Request a new link <ArrowRight size={18} />
          </Link>
        </>
      ) : (
        <>
          <p className="login-caption">Choose a new password with at least 6 characters.</p>
          {error && (
            <p className="login-error" role="alert">
              {error}{' '}
              <Link className="underline" href="/forgot-password">
                Request a new link
              </Link>
            </p>
          )}
          <form onSubmit={handleSubmit(onSubmit)}>
            <input type="hidden" {...register('token')} />
            {(
              [
                ['password', 'New Password', showPassword, setShowPassword],
                [
                  'confirmPassword',
                  'Confirm Password',
                  showConfirmPassword,
                  setShowConfirmPassword,
                ],
              ] as const
            ).map(([name, label, visible, setVisible]) => (
              <div key={name} className="mb-4">
                <label htmlFor={name}>{label}</label>
                <div className="login-field">
                  <Lock size={18} />
                  <input
                    id={name}
                    type={visible ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    {...register(name)}
                    aria-invalid={!!errors[name]}
                  />
                  <button
                    type="button"
                    aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {errors[name] && (
                  <p className="login-error" role="alert">
                    {errors[name]?.message}
                  </p>
                )}
              </div>
            ))}
            <button type="submit" disabled={isSubmitting} className="login-submit">
              {isSubmitting ? 'Resetting…' : 'Reset Password'}
              <ArrowRight size={18} />
            </button>
          </form>
        </>
      )}
    </AuthPanel>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <p className="login-caption" role="status">
          Loading reset form…
        </p>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
