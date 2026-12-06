import { useState } from 'react';
import type {
  MigrationContractReviewDto,
  MigrationSheetKey,
} from '@rental-hub/api-client';
import ActionCard from '../../../../components/ActionCard';
import ResponsivePopup from '../../../../components/ResponsivePopup/ResponsivePopup';
import { formatMoney } from '../../../../lib/format';

type Detail = { label: string; value: string; wide?: boolean };

/** 每张台账优先展示核对该条记录所需的身份、日期及金额。 */
function summarize(sheet: MigrationSheetKey, values: Record<string, unknown>) {
  function text(field: string) {
    const value = values[field];
    return typeof value === 'string' || typeof value === 'number'
      ? String(value).trim()
      : '';
  }
  function money(field: string) {
    const value = text(field);
    return value && Number.isFinite(Number(value))
      ? formatMoney(Number(value))
      : value;
  }
  const room = text('roomNo') && `${text('roomNo')} 房`;
  const term = [text('startDate'), text('endDate')]
    .filter(Boolean)
    .join(' 至 ');
  let title: string;
  let details: Detail[];
  switch (sheet) {
    case 'apartments':
      title = text('apartmentName') || '公寓';
      details = [
        { label: '地址', value: text('address'), wide: true },
        { label: '房东', value: text('landlordName') },
        { label: '联系电话', value: text('landlordPhone') },
        { label: '实际接管日', value: text('takenOverOn') || '确认迁入日' },
        {
          label: '账单已结清月份',
          value: text('settledThroughMonth') || '按迁入日接续',
        },
        { label: '约定押金', value: money('depositAmount') },
        {
          label: '押金实付',
          value: money('depositPaidAmount') || money('depositAmount'),
        },
        { label: '合同期限', value: term, wide: true },
      ];
      break;
    case 'rooms':
      title = room || '出租单元';
      details = [
        { label: '当前房态', value: text('status') },
        { label: '空置开始日', value: text('vacantSince') },
        {
          label: '户型',
          value: [
            ['bedroomCount', '室'],
            ['livingRoomCount', '厅'],
            ['bathroomCount', '卫'],
          ]
            .filter(([field]) => text(field))
            .map(([field, unit]) => text(field) + unit)
            .join(' '),
        },
      ];
      break;
    case 'leases':
      title = [room, text('tenantName')].filter(Boolean).join(' · ') || '租约';
      details = [
        { label: '租金', value: money('rentAmount') },
        { label: '付款周期', value: text('rentCycle') },
        { label: '约定房屋押金', value: money('depositAmount') },
        {
          label: '房屋押金实收',
          value: money('depositPaidAmount') || money('depositAmount'),
        },
        { label: '租约期限', value: term, wide: true },
        { label: '账单已结清月份', value: text('settledThroughMonth') },
      ];
      for (const [field, label] of [
        ['monthlyManagementFee', '管理费'],
        ['monthlySanitationFee', '卫生费'],
        ['monthlyNetworkFee', '网费'],
      ]) {
        if (text(field)) details.push({ label, value: money(field) + ' / 月' });
      }
      if (Array.isArray(values.monthlyFees)) {
        for (const fee of values.monthlyFees as {
          name: string;
          amount: number;
        }[]) {
          details.push({
            label: fee.name,
            value: `${formatMoney(fee.amount)} / 月`,
          });
        }
      }
      break;
    case 'openingBills':
      title =
        [text('direction'), text('billType'), room]
          .filter(Boolean)
          .join(' · ') || '账单';
      details = [
        { label: '账单金额', value: money('amount') },
        {
          label: '已结清金额',
          value: money('settledAmount') || formatMoney(0),
        },
        { label: '费用账期', value: text('period') },
        { label: '付款截止日', value: text('dueDate') },
      ];
  }
  return { title, details: details.filter(({ value }) => value) };
}

/** 行号用于在 Excel 中定位，校验消息与编辑入口始终跟随对应记录。 */
export default function MigrationRecord({
  sheet,
  values,
  review,
  rowNumber,
  errors,
  warnings,
  onEdit,
  onDelete,
  deleting,
  compact,
}: {
  sheet: MigrationSheetKey;
  values: Record<string, unknown>;
  review?: MigrationContractReviewDto;
  rowNumber: number;
  errors: string[];
  warnings: string[];
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
  compact: boolean;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const { title, details } = summarize(sheet, values);
  if (review) {
    details.push(
      { label: '下一账期起算日', value: review.nextCycle ?? '待核对' },
      {
        label: sheet === 'leases' ? '历史实收' : '历史实付',
        value: formatMoney(review.settledAmount),
      },
    );
  }
  const content = (
    <>
      <header
        className="flex items-center gap-2 [&_h3]:flex-1 [&_h3]:min-w-0 [&_h3]:m-0 [&_h3]:[overflow-wrap:anywhere]
        [&_small]:whitespace-nowrap [&_small]:text-muted"
      >
        <h3>{title}</h3>
        <small>第 {rowNumber} 行</small>
      </header>
      {details.length > 0 && (
        <dl
          className={
            compact
              ? 'flex flex-wrap gap-y-1 gap-x-4 [margin:var(--space-4)_0_0] text-ui-meta leading-ui-body [&_div]:flex [&_div]:gap-1 [&_div]:min-w-0 [&_dt]:text-muted [&_dd]:m-0 [&_dd]:[overflow-wrap:anywhere]'
              : 'grid grid-cols-2 gap-y-2 gap-x-4 [border-top:1px_solid_var(--line)] [margin:var(--space-8)_0_0] pt-3 [&_dt]:text-muted [&_dt]:text-ui-meta [&_dd]:[margin:var(--space-2)_0_0] [&_dd]:text-ui-secondary [&_dd]:leading-ui-body [&_dd]:[overflow-wrap:anywhere]'
          }
        >
          {details.map(({ label, value, wide }) => (
            <div className={wide ? 'col-span-full' : undefined} key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {errors.map((message) => (
        <p
          className="[margin:var(--space-8)_0_0] [overflow-wrap:anywhere] [color:var(--adm-color-danger)]"
          key={message}
        >
          校验失败 · {message}
        </p>
      ))}
      {warnings.map((message) => (
        <p
          className="[margin:var(--space-8)_0_0] [overflow-wrap:anywhere] text-muted"
          key={message}
        >
          提示 · {message}
        </p>
      ))}
    </>
  );
  return (
    <>
      <ActionCard
        className={
          compact
            ? undefined
            : 'min-w-0 rounded-ui-card overflow-hidden border border-solid border-line'
        }
        aria-label={`第 ${rowNumber} 行 ${title}的操作`}
        onView={() => setShowDetails(true)}
        actions={[
          { key: 'edit', text: '编辑', onClick: onEdit },
          {
            key: 'delete',
            text: deleting ? '删除中' : '删除',
            danger: true,
            disabled: deleting,
            onClick: onDelete,
          },
        ]}
      >
        <article className={compact ? 'py-3' : undefined}>{content}</article>
      </ActionCard>
      <ResponsivePopup
        detail
        formLayout
        label="迁入记录详情"
        visible={showDetails}
        onClose={() => setShowDetails(false)}
      >
        {content}
      </ResponsivePopup>
    </>
  );
}
