"use client";

import { useEffect, useRef, type RefObject } from "react";

/** How close to a side of the board a dragged card must be, in pixels, and the fastest it then scrolls, in pixels a second. */
const EDGE = 120;
const FASTEST = 1400;
/** Browsers report a drag all the time, also when the mouse rests. Silence means it left the window. */
const SILENT_MS = 500;

/** How fast to scroll, negative to the left: the nearer the side, or past it, the faster. */
export function speedAt(x: number, left: number, right: number): number {
  const edge = Math.min(EDGE, (right - left) / 4);
  const share = (past: number) => Math.min(1, Math.max(0, past / edge));
  return FASTEST * (share(x - (right - edge)) - share(left + edge - x));
}

/** Scrolls the board sideways while a card is held near its left or right side, so every column can be reached. */
export function useEdgeScroll(board: RefObject<HTMLElement | null>): () => void {
  const stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);

  return () => {
    stop.current();
    let x: number | null = null;
    let heard = 0;
    let before = performance.now();
    let frame = 0;
    // The whole window is listened to, as a card is often dragged past the side of the board.
    const listening = new AbortController();
    const end = () => {
      cancelAnimationFrame(frame);
      listening.abort();
    };
    const step = (now: number) => {
      const element = board.current;
      if (element && x !== null && now - heard < SILENT_MS) {
        const { left, right } = element.getBoundingClientRect();
        // A slow frame doesn't turn into a jump.
        const by = (speedAt(x, left, right) * Math.min(now - before, 50)) / 1000;
        if (by !== 0) element.scrollLeft += Math.sign(by) * Math.max(1, Math.abs(by));
      }
      before = now;
      frame = requestAnimationFrame(step);
    };
    const options = { capture: true, signal: listening.signal };
    window.addEventListener("dragover", (event) => { x = event.clientX; heard = performance.now(); }, options);
    window.addEventListener("drop", end, options);
    window.addEventListener("dragend", end, options);
    frame = requestAnimationFrame(step);
    stop.current = end;
  };
}
