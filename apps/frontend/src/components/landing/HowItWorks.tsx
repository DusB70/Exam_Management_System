'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

const steps = [
  [
    'hero3',
    'Register',
    'Students select their courses and confirm exam registration before the deadline.',
  ],
  [
    'review',
    'Review marks',
    'Lecturers submit marks for verification. Department heads and exam staff review submissions before publication.',
  ],
  [
    'results',
    'View results',
    'Once results are published, students can check grades, view their GPA and download a report card.',
  ],
] as const;

export default function HowItWorks() {
  const section = useRef<HTMLElement>(null);
  const [position, setPosition] = useState(0);
  const index = Math.round(position);
  const last = steps.length - 1;
  useEffect(() => {
    const el = section.current!;
    let travel = 0;
    function update() {
      if (!travel) return;
      const progress = Math.max(0, Math.min(1, -el.getBoundingClientRect().top / travel));
      setPosition(progress * last);
    }
    function measure() {
      travel =
        getComputedStyle(el.firstElementChild!).position === 'sticky'
          ? el.offsetHeight - window.innerHeight
          : 0;
      if (!travel) setPosition((value) => Math.round(value));
      update();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();

    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', measure);
    };
  }, [last]);
  function select(i: number) {
    const el = section.current!;
    if (getComputedStyle(el.firstElementChild!).position === 'sticky') {
      window.scrollTo({
        top:
          window.scrollY +
          el.getBoundingClientRect().top +
          ((el.offsetHeight - window.innerHeight) * i) / last,
      });
    } else setPosition(i);
  }
  return (
    <section id="how-it-works" ref={section}>
      <div className="chapter journey">
        <div className="story">
          <p className="kicker">How it works</p>
          <h2>
            From registration <em>to results.</em>
          </h2>
          <div className="step-copy" aria-live="polite">
            {steps.map(([, title, body], i) => {
              const offset = i - position;
              return (
                <div
                  className="description"
                  key={title}
                  aria-hidden={i !== index}
                  style={{
                    opacity: i === index ? 1 - Math.abs(offset) * 0.55 : 0,
                    transform: `translateY(${offset * 16}px)`,
                  }}
                >
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              );
            })}
          </div>
          <div className="arrows">
            <button disabled={!index} aria-label="Previous step" onClick={() => select(index - 1)}>
              <ArrowLeft size={18} />
            </button>
            0{index + 1} / 0{steps.length}
            <button
              disabled={index === last}
              aria-label="Next step"
              onClick={() => select(index + 1)}
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
        <div className="deck">
          {steps.map(([photo, title], i) => {
            const angle = ((i - position) * 2 * Math.PI) / steps.length;
            const x = Math.sin(angle);
            const depth = (1 - Math.cos(angle)) / 2;
            return (
              <button
                key={photo}
                aria-label={'Show ' + title}
                tabIndex={-1}
                style={{
                  transform: `translateX(${x * 42}%) rotateY(${x * -17}deg) scale(${1 - depth * 0.28})`,
                  filter: `brightness(${1 - depth * 0.24})`,
                  zIndex: Math.round(1000 - depth * 900),
                }}
                onClick={() => select(i)}
              >
                <Image
                  fill
                  sizes="(max-width: 760px) 70vw, 32vw"
                  src={'/images/hero/' + photo + '.webp'}
                  alt=""
                />
                <span>
                  0{i + 1} {title}
                </span>
              </button>
            );
          })}
        </div>
        <div className="step-tabs">
          <span
            aria-hidden="true"
            style={{ transform: 'scaleX(' + (position + 1) / steps.length + ')' }}
          />
          {steps.map(([, title], i) => (
            <button key={title} onClick={() => select(i)} aria-pressed={index === i}>
              {title}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
