'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';

import './photo-wall.css';
import { Pause, Play } from 'lucide-react';

const rows = [
  ['hero4', 'review', 'hero1', 'hero3'],
  ['hero2', 'hero3', 'results', 'hero6'],
  ['hero5', 'hero6', 'review', 'hero4'],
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
        <div className="gallery-plane">
          {rows.map((photos, i) => (
            <div className="photo-row" key={i}>
              {(compact ? photos : [...photos, ...photos]).map((photo, j) => (
                <div key={j}>
                  <Image
                    fill
                    alt=""
                    sizes={compact ? '180px' : '(max-width: 880px) 65vw, 35vw'}
                    src={'/images/hero/' + photo + '.webp'}
                    priority={!compact && j < 2}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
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
