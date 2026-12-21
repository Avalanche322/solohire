"use client";

import { useEffect, useRef, useState } from "react";

/** An A4 page is 794 px wide; it's shrunk to the column, so its lines break as they do in the PDF. */
const PAGE = 794;

export function Preview({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.7);
  const [height, setHeight] = useState(1123);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setScale(Math.min(1, element.clientWidth / PAGE)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="w-full">
      <div className="overflow-hidden rounded-lg border border-border bg-white" style={{ width: PAGE * scale, height: height * scale }}>
        <iframe
          key={src} src={src} title="Preview" sandbox="allow-same-origin" tabIndex={-1} className="pointer-events-none origin-top-left border-0"
          style={{ width: PAGE, height, transform: `scale(${scale})` }}
          ref={(frame) => {
            if (!frame) return;
            const measure = () => setHeight(Math.max(1123, frame.contentDocument?.body?.offsetHeight ?? 0));
            // The page may have loaded before this code did.
            if (frame.contentDocument?.readyState === "complete") measure();
            frame.addEventListener("load", measure);
            return () => frame.removeEventListener("load", measure);
          }}
        />
      </div>
    </div>
  );
}
