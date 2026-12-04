import { Button, Card } from 'antd-mobile';
import { DeleteOutline, EditSOutline } from 'antd-mobile-icons';
import type { MigrationSheetKey } from '@rental-hub/api-client';
import RecordActions from '../../../../components/RecordActions/RecordActions';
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
        { label: '租约期限', value: term, wide: true },
        { label: '已出账至月份', value: text('billedThroughMonth') },
      ];
      break;
    case 'openingBills':
      title =
        [text('direction'), text('billType'), room]
          .filter(Boolean)
          .join(' · ') || '账单';
      details = [
        { label: '账单金额', value: money('amount') },
        {
          label: '已核销金额',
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
  rowNumber: number;
  errors: string[];
  warnings: string[];
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
  compact: boolean;
}) {
  const { title, details } = summarize(sheet, values);
  const content = (
    <>
      <header
        className="flex items-center gap-2 [&_h3]:flex-1 [&_h3]:min-w-0 [&_h3]:m-0 [&_h3]:[overflow-wrap:anywhere]
        [&_small]:whitespace-nowrap [&_small]:text-muted"
      >
        <h3>{title}</h3>
        <small>第 {rowNumber} 行</small>
        {!compact && (
          <>
            <Button
              onClick={onEdit}
              aria-label={`编辑第 ${rowNumber} 行`}
              size="small"
              fill="none"
              color="primary"
            >
              <EditSOutline />
            </Button>
            <Button
              color="danger"
              disabled={deleting}
              onClick={onDelete}
              aria-label={`删除第 ${rowNumber} 行`}
              size="small"
              fill="none"
            >
              <DeleteOutline />
            </Button>
          </>
        )}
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
  if (!compact)
    return (
      <Card className="min-w-0 rounded-ui-card overflow-hidden border border-solid border-line">
        {content}
      </Card>
    );
  return (
    <RecordActions
      className="[&+&]:[border-top:1px_solid_var(--line)]"
      rightActions={[
        { key: 'edit', text: '编辑', color: 'primary', onClick: onEdit },
        {
          key: 'delete',
          text: deleting ? '删除中' : '删除',
          color: 'danger',
          onClick: onDelete,
        },
      ]}
    >
      <article className="py-3 px-4">{content}</article>
    </RecordActions>
  );
}
