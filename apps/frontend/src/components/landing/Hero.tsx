import Image from 'next/image';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import PhotoWall from './PhotoWall';

export default function Hero() {
  return (
    <section id="home" className="ems-hero">
      <PhotoWall />
      <div className="hero-copy">
        <Image src="/images/logo.webp" alt="" width={90} height={115} priority />
        <p>Rajarata University of Sri Lanka</p>
        <h1>
          <span>Examination</span>{' '}
          <span>
            Management <em>System</em>
          </span>
        </h1>
        <p>Faculty of Technology</p>
        <div className="hero-actions">
          <Link href="/login">
            Enter portal <ArrowUpRight size={18} />
          </Link>
          <a href="#how-it-works">
            How it works <ArrowDownRight size={18} />
          </a>
        </div>
      </div>
    </section>
  );
}
