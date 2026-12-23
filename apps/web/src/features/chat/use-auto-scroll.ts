'use client';

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** How close to the end still counts as reading the newest text. */
const NEAR_PX = 80;

/** Keeps the newest text in view while the reader is at the end, and leaves them alone once they scroll up. */
export function useAutoScroll(dep: unknown): {
  ref: RefObject<HTMLDivElement | null>;
  paused: boolean;
  onScroll: () => void;
  jump: () => void;
} {
  const ref = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const seen = useRef(dep);
  const [paused, setPaused] = useState(false);

  const jump = useCallback(() => {
    following.current = true;
    setPaused(false);
    const box = ref.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, []);

  const onScroll = useCallback(() => {
    const box = ref.current!;
    following.current = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_PX;
    if (following.current) setPaused(false);
  }, []);

  useLayoutEffect(() => {
    // Only a change is followed: the review should be read from its top.
    if (seen.current === dep) return;
    seen.current = dep;
    if (following.current) jump();
    else setPaused(true);
  }, [dep, jump]);

  return { ref, paused, onScroll, jump };
}
