import { useState, useEffect } from 'react';
import { tones } from '../ui/Controls';
export const colors = [
  ['p-green-500', 'occupied-fg', 'matrix-rent'],
  ['gray', 'blue', 'green', 'amber', 'red', 'purple', 'teal', 'indigo'],
  ['brand', 'assistant', 'dashboard', 'page', 'surface', 'divider'],
  ['text', 'secondary', 'placeholder', 'disabled', 'inverse', 'accent'],
  ['brand', 'hover', 'pressed', 'selected', 'focus', 'track'],
  ['apt', 'unit', 'prospect', 'lease', 'fin', 'team'],
  tones.slice(0, 5),
  tones.slice(5, 11),
  tones.slice(11),
  [
    'series-1',
    'series-2',
    'series-3',
    'series-4',
    'series-5',
    'series-6',
    'scale-1',
    'scale-2',
    'scale-3',
    'scale-4',
    'scale-5',
  ],
  ['mask', 'drop', 'banner'],
  [
    'button-fill',
    'button-hover',
    'button-down',
    'input-focus',
    'input-error',
    'pill-unread',
    'card-surface',
    'toast-surface',
    'dialog-mask',
    'flow-in',
    'flow-out',
    'bill-open',
  ],
];
/** 以浏览器实际解析值展示色板。 */
export function Palette({ id }: { id: number }) {
  const [key, show] = useState('');
  const [value, read] = useState('');
  useEffect(() => {
    if (!key) return;
    function update() {
      const styles = getComputedStyle(document.documentElement);
      const source = styles.getPropertyValue('--' + key);
      read('--' + key + ' · ' + source);
    }
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    const query = matchMedia('(prefers-color-scheme:dark)');
    query.addEventListener('change', update);
    return () => {
      observer.disconnect();
      query.removeEventListener('change', update);
    };
  }, [key]);
  const rows = colors[id].map((key) =>
    id === 1
      ? [0, 50, 100, 200, 300, 400, 500, 600, 800, 900].map(
          (stop) => 'p-' + key + '-' + stop,
        )
      : id >= 6 && id <= 8
        ? ['fg', 'solid', 'bg', 'border', 'on'].map((v) => key + '-' + v)
        : [key],
  );
  return (
    <div className="stage">
      {id === 1 && (
        <div className="ramp">
          <small>色阶</small>
          {[0, 50, 100, 200, 300, 400, 500, 600, 800, 900].map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
      )}
      {rows.map((row, i) => (
        <div key={row[0]} className="ramp">
          <small>{colors[id][i]}</small>
          {row.map((k) => (
            <button
              type="button"
              key={k}
              title={'--' + k}
              aria-label={'--' + k}
              aria-pressed={key === k}
              style={{ background: 'var(--' + k + ')' }}
              onClick={() => show(k)}
            />
          ))}
        </div>
      ))}
      {id === 9 && (
        <div className="moneyBars">
          <b>收入</b>
          <i style={{ width: '86%', background: 'var(--chart-in)' }} />
          <small>¥8,600</small>
          <b>支出</b>
          <i style={{ width: '57%', background: 'var(--chart-out)' }} />
          <small>¥5,700</small>
        </div>
      )}
      <output>{value || '点击色块查看变量和色值'}</output>
    </div>
  );
}
