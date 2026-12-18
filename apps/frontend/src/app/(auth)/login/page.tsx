'use client';

import '@/components/landing/landing.css';
import './login.css';
import Link from 'next/link';
import CampusIntro from '@/components/landing/CampusIntro';
import PhotoWall from '@/components/landing/PhotoWall';
import ThemeSwitcher from '@/components/theme-switcher';
import LoadingScreen from '@/components/ui/loading-screen';
import React, { useRef, useState } from 'react';
import Image from 'next/image';
import { UserRole } from '@ems/shared';
import { apiClient } from '../../../lib/api-client';
import { useAuthStore } from '../../../store/authStore';
import { useRouter } from 'next/navigation';
import { AxiosError } from 'axios';
import { ApiResponse } from '@ems/shared';
import {
  Shield,
  Users,
  BookOpen,
  GraduationCap,
  ArrowLeft,
  ArrowRight,
  Mail,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';

const ACCOUNT_SHORTCUTS = [
  {
    role: UserRole.STUDENT,
    email: 'student@ems.com',
    title: 'Demo Student',
    desc: 'Register for courses & check grades.',
    icon: GraduationCap,
  },
  {
    role: UserRole.LECTURER,
    email: 'lecturer@ems.com',
    title: 'Demo Lecturer',
    desc: 'Manage courses, submit marks.',
    icon: BookOpen,
  },
  {
    role: UserRole.EXAM_DIVISION_STAFF,
    email: 'staff@ems.com',
    title: 'Exam Staff',
    desc: 'Publish results, view stats.',
    icon: Users,
  },
  {
    role: UserRole.ADMINISTRATOR,
    email: 'admin@ems.com',
    title: 'Administrator',
    desc: 'Manage users, view audit logs.',
    icon: Shield,
  },
];

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const passwordInput = useRef<HTMLInputElement>(null);

  const setUser = useAuthStore((state) => state.setUser);
  const router = useRouter();

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await apiClient.post('/auth/login', { email, password });
      if (response.data?.success && response.data?.user) {
        setUser(response.data.user);
        router.replace('/dashboard');
      } else {
        setError(response.data?.message || 'Login failed');
      }
    } catch (err) {
      const axiosError = err as AxiosError<ApiResponse>;
      setError(axiosError.response?.data?.message || 'Invalid credentials or backend is offline.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectAccount = (email: string) => {
    setEmail(email);
    setPassword('');
    setShowPassword(false);
    setError(null);
    passwordInput.current?.focus();
  };

  return (
    <main className="ems-home ems-hero login-page">
      <CampusIntro />
      {isSubmitting && <LoadingScreen />}
      <PhotoWall />
      <header className="login-nav">
        <Link href="/">
          <ArrowLeft size={17} /> Back to home
        </Link>
        <ThemeSwitcher inline />
      </header>
      <section className="login-panel">
        <Image
          src="/images/logo.webp"
          alt="Rajarata University of Sri Lanka"
          width={54}
          height={69}
          priority
        />
        <p className="kicker">Welcome to EMS Portal</p>
        <h1>
          Account <em>Sign In</em>
        </h1>
        <p className="login-caption">Faculty of Technology · Rajarata University of Sri Lanka</p>
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        <form onSubmit={handleLoginSubmit}>
          <label htmlFor="email">Email Address</label>
          <div className="login-field">
            <Mail size={18} />
            <input
              id="email"
              type="email"
              placeholder="name@university.edu"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="password-row">
            <label htmlFor="password">Password</label>
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
          <div className="login-field">
            <Lock size={18} />
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              autoComplete="current-password"
              value={password}
              ref={passwordInput}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <button type="submit" disabled={isSubmitting} className="login-submit">
            {isSubmitting ? 'Signing In...' : 'Sign In to Portal'} <ArrowRight size={18} />
          </button>
        </form>
        <div className="shortcuts">
          <h2>Account Shortcuts</h2>
          <p>Select an account to fill in its email, then enter its password.</p>
          <div>
            {ACCOUNT_SHORTCUTS.map(({ role, title, email: address, icon: Icon, desc }) => (
              <button
                key={role}
                type="button"
                title={desc}
                onClick={() => selectAccount(address)}
                disabled={isSubmitting}
                aria-pressed={email === address}
              >
                <Icon size={17} />
                {title}
              </button>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
