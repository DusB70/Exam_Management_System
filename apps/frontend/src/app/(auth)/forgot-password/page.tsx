'use client';

import AuthPanel from '../AuthPanel';
import { ArrowRight, Mail } from 'lucide-react';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ForgotPasswordSchema, ForgotPasswordInput, ApiResponse } from '@ems/shared';
import { apiClient } from '../../../lib/api-client';
import Link from 'next/link';
import { AxiosError } from 'axios';

export default function ForgotPasswordPage() {
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(ForgotPasswordSchema),
  });

  const onSubmit = async (data: ForgotPasswordInput) => {
    setError(null);
    setIsSubmitting(true);

    try {
      await apiClient.post('/auth/forgot-password', data);
      setSuccess(true);
    } catch (err) {
      const axiosError = err as AxiosError<ApiResponse>;
      setError(axiosError.response?.data?.message || 'An error occurred. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthPanel submitting={isSubmitting}>
      <h1>
        {success ? (
          <>
            Check your <em>email</em>
          </>
        ) : (
          <>
            Recover <em>Password</em>
          </>
        )}
      </h1>
      {success ? (
        <>
          <p className="login-caption" role="status">
            If an account matches that address, you’ll receive a password reset link. Check your
            inbox and spam folder.
          </p>
          <Link className="login-submit" href="/login">
            Return to login <ArrowRight size={18} />
          </Link>
        </>
      ) : (
        <>
          <p className="login-caption">Enter your EMS email address to request a reset link.</p>
          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          <form onSubmit={handleSubmit(onSubmit)}>
            <label htmlFor="email">Email Address</label>
            <div className="login-field">
              <Mail size={18} />
              <input
                type="email"
                id="email"
                autoComplete="email"
                placeholder="name@university.edu"
                {...register('email')}
                aria-invalid={!!errors.email}
              />
            </div>
            {errors.email && (
              <p role="alert" className="login-error">
                {errors.email.message}
              </p>
            )}
            <button className="login-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Sending link…' : 'Send Reset Link'}
              <ArrowRight size={18} />
            </button>
          </form>
        </>
      )}
    </AuthPanel>
  );
}
