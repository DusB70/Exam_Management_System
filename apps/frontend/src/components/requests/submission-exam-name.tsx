'use client';

import { useEffect, useRef } from 'react';
import { animate, useReducedMotion, type AnimationPlaybackControls } from 'motion/react';

export function SubmissionExamName({ name }: { name: string }) {
  const label = useRef<HTMLSpanElement>(null);
  const animation = useRef<AnimationPlaybackControls>();
  const reducedMotion = useReducedMotion();

  useEffect(() => () => animation.current?.stop(), []);

  return (
    <span
      ref={label}
      className="block min-w-0 truncate"
      title={reducedMotion ? name : undefined}
      onPointerEnter={(event) => {
        if (reducedMotion || event.pointerType === 'touch') return;
        const element = event.currentTarget;
        const distance = element.scrollWidth - element.clientWidth;
        if (distance <= 0) return;

        element.style.textOverflow = 'clip';
        animation.current = animate(0, distance, {
          delay: 0.35,
          duration: Math.max(1, distance / 45),
          ease: 'linear',
          onUpdate: (position) => {
            element.scrollLeft = position;
          },
        });
      }}
      onPointerLeave={() => {
        animation.current?.stop();
        if (!label.current) return;
        label.current.scrollLeft = 0;
        label.current.style.removeProperty('text-overflow');
      }}
    >
      {name}
    </span>
  );
}
