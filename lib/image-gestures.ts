export type Point = { x: number; y: number };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// One gesture per viewer. A drag or either finger of a pinch can never
// become a zoom click on release.
export function imageGestures() {
  const contacts = new Map<number, Point>();
  let start: Point | undefined;
  let startedAt = 0;
  let lastTap: { point: Point; time: number } | undefined;
  let pinch: { distance: number; scale: number; center: Point } | undefined;

  function cancel(id: number) {
    if (!contacts.delete(id)) return;
    start = lastTap = pinch = undefined;
  }

  return {
    down(id: number, point: Point, scale: number, time: number) {
      contacts.set(id, point);
      start = point;
      startedAt = time;
      if (contacts.size > 1) {
        start = lastTap = undefined;
        const [a, b] = contacts.values();
        pinch = { distance: Math.max(1, distance(a, b)), scale, center: midpoint(a, b) };
      }
    },
    move(id: number, point: Point) {
      const previous = contacts.get(id);
      if (!previous) return;
      contacts.set(id, point);
      if (pinch && contacts.size === 2) {
        const [a, b] = contacts.values();
        return { type: 'pinch' as const, center: pinch.center, scale: pinch.scale * distance(a, b) / pinch.distance };
      }
      if (contacts.size !== 1 || (start && distance(start, point) < 5)) return;
      const origin = start ?? previous;
      start = lastTap = undefined;
      return { type: 'pan' as const, x: origin.x - point.x, y: origin.y - point.y };
    },
    up(id: number, point: Point, touch: boolean, time: number) {
      if (!contacts.delete(id)) return false;
      pinch = undefined;
      const tap = start && distance(start, point) < 5 && contacts.size === 0;
      start = undefined;
      if (!tap) return false;
      if (!touch) return true;
      if (time - startedAt > 350) return false;
      if (lastTap && time - lastTap.time <= 350 && distance(lastTap.point, point) < 32) {
        lastTap = undefined;
        return true;
      }
      lastTap = { point, time };
      return false;
    },
    cancel,
  };
}
