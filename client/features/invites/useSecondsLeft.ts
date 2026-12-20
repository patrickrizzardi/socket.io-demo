import { useEffect, useState } from 'react';

const TICK_MS = 250;

export const useSecondsLeft = (expiresAt: number): number => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  return Math.max(0, Math.ceil((expiresAt - now) / 1000));
};
