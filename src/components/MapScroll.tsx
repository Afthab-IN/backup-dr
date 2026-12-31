import { useEffect, useRef, type ReactNode } from 'react';

/**
 * On a phone the map is wider than the screen and scrolls sideways inside this frame. Start it
 * centred on the summit, where the deepest dependencies are, rather than at the left edge.
 */
export function MapScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);
  return (
    <div className="map-scroll" ref={ref}>
      {children}
    </div>
  );
}
