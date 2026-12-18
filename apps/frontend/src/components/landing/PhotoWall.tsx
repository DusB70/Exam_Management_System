'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';

import './photo-wall.css';
import { Pause, Play } from 'lucide-react';

const columns = [
  ['hero3', 'hero5', 'hero1'],
  ['hero4', 'review', 'hero2'],
  ['hero4', 'hero6', 'hero3'],
  ['hero1', 'hero2', 'hero5'],
  ['results', 'hero1', 'hero5'],
  ['review', 'hero3', 'hero6'],
];

export default function PhotoWall({ compact = false }: { compact?: boolean }) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (compact) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPlaying(!media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [compact]);
  return (
    <>
      <div
        aria-hidden="true"
        className={'photo-wall ' + (compact ? 'mini-gallery' : playing ? '' : 'paused')}
      >
        {compact
          ? ['hero4', 'hero3', 'hero5'].map((photo) => (
              <div key={photo}>
                <Image fill alt="" sizes="640px" src={'/images/hero/' + photo + '.webp'} />
              </div>
            ))
          : columns.map((photos, i) => (
              <div className="photo-strip" key={i}>
                {[...photos, ...photos].map((photo, j) => (
                  <div key={j}>
                    <Image
                      fill
                      alt=""
                      sizes="(max-width: 1260px) 80vh, 54vw"
                      src={'/images/hero/' + photo + '.webp'}
                      priority={j < 2 && (i < 2 || i > 3)}
                    />
                  </div>
                ))}
              </div>
            ))}
      </div>
      {!compact && (
        <button
          type="button"
          className="wall-control"
          aria-label={playing ? 'Pause photos' : 'Play photos'}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
      )}
    </>
  );
}
