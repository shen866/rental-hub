import { useLayoutEffect, useState } from 'react';
import { colorKeys, radii, spaces, typeScale } from './catalog';

const sizes = [
  ...spaces,
  ...radii.map(([key]) => key),
  ...typeScale.map(([key]) => key),
];
export type Tokens = Record<string, string>;
/** 色值保留透明度，非 RGB 色彩空间沿用浏览器返回的 CSS 值。 */
function formatColor(value: string) {
  if (!value.startsWith('rgb')) return value;
  const channels = value.match(/[\d.]+/g) ?? [];
  return (
    '#' +
    channels
      .map((v, i) =>
        Math.round(Number(v) * (i === 3 ? 255 : 1))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()
  );
}

/** 用浏览器解析 light-dark() 和颜色别名，字号等尺寸随视口更新。 */
export function useTokens(theme: string) {
  const [tokens, setTokens] = useState<Tokens>({});
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const system = matchMedia('(prefers-color-scheme:dark)');
    function readSizes() {
      const style = getComputedStyle(root);
      return Object.fromEntries(
        sizes.map((key) => [key, style.getPropertyValue('--' + key).trim()]),
      );
    }
    function resize() {
      const next = readSizes();
      setTokens((old) => ({ ...old, ...next }));
    }
    function refresh() {
      const probe = document.createElement('span');
      probe.hidden = true;
      root.append(probe);
      const next = readSizes();
      for (const key of colorKeys) {
        probe.style.color = 'var(--' + key + ')';
        next[key] = formatColor(getComputedStyle(probe).color);
      }
      probe.remove();
      setTokens(next);
    }
    refresh();
    system.addEventListener('change', refresh);
    window.addEventListener('resize', resize);
    return () => {
      system.removeEventListener('change', refresh);
      window.removeEventListener('resize', resize);
      delete root.dataset.theme;
    };
  }, [theme]);
  return tokens;
}
