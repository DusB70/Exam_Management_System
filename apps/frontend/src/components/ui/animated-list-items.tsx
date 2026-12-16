'use client';

import { useEffect } from 'react';

const rowSelector = '[data-list-item], li, [role="listitem"], tbody > tr';

export default function AnimatedListItems() {
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!window.IntersectionObserver || !Element.prototype.animate) return;

    const observer = new IntersectionObserver((entries) => {
      let stagger = 0;
      for (const { target, isIntersecting, boundingClientRect } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        if (reducedMotion.matches || target.parentElement?.closest(rowSelector)) continue;
        const offset = boundingClientRect.top < 0 ? -12 : 12;
        const options = {
          duration: 620,
          delay: Math.min(stagger++, 5) * 50,
          fill: 'backwards' as const,
        };
        target.animate(
          [
            { translate: `0 ${offset}px`, scale: '0.8' },
            { translate: '0 0', scale: '1' },
          ],
          { ...options, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' },
        );
        target.animate([{ opacity: 0 }, { opacity: 1 }], {
          ...options,
          duration: 300,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
      }
    });

    function track(node: Element, added: boolean) {
      const update = (row: Element) => (added ? observer.observe(row) : observer.unobserve(row));
      if (node.matches(rowSelector)) update(node);
      node.querySelectorAll(rowSelector).forEach(update);
    }
    track(document.body, true);
    const changes = new MutationObserver((records) => {
      for (const record of records) {
        record.removedNodes.forEach((node) => node instanceof Element && track(node, false));
        record.addedNodes.forEach((node) => node instanceof Element && track(node, true));
      }
    });
    changes.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      changes.disconnect();
    };
  }, []);
  return null;
}
