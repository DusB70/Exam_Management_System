'use client';

import { motion, MotionConfig } from 'motion/react';
import ThemeSwitcher from '../theme-switcher';
import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';

const links = [
  ['home', 'Home'],
  ['how-it-works', 'How it works'],
  ['features', 'Features'],
  ['faq', 'FAQ'],
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('home');
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const sections = links.map(([id]) => document.getElementById(id));
    function update() {
      setSolid(window.scrollY > 36);
      const current = sections
        .filter((s) => s && s.getBoundingClientRect().top <= window.innerHeight * 0.35)
        .pop();
      setActive(current?.id ?? 'home');
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <header
        className={'ems-nav ' + (open || solid ? 'solid' : '')}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
      >
        <a
          href="#home"
          className="flex items-center gap-3 text-xl font-bold tracking-tight"
          onClick={() => setOpen(false)}
        >
          <Image src="/images/logo.webp" alt="" width={38} height={48} />
          FOT EMS <small>{links.find(([id]) => active === id)?.[1]}</small>
        </a>
        <nav id="ems-links" className={open ? 'expanded' : ''}>
          {links.map(([id, title]) => (
            <a
              key={id}
              href={'#' + id}
              aria-current={active === id ? 'location' : undefined}
              onClick={() => setOpen(false)}
            >
              {active === id && (
                <motion.i
                  layoutId="ems-active"
                  transition={{ type: 'spring', stiffness: 370, damping: 34 }}
                />
              )}
              <span data-text={title}>{title}</span>
            </a>
          ))}
        </nav>
        <div className="nav-tools">
          <ThemeSwitcher inline />
          <Link className="portal-link" href="/login">
            Login <ArrowUpRight size={18} />
          </Link>
        </div>
        <button
          className="md:hidden"
          aria-label="Toggle navigation"
          aria-controls="ems-links"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </header>
    </MotionConfig>
  );
}
