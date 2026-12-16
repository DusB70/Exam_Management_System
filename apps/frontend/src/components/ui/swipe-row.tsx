'use client';

import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type PointerEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionStyle,
  type MotionValue,
} from 'motion/react';
import { Check, Trash2 } from 'lucide-react';

const dragThreshold = 10;
const selectThreshold = 44;
const deleteThreshold = 96;
const maxContentOffset = 12;
const railWidth = 36;
const railGap = 4;
const interactive = 'button, a, input, select, textarea, label, [role="button"], [contenteditable]';

function desiredRailWidth(travel: number) {
  return Math.min(travel * 0.75, railWidth);
}

/** Adapted from React Bits SwipeRow for semantic table row groups. */
export function SwipeRow({
  children,
  actionLayer,
  enabled,
  onSelect,
  onDelete,
  onPointerLeave,
  onPointerEnter,
}: Pick<ComponentPropsWithoutRef<'tbody'>, 'children' | 'onPointerEnter' | 'onPointerLeave'> & {
  enabled: boolean;
  actionLayer: RefObject<HTMLDivElement>;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const travel = useMotionValue(0);
  const spaceAfterFiles = useMotionValue(railWidth);
  const detailsShift = useTransform(travel, (distance) =>
    reducedMotion ? 0 : Math.min(distance * 0.22, maxContentOffset),
  );
  const filesShift = useTransform(() => {
    const width = desiredRailWidth(travel.get());
    const gap = spaceAfterFiles.get();
    const clippedFilesShift = (Math.max(0, -gap) * width) / railWidth;
    const clearance = Math.max(0, width - Math.max(0, gap));
    return Math.max(detailsShift.get(), clippedFilesShift + clearance);
  });
  const visibleRailWidth = useTransform(() =>
    Math.max(0, Math.min(desiredRailWidth(travel.get()), spaceAfterFiles.get() + filesShift.get())),
  );
  const contentOffset = useTransform(detailsShift, (value) => `${-value}px`);
  const filesOffset = useTransform(filesShift, (value) => `${-value}px`);
  const [action, setAction] = useState<'select' | 'delete'>();
  const [rail, setRail] = useState<{
    top: number;
    height: number;
  }>();
  const rowGroup = useRef<HTMLTableSectionElement>(null);
  const gesture = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    dragging: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const isRevealed = enabled && Boolean(action);
  const swipeStyle: MotionStyle & {
    '--swipe-offset': MotionValue<string>;
    '--swipe-files-offset': MotionValue<string>;
  } = {
    '--swipe-offset': contentOffset,
    '--swipe-files-offset': filesOffset,
  };

  useLayoutEffect(() => {
    const layer = actionLayer.current;
    const row = rowGroup.current?.rows[0];
    if (!isRevealed || !layer || !row) return;

    const controls = row.querySelector('[data-swipe-controls]');
    const positionRail = () => {
      const bounds = row.getBoundingClientRect();
      const card = layer.getBoundingClientRect();
      const top = bounds.top - card.top - layer.clientTop;
      const edge = card.left + layer.clientLeft + layer.clientWidth;
      const files = controls?.getBoundingClientRect();
      spaceAfterFiles.set(
        files && files.left < edge + maxContentOffset ? edge - files.right - railGap : railWidth,
      );
      setRail({ top, height: bounds.height });
    };
    positionRail();
    const observer = new ResizeObserver(positionRail);
    observer.observe(row);
    observer.observe(layer);
    if (controls) observer.observe(controls);
    layer.addEventListener('scroll', positionRail, true);
    return () => {
      observer.disconnect();
      layer.removeEventListener('scroll', positionRail, true);
    };
  }, [actionLayer, isRevealed, spaceAfterFiles]);

  function start(event: PointerEvent<HTMLTableSectionElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    if (!enabled || (event.target as Element).closest(interactive)) return;

    gesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
    };
  }

  function move(event: PointerEvent<HTMLTableSectionElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;

    const distance = current.startX - event.clientX;
    const vertical = Math.abs(current.startY - event.clientY);
    if (!current.dragging) {
      if (vertical > dragThreshold && vertical >= Math.abs(distance)) {
        gesture.current = null;
        return;
      }
      if (distance < dragThreshold) return;

      current.dragging = true;
      suppressClick.current = true;
      travel.stop();
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    travel.set(Math.max(0, distance - dragThreshold));
    setAction(
      distance >= deleteThreshold ? 'delete' : distance >= dragThreshold ? 'select' : undefined,
    );
  }

  function finish(event: PointerEvent<HTMLTableSectionElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (!current.dragging) return;

    if (reducedMotion) travel.jump(0);
    else animate(travel, 0, { type: 'spring', duration: 0.25, bounce: 0 });
    setAction(undefined);
    if (!enabled || event.type !== 'pointerup') return;

    const distance = current.startX - event.clientX;
    if (distance >= deleteThreshold) onDelete();
    else if (distance >= selectThreshold) onSelect();
  }

  return (
    <>
      <motion.tbody
        ref={rowGroup}
        style={swipeStyle}
        data-swipe={enabled ? action : undefined}
        className={
          enabled
            ? 'select-none [&>tr>td]:touch-pan-y [&>tr>th]:touch-pan-y motion-safe:[&>tr>td[data-swipe-content]]:translate-x-[var(--swipe-offset)]'
            : undefined
        }
        onPointerEnter={onPointerEnter}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) finish(event);
        }}
        onPointerLeave={(event) => {
          if (!gesture.current?.dragging) finish(event);
          onPointerLeave?.(event);
        }}
        onClickCapture={(event) => {
          if (event.detail && suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
          }
        }}
      >
        {children}
      </motion.tbody>
      {isRevealed &&
        rail &&
        actionLayer.current &&
        createPortal(
          <motion.div
            aria-hidden="true"
            data-swipe-indicator={action}
            style={{ top: rail.top, height: rail.height, width: visibleRailWidth }}
            className={`pointer-events-none absolute right-0 z-10 flex items-center justify-center overflow-hidden transition-colors motion-reduce:transition-none ${
              action === 'delete'
                ? 'bg-destructive text-destructive-foreground'
                : 'bg-primary text-primary-foreground'
            }`}
          >
            {action === 'delete' ? (
              <Trash2 className="size-4 shrink-0" />
            ) : (
              <Check className="size-4 shrink-0" />
            )}
          </motion.div>,
          actionLayer.current,
        )}
    </>
  );
}
