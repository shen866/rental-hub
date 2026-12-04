import { Button } from 'antd-mobile';
import {
  useLeaseTerminationControllerTransferUtilityContext,
  type FinalMeterContextDto,
} from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { formatMoney } from '../../../lib/format';
import CheckoutMeterField from '../../checkouts/settlement/CheckoutMeterField';

const meters = [
  { key: 'water', type: 'WATER', name: '水费', unit: '吨' },
  { key: 'power', type: 'POWER', name: '电费', unit: '度' },
] as const;

/** 使用服务端折算的表盘起点，分别将用量和费用四舍五入到两位小数。 */
function estimateUtility(
  reading: string | undefined,
  context?: FinalMeterContextDto,
) {
  if (context?.billingStartValue == null || !reading?.trim()) return;
  const end = Number(reading);
  if (!Number.isFinite(end) || end < 0 || end < context.billingStartValue)
    return;
  const usage =
    Math.round((end - context.billingStartValue + Number.EPSILON) * 100) / 100;
  const amount =
    Math.round((usage * context.unitPrice + Number.EPSILON) * 100) / 100;
  return { usage, amount };
}

/** 交接和确认共用同一份试算明细，读数缺失时保留未知状态。 */
export default function LeaseTransferUtilities({
  leaseId,
  terminateDate,
  water,
  power,
  review = false,
}: {
  leaseId: string;
  terminateDate: string;
  water?: string;
  power?: string;
  review?: boolean;
}) {
  const { user } = useAuth();
  const canRead = hasPermission(user, 'bill:view');
  const context = useLeaseTerminationControllerTransferUtilityContext(
    leaseId,
    { terminateDate },
    { query: { enabled: canRead && !!terminateDate } },
  );
  const readings = { water, power };
  const rows = meters.map((meter) => {
    const facts = context.data?.data[meter.key];
    const reading = readings[meter.key];
    const estimate = estimateUtility(reading, facts);
    const unit = meter.unit;
    const previous =
      facts?.previousValue == null
        ? '当前租约暂无历史读数'
        : facts.previousMonth
          ? `上次读数 ${facts.previousValue} ${unit}（${facts.previousMonth}）`
          : `表计初值 ${facts.previousValue} ${unit}`;
    const detail =
      estimate && facts
        ? `本次用量 ${estimate.usage} ${unit} × ${facts.unitPrice} 元/${unit}，${meter.name} ${formatMoney(estimate.amount)}`
        : facts?.billingStartValue == null
          ? '缺少计费起点，暂无法试算'
          : reading?.trim() && Number(reading) < facts.billingStartValue
            ? '终读数低于计费起点，请核对'
            : '等待读数';
    return { ...meter, facts, reading, estimate, previous, detail };
  });
  const status = !canRead
    ? '当前账号无权查看原房水电明细'
    : context.isError
      ? '水电试算依据加载失败'
      : !context.data
        ? '正在读取水电试算依据…'
        : null;
  const [waterCost, powerCost] = rows.map((row) => row.estimate?.amount);
  return (
    <>
      {status && (
        <p className="py-2 px-4 text-muted text-ui-meta" role="status">
          {status}
          {context.isError && (
            <Button
              size="small"
              type="button"
              fill="none"
              onClick={() => void context.refetch()}
            >
              重试
            </Button>
          )}
        </p>
      )}
      {review ? (
        <section
          className="min-w-0 border border-solid border-line rounded-ui-card [overflow-wrap:anywhere] [&_header]:flex
            [&_header]:flex-wrap [&_header]:justify-between [&_header]:items-baseline [&_header]:gap-2
            [&_header]:py-3 [&_header]:px-4 [&_header]:[background:var(--brand-tint)] [&_header]:text-brand-ink
            [&_header]:[border-radius:var(--radius-card)_var(--radius-card)_0_0]
            [&_header_strong]:text-ui-metric"
          aria-label="原房水电费核对"
        >
          <header>
            <h3>原房水电合计</h3>
            <strong>
              {!status && waterCost != null && powerCost != null
                ? formatMoney(waterCost + powerCost)
                : '—'}
            </strong>
          </header>
          <dl
            className="[&_small]:text-muted [&_small]:text-ui-meta [&_small]:font-normal [&_dd]:m-0 [&_dd]:text-end m-0
            py-0 px-4 [&>div]:grid [&>div]:grid-cols-[minmax(0,1fr)_auto] [&>div]:items-baseline [&>div]:gap-2
            [&>div]:py-3 [&>div]:px-0 [&>div+div]:[border-top:1px_solid_var(--line)] [&_dd]:font-semibold
            [&_small]:block"
          >
            {rows.map((row) => (
              <div key={row.key}>
                <dt>
                  {row.name}
                  <small>
                    终读数 {row.reading || '—'} {row.unit}
                  </small>
                  {!status && (
                    <small>
                      {row.estimate && row.facts
                        ? `本次用量 ${row.estimate.usage} ${row.unit} × ${row.facts.unitPrice} 元/${row.unit}`
                        : row.detail}
                    </small>
                  )}
                </dt>
                <dd>
                  {!status && row.estimate
                    ? formatMoney(row.estimate.amount)
                    : '—'}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : (
        <div
          className="grid grid-cols-2 gap-y-0 gap-x-4 [align-items:start] [&>*]:min-w-0 [&>*]:[overflow-wrap:anywhere]
          [@container(max-width:17rem)]:grid-cols-1"
        >
          {rows.map((row) => (
            <CheckoutMeterField
              key={row.key}
              meterType={row.type}
              required
              minimum={row.facts?.billingStartValue ?? undefined}
              description={
                !status && (
                  <>
                    <div>{row.previous}</div>
                    {row.facts?.billingStartValue != null &&
                      row.facts.billingStartValue !==
                        row.facts.previousValue && (
                        <div>
                          折算计费起点 {row.facts.billingStartValue} {row.unit}
                        </div>
                      )}
                    {row.reading?.trim() && (
                      <strong aria-live="polite">{row.detail}</strong>
                    )}
                  </>
                )
              }
            />
          ))}
        </div>
      )}
    </>
  );
}
