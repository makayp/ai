import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent, type SyntheticEvent } from 'react';
import { imageGestures, type Point } from '@/lib/image-gestures';

const point = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });

export function useImageZoom() {
  const viewport = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [gestures] = useState(imageGestures);
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState<number | null>(null);
  const anchor = useRef<{ point: Point; fraction: Point } | null>(null);
  const scale = zoom ?? fit;
  const minScale = Math.min(0.1, fit);
  const canPan = scale > fit;

  const zoomAt = useCallback((value: number, center?: Point) => {
    const next = Math.min(5, Math.max(minScale, value));
    const rect = imageRef.current?.getBoundingClientRect();
    if (next === scale || !rect?.width) return;
    anchor.current = center ? {
      point: center,
      fraction: { x: (center.x - rect.left) / rect.width, y: (center.y - rect.top) / rect.height },
    } : null;
    setZoom(next);
  }, [minScale, scale]);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !natural.width) return;
    const measure = () => setFit(Math.max(0.01, Math.min(1,
      (el.clientWidth - 40) / natural.width, (el.clientHeight - 40) / natural.height)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [natural]);

  // Keep the pixel under the pointer or pinch midpoint in place when possible.
  useLayoutEffect(() => {
    const el = viewport.current;
    const rect = imageRef.current?.getBoundingClientRect();
    if (!el || !rect) return;
    if (anchor.current) {
      const { point, fraction } = anchor.current;
      el.scrollBy(rect.left + rect.width * fraction.x - point.x, rect.top + rect.height * fraction.y - point.y);
      anchor.current = null;
    } else {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    }
  }, [scale]);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      // Trackpad pinch arrives as a Ctrl-wheel event in Chromium.
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoomAt(scale * Math.exp(-event.deltaY / 200), { x: event.clientX, y: event.clientY });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [scale, zoomAt]);

  const handlers = {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (event.button !== 0 || (event.pointerType !== 'touch' && event.target !== imageRef.current)) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      gestures.down(event.pointerId, point(event), scale, event.timeStamp);
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      const action = gestures.move(event.pointerId, point(event));
      if (action?.type === 'pinch') zoomAt(action.scale, action.center);
      if (action?.type === 'pan' && canPan) event.currentTarget.scrollBy(action.x, action.y);
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      if (!gestures.up(event.pointerId, point(event), event.pointerType === 'touch', event.timeStamp)) return;
      if (canPan) setZoom(null);
      else zoomAt(Math.max(1, fit * 2), point(event));
    },
    onLostPointerCapture(event: PointerEvent<HTMLDivElement>) {
      gestures.cancel(event.pointerId);
    },
    onPointerCancel(event: PointerEvent<HTMLDivElement>) {
      gestures.cancel(event.pointerId);
    },
  };

  return {
    viewport, imageRef, handlers, width: natural.width * scale, scale, minScale, canPan,
    setZoom, changeZoom: (factor: number) => zoomAt(scale * factor),
    onLoad: ({ currentTarget }: SyntheticEvent<HTMLImageElement>) =>
      setNatural({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight }),
  };
}
