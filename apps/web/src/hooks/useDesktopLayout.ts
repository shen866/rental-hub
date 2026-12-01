import { useSyncExternalStore } from 'react';

const desktop = window.matchMedia('(min-width: 900px)');

function subscribe(listener: () => void) {
  desktop.addEventListener('change', listener);
  return () => desktop.removeEventListener('change', listener);
}

export default function useDesktopLayout() {
  return useSyncExternalStore(subscribe, () => desktop.matches);
}
