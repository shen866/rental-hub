import type { KeyboardEvent } from 'react';
import styles from './ApartmentSwitcher.module.css';

const directories = [
  { key: 'all', label: '全部公寓' },
  { key: 'created', label: '我创建的' },
  { key: 'joined', label: '我加入的' },
] as const;
const views = ['managed', ...directories.map(({ key }) => key)] as const;

export type ApartmentView = (typeof views)[number];

/** 运营入口和查找分类在视觉上分组，共用一套键盘导航和选中状态。 */
export default function ApartmentSwitcher({
  value,
  counts,
  onChange,
}: {
  value: ApartmentView;
  counts: Record<ApartmentView, number>;
  onChange: (value: ApartmentView) => void;
}) {
  const index = views.indexOf(value);
  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const next = new Map([
      ['ArrowLeft', (index + views.length - 1) % views.length],
      ['ArrowRight', (index + 1) % views.length],
      ['Home', 0],
      ['End', views.length - 1],
    ]).get(event.key);
    if (next === undefined) return;
    event.preventDefault();
    event.currentTarget.querySelectorAll('button')[next].focus();
    onChange(views[next]);
  }
  function option(key: ApartmentView) {
    return {
      type: 'button',
      role: 'radio',
      'aria-checked': key === value,
      tabIndex: key === value ? 0 : -1,
      onClick: () => onChange(key),
    } as const;
  }
  return (
    <div
      className={styles.rail}
      role="radiogroup"
      aria-label="公寓范围"
      onKeyDown={handleKey}
    >
      <button {...option('managed')} className={styles.managed}>
        <span className="flex items-center gap-1">
          <svg
            aria-hidden="true"
            className="size-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <path d="M7 15v-3m5 3V8m5 7v-5" />
          </svg>
          <strong>{counts.managed.toLocaleString('zh-CN')}</strong>
        </span>
        负责运营
      </button>
      <div className={styles.directory}>
        {directories.map(({ key, label }) => (
          <button key={key} {...option(key)}>
            <strong>{counts[key].toLocaleString('zh-CN')}</strong>
            {label}
          </button>
        ))}
        <span
          aria-hidden="true"
          className={styles.marker}
          style={{
            transform: 'translateX(' + Math.max(0, index - 1) * 100 + '%)',
            opacity: index === 0 ? 0 : 1,
          }}
        />
      </div>
    </div>
  );
}
