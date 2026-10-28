import '@testing-library/jest-dom/vitest';

Object.defineProperties(Element.prototype, {
  setPointerCapture: { writable: true, value: () => undefined },
  releasePointerCapture: { writable: true, value: () => undefined },
});

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
});
