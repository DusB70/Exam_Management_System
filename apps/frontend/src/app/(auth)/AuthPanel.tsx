import '@/components/landing/landing.css';
import './login/login.css';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import CampusIntro from '@/components/landing/CampusIntro';
import PhotoWall from '@/components/landing/PhotoWall';
import ThemeSwitcher from '@/components/theme-switcher';
import LoadingScreen from '@/components/ui/loading-screen';

export default function AuthPanel({
  children,
  submitting,
  login = false,
}: {
  children: React.ReactNode;
  submitting: boolean;
  login?: boolean;
}) {
  return (
    <main className="ems-home ems-hero login-page">
      <CampusIntro />
      {submitting && <LoadingScreen />}
      <PhotoWall />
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
        {children}
      </section>
    </main>
  );
}
