import { useRef, type TouchEvent } from "react";

// Leave screen edges to iOS navigation and horizontal controls to their own gestures.
const interactive =
  "input,textarea,select,[role=slider],[role=dialog],.more-menu,.date-popover,.track-map-wrap,.chart,.leaflet-container,.table-wrap,.code-pre";

export type SwipeActions = {
  previous?: () => void;
  next?: () => void;
};

export function indexActions(index: number, count: number, change: (next: number) => void): SwipeActions {
  return {
    previous: index > 0 ? () => change(index - 1) : undefined,
    next: index >= 0 && index < count - 1 ? () => change(index + 1) : undefined,
  };
}

export function tabActions<T extends string>(tabs: readonly T[], current: T, change: (next: T) => void): SwipeActions {
  return indexActions(tabs.indexOf(current), tabs.length, (index) => change(tabs[index]));
}

export function useSwipe(actions?: SwipeActions, minDistance?: number) {
  const start = useRef<{ x: number; y: number; time: number; id: number } | null>(null);
  function cancel() {
    start.current = null;
  }
  function onTouchStart(event: TouchEvent) {
    cancel();
    const target = event.target as Element;
    if (!actions || event.touches.length !== 1 || target.closest(interactive)) return;
    if (target.closest(".period-picker") && !event.currentTarget.closest(".period-picker")) return;
    const strip = target.closest(".card-strip,.chip-strip,.lap-grid,.chips--scroll");
    if (strip && strip.scrollWidth > strip.clientWidth + 1) return;
    const { clientX: x, clientY: y, identifier } = event.touches[0];
    if (x < 22 || x > window.innerWidth - 22) return;
    start.current = { x, y, time: event.timeStamp, id: identifier };
  }
  function onTouchMove(event: TouchEvent) {
    if (!start.current) return;
    const finger = event.touches[0];
    if (
      event.touches.length !== 1 ||
      (Math.abs(finger.clientY - start.current.y) > 14 &&
        Math.abs(finger.clientY - start.current.y) > Math.abs(finger.clientX - start.current.x))
    )
      cancel();
  }
  function onTouchEnd(event: TouchEvent) {
    const origin = start.current;
    cancel();
    const finger = event.changedTouches[0];
    if (!actions || !origin || !finger || finger.identifier !== origin.id || event.touches.length) return;
    if (event.timeStamp - origin.time > 700) return;
    const dx = finger.clientX - origin.x;
    const dy = finger.clientY - origin.y;
    const threshold = minDistance ?? Math.min(84, Math.max(48, window.innerWidth * 0.14));
    if (Math.abs(dx) < threshold || Math.abs(dx) < 1.8 * Math.abs(dy)) return;
    const action = dx < 0 ? actions.next : actions.previous;
    if (!action) return;
    event.stopPropagation();
    if (event.cancelable) event.preventDefault();
    action();
  }
  return actions ? { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: cancel } : {};
}
