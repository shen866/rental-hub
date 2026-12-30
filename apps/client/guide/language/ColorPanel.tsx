import { useState } from 'react';
import { stops, type Sample } from './catalog';
import type { Tokens } from './useTokens';

type Panel = Extract<Sample, { rows: unknown }>;

/** 每组色板独立保存选中的变量，切换主题时保留选择并更新读数。 */
export function ColorPanel({
  sample,
  tokens,
}: {
  sample: Panel;
  tokens: Tokens;
}) {
  const [selected, select] = useState('');
  const roles = sample.kind === 'roles';
  const rowClass = roles ? 'roleRow' : 'colorStrip';
  const labels: (string | number)[] = roles
    ? ['前景', '实色', '浅底', '边框', '反白']
    : stops;
  const describe = (key: string) => '--' + key + ' · ' + (tokens[key] ?? '');
  return (
    <>
      <div className="stage colorPanel">
        {sample.kind !== 'charts' && (
          <div className={rowClass}>
            <b>{roles ? '用途' : ''}</b>
            {labels.map((label) => (
              <small key={label}>{label}</small>
            ))}
          </div>
        )}
        {sample.rows.map(({ label, keys }) => (
          <div className={rowClass} key={label}>
            <b>{label}</b>
            {keys.map((key, i) => {
              const ink = roles && (i === 0 || i === 4);
              const background = ink ? keys[i === 0 ? 2 : 1] : key;
              return (
                <button
                  type="button"
                  key={key}
                  data-swatch={key}
                  title={describe(key)}
                  aria-label={describe(key)}
                  aria-pressed={selected === key}
                  onClick={() => select(key)}
                  style={{
                    background: 'var(--' + background + ')',
                    color: 'var(--' + key + ')',
                  }}
                >
                  {ink ? 'Aa' : ''}
                </button>
              );
            })}
          </div>
        ))}
        {sample.kind === 'charts' && (
          <div className="moneyBars">
            <b>收入</b>
            <i style={{ width: '86%', background: 'var(--chart-in)' }} />
            <small>¥8,600</small>
            <b>支出</b>
            <i style={{ width: '57%', background: 'var(--chart-out)' }} />
            <small>¥5,700</small>
          </div>
        )}
        <output aria-live="polite">
          {selected ? describe(selected) : '点击色块查看变量和色值'}
        </output>
      </div>
      {roles && (
        <div className="lineup">
          {sample.rows.map(({ label, keys }) => (
            <span
              key={label}
              className="tag"
              style={{
                color: 'var(--' + keys[0] + ')',
                background: 'var(--' + keys[2] + ')',
              }}
            >
              {label}
            </span>
          ))}
        </div>
      )}
    </>
  );
}
