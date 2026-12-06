import { Card } from 'antd-mobile';
import { DownOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import DescriptionList from '../../../../../components/DescriptionList/DescriptionList';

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
        <DescriptionList
          layout="stacked"
          mobileColumns={2}
          desktopColumns={3}
          className="gap-y-2 pb-3 [&_dd]:whitespace-pre-line"
          items={summary.map(([label, value]) => ({ label, value }))}
        />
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
