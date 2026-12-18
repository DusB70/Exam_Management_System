'use client';

import { useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import '@/components/landing/landing.css';
import './login/login.css';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import CampusIntro from '@/components/landing/CampusIntro';
import PhotoWall from '@/components/landing/PhotoWall';
import ThemeSwitcher from '@/components/theme-switcher';

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const home = usePathname() === '/';
  return (
    <main className={home ? 'ems-home min-h-screen' : 'ems-home ems-hero login-page'}>
      <CampusIntro />
      <div className="public-photos">
        <PhotoWall />
      </div>
      {home ? children : <AuthCard>{children}</AuthCard>}
    </main>
  );
}

function AuthCard({ children }: { children: React.ReactNode }) {
  const login = usePathname() === '/login';
  const content = useRef<HTMLDivElement>(null);

  // Keep the glass panel mounted and resize it to the incoming form.
  useLayoutEffect(() => {
    const node = content.current!;
    const observer = new ResizeObserver(() => {
      node.parentElement!.style.height = node.offsetHeight + 'px';
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <header className="login-nav">
        <Link href={login ? '/' : '/login'}>
          <ArrowLeft size={17} /> {login ? 'Back to home' : 'Back to login'}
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
        <p className="kicker">{login ? 'Welcome to EMS Portal' : 'FOT EMS · Account recovery'}</p>
        <div className="auth-viewport">
          <div ref={content} className="auth-content">
            {children}
          </div>
        </div>
      </section>
    </>
  );
}
