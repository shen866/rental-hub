import { Card } from 'antd-mobile';
import { DownOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';

/** 收起时显示核对信息，字段保持挂载以保留输入和整份合同的校验。 */
export default function LeaseCreateSection({
  title,
  expanded,
  onToggle,
  summary,
  children,
}: {
  title: string;
  expanded: boolean;
  onToggle: () => void;
  summary: [string, string][];
  children: ReactNode;
}) {
  return (
    <Card
      className="[--adm-card-padding-inline:var(--space-16)] [--adm-card-body-padding-block:0] [--padding-left:0]
      [--padding-right:0] min-w-0 border border-solid border-line"
    >
      <h2
        id={title}
        tabIndex={-1}
        className="m-0 py-3 text-ui-section font-semibold"
      >
        {title}
      </h2>
      {!expanded && (
        <dl
          className="[--summary-column-gap:var(--space-16)] flex flex-wrap gap-y-1 gap-x-(--summary-column-gap) m-0 pb-3
          text-ui-secondary leading-ui-body [&>div]:grid [&>div]:grid-cols-[6em_minmax(0,1fr)] [&>div]:gap-x-2
          [&>div]:items-baseline [&>div]:[flex:1_0_max-content]
          [&>div]:min-w-[min(100%,max(10em,calc((100%_-_var(--summary-column-gap))_/_2)))] [&>div]:max-w-full
          [&_dt]:text-muted [&_dd]:m-0 [&_dd]:[overflow-wrap:anywhere] [&_dd]:whitespace-pre-line
          [&_dd]:tabular-nums"
        >
          {summary.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div id={title + '-fields'} hidden={!expanded}>
        <div
          className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-y-0 gap-x-3 pb-3
          [border-top:1px_solid_var(--line)] [&>*]:min-w-0 min-[360px]:grid-cols-2"
        >
          {children}
        </div>
      </div>
      <button
        type="button"
        className="flex items-center justify-center gap-1 w-full min-h-11 p-0 border-0 [border-top:1px_solid_var(--line)]
          bg-transparent text-primary cursor-pointer [font:inherit] text-ui-secondary
          [&[aria-expanded=true]_svg]:[transform:rotate(180deg)]"
        aria-label={(expanded ? '收起' : '展开') + title}
        aria-expanded={expanded}
        aria-controls={title + '-fields'}
        onClick={onToggle}
      >
        {expanded ? '收起' : '展开'}
        <DownOutline aria-hidden="true" />
      </button>
    </Card>
  );
}
