import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface DragOffset {
  x: number;
  y: number;
}

interface UseDraggableOptions {
  storageKey?: string;
  /** Keep at least this many pixels visible inside viewport */
  margin?: number;
}

function readStoredOffset(storageKey?: string): DragOffset {
  if (!storageKey || typeof window === 'undefined') return { x: 0, y: 0 };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { x: 0, y: 0 };
    const parsed = JSON.parse(raw) as Partial<DragOffset>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore storage errors
  }
  return { x: 0, y: 0 };
}

/**
 * Reusable pointer-event drag hook (works seamlessly with mouse & mobile touch).
 * Ignores pointerdown originating inside interactive controls (button/input/select/a)
 * so taps on buttons inside the drag bar always fire immediately.
 */
export function useDraggableOffset(options: UseDraggableOptions = {}) {
  const { storageKey, margin = 6 } = options;
  const [offset, setOffset] = useState<DragOffset>(() => readStoredOffset(storageKey));
  const [isDragging, setIsDragging] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    baseLeft: number;
    baseTop: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(offset));
    } catch {
      // ignore storage errors
    }
  }, [offset, storageKey]);

  const clampToViewport = useCallback(
    (nextX: number, nextY: number, baseLeft: number, baseTop: number, width: number, height: number): DragOffset => {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
      const minX = margin - baseLeft;
      const maxX = Math.max(minX, vw - margin - Math.min(width, vw - margin * 2) - baseLeft);
      const minY = margin - baseTop;
      const maxY = Math.max(minY, vh - margin - Math.min(height, vh - margin * 2) - baseTop);
      return {
        x: Math.round(Math.max(minX, Math.min(maxX, nextX))),
        y: Math.round(Math.max(minY, Math.min(maxY, nextY))),
      };
    },
    [margin]
  );

  // Re-clamp safely on mount and window resize so panels never disappear off-screen
  useEffect(() => {
    const clampNow = () => {
      const el = panelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      setOffset((prev) => {
        const baseLeft = rect.left - prev.x;
        const baseTop = rect.top - prev.y;
        const clamped = clampToViewport(prev.x, prev.y, baseLeft, baseTop, rect.width, rect.height);
        return clamped.x === prev.x && clamped.y === prev.y ? prev : clamped;
      });
    };
    const raf = window.requestAnimationFrame(clampNow);
    window.addEventListener('resize', clampNow);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', clampNow);
    };
  }, [clampToViewport]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, input, textarea, select, a, [data-no-drag="true"]')) {
        return;
      }
      const el = panelRef.current;
      const rect = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: 220, height: 60 };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: offset.x,
        origY: offset.y,
        baseLeft: rect.left - offset.x,
        baseTop: rect.top - offset.y,
        width: rect.width,
        height: rect.height,
      };
      setIsDragging(true);
    },
    [offset.x, offset.y]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      setOffset(clampToViewport(d.origX + dx, d.origY + dy, d.baseLeft, d.baseTop, d.width, d.height));
    },
    [clampToViewport]
  );

  const onPointerEnd = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragRef.current = null;
    setIsDragging(false);
  }, []);

  const reset = useCallback(() => {
    setOffset({ x: 0, y: 0 });
  }, []);

  return {
    offset,
    isDragging,
    hasMoved: offset.x !== 0 || offset.y !== 0,
    panelRef,
    reset,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    },
  };
}
