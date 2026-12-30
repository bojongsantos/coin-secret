"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface TooltipProps {
  content: string;
  children: ReactNode;
}

/**
 * Lightweight accessible tooltip.
 * - Desktop (fine pointer): shows on hover and on keyboard focus.
 * - Touch (coarse pointer): toggles on tap, closes on outside tap.
 * - Positions above the trigger by default, flips below if clipped, and
 *   clamps horizontally so it never overflows the viewport.
 */
export function Tooltip({ content, children }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  const dismiss = useCallback(() => { pinned.current = false; setOpen(false); }, []);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;
    const t = trigger.getBoundingClientRect();
    const { width: tw, height: th } = tip.getBoundingClientRect();
    let top = t.top - th - 8;
    if (top < 8) top = t.bottom + 8;
    if (window.innerHeight) top = Math.max(8, Math.min(window.innerHeight - th - 8, top));
    let left = t.left + t.width / 2 - tw / 2;
    left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
    setPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place, content]);

  // Close when tapping/clicking outside (touch + desktop fallback).
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const tip = tipRef.current;
      const trigger = triggerRef.current;
      if (tip && !tip.contains(e.target as Node) && trigger && !trigger.contains(e.target as Node)) {
        dismiss();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, dismiss]);

  return (
    <span ref={triggerRef} className="relative inline-flex">
      <button
        type="button"
        aria-label={content}
        aria-expanded={open}
        className="-m-1.5 inline-flex size-8 cursor-help items-center justify-center rounded-lg text-muted hover:bg-accent-blue/10 hover:text-accent-2"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => { if (!pinned.current) setOpen(false); }}
        onClick={() => {
          pinned.current = !pinned.current;
          setOpen(pinned.current);
        }}
        onFocus={() => setOpen(true)}
        onBlur={dismiss}
      >
        {children}
      </button>
      {/* Viewport coordinates must not inherit the dashboard's CSS zoom. */}
      {open && createPortal(
        <div
          ref={tipRef}
          role="tooltip"
          className={`fixed z-[70] max-h-[calc(100dvh-1rem)] max-w-[min(18rem,calc(100vw-1rem))] overflow-y-auto whitespace-pre-line rounded-xl border border-border-strong bg-surface px-3.5 py-3 text-[13px] font-medium leading-relaxed text-foreground shadow-xl ${
            pos ? "opacity-100" : "invisible opacity-0"
          }`}
          style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0 }}
        >
          {content}
        </div>,
        document.body,
      )}
    </span>
  );
}
