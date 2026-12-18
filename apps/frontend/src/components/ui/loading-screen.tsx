'use client';
import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import './loading-screen.css';

export default function LoadingScreen({ onSkip }: { onSkip?: () => void }) {
  return (
    <div
      className={onSkip ? 'campus-loading campus-intro' : 'campus-loading'}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onSkip?.();
      }}
    >
      <div className="intro-mark">
        <Image
          src="/images/logo.webp"
          width={104}
          height={134}
          priority
          alt="Rajarata University of Sri Lanka"
        />
        <p role="status">Loading</p>
      </div>
      {onSkip && (
        <button type="button" onClick={onSkip}>
          Skip loading <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
