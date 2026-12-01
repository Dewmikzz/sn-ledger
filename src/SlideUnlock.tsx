import { useRef, useState, type PointerEvent } from 'react';
import { ArrowRight } from 'lucide-react';

export function SlideUnlock({ checking, disabled }: { checking: boolean; disabled: boolean }) {
  const handle = useRef<HTMLSpanElement>(null);
  const gesture = useRef<{ id: number; start: number; distance: number } | null>(null);
  const skipClick = useRef(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || !handle.current) return;
    skipClick.current = false;
    const distance = event.currentTarget.clientWidth - handle.current.offsetWidth - 10;
    if (distance <= 0) return;
    gesture.current = { id: event.pointerId, start: event.clientX, distance };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function reset() {
    gesture.current = null;
    setOffset(0);
    setDragging(false);
  }

  return <button
    type="button"
    className="lock-slide"
    disabled={checking || disabled}
    data-dragging={dragging}
    onPointerDown={start}
    onPointerMove={event => {
      const active = gesture.current;
      if (!active || active.id !== event.pointerId) return;
      setOffset(Math.min(active.distance, Math.max(0, event.clientX - active.start)));
    }}
    onPointerUp={event => {
      const active = gesture.current;
      if (!active || active.id !== event.pointerId) return;
      const moved = event.clientX - active.start;
      skipClick.current = Math.abs(moved) > 7;
      reset();
      if (moved >= active.distance * .8) event.currentTarget.form?.requestSubmit();
    }}
    onPointerCancel={reset}
    onLostPointerCapture={reset}
    onClick={event => {
      if (event.detail === 0 || !skipClick.current) event.currentTarget.form?.requestSubmit();
    }}
  >
    <span className="lock-slide-thumb" aria-hidden="true" ref={handle} style={{ transform: `translateX(${offset}px)` }}>
      <ArrowRight size={21}/>
    </span>
    <span>{checking ? 'Verifying…' : 'Slide to unlock'}</span>
  </button>;
}
