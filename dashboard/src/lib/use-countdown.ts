import { useEffect, useState } from 'react';

/**
 * Returns remaining whole seconds until `targetTs` (epoch ms), ticking once per second.
 * Returns 0 once expired or when `targetTs` is null.
 */
export function useCountdown(targetTs: number | null | undefined): number {
  const [remaining, setRemaining] = useState<number>(() =>
    targetTs ? Math.max(0, Math.ceil((targetTs - Date.now()) / 1000)) : 0,
  );

  useEffect(() => {
    if (!targetTs) {
      setRemaining(0);
      return;
    }
    const update = () => {
      const next = Math.max(0, Math.ceil((targetTs - Date.now()) / 1000));
      setRemaining(next);
      return next;
    };
    if (update() <= 0) return;

    const timer = window.setInterval(() => {
      if (update() <= 0) {
        window.clearInterval(timer);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [targetTs]);

  return remaining;
}

/** Formats seconds into compact Indonesian clock format (`00:59`, `14:52`). */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
