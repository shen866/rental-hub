import { useEffect } from 'react';

const scrollKey = (key: string) => `mobile:scroll:${key}`;

export function useScrollRestoration(key: string, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const container = document.querySelector<HTMLElement>('.app-content');
    if (!container) return;
    let saved = 0;
    try {
      saved = Number(sessionStorage.getItem(scrollKey(key)) ?? 0);
    } catch {
      saved = 0;
    }
    const frame = requestAnimationFrame(() =>
      container.scrollTo({ top: saved }),
    );
    return () => {
      cancelAnimationFrame(frame);
      try {
        sessionStorage.setItem(scrollKey(key), String(container.scrollTop));
      } catch {
        return;
      }
    };
  }, [key, ready]);
}
