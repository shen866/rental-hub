import { DetailSummary } from '../../components/business';

/** 展示整单金额，费用项和收款动作由调用方提供。 */
export function InvoiceSummary({
  actions,
  compact = false,
  title,
  tenant,
  period,
  tag,
  due,
  total,
  paid,
}: {
  compact?: boolean;
  actions?: React.ReactNode;
  title: string;
  tenant: string | null;
  period: string;
  tag?: React.ReactNode;
  due: string;
  total: string;
  paid: string;
}) {
  return (
    <DetailSummary
      kind="fin"
      icon="Bill"
      title={title}
      description={[tenant, period].filter(Boolean).join(' · ')}
      actions={actions}
      tag={tag}
    >
      <div className="tw:mt-4.5">
        <small>剩余应收</small>
        <strong className="tw:block tw:text-page-title">{due}</strong>
      </div>
      {!compact && (
        <div className="tw:grid tw:grid-cols-2 tw:border-t tw:border-inverse/20 tw:mt-md tw:pt-md">
          {[total, paid].map((n, i) => (
            <div key={i}>
              <small>{i ? '已收款' : '应收合计'}</small>
              <strong className="tw:block">{n}</strong>
            </div>
          ))}
        </div>
      )}
    </DetailSummary>
  );
}
