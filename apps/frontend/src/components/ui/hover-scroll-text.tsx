'use client';

import { useEffect, useRef } from 'react';
import { animate, useReducedMotion, type AnimationPlaybackControls } from 'motion/react';

export function HoverScrollText({ children }: { children: string }) {
  const animation = useRef<AnimationPlaybackControls>();
  const reducedMotion = useReducedMotion();

  useEffect(() => () => animation.current?.stop(), []);

  return (
    <span
      className="block min-w-0 truncate"
      title={reducedMotion ? children : undefined}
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
      onPointerLeave={(event) => {
        animation.current?.stop();
        event.currentTarget.scrollLeft = 0;
        event.currentTarget.style.removeProperty('text-overflow');
      }}
    >
      {children}
    </span>
  );
}
