import { Button, Card } from 'antd-mobile';
import { DeleteOutline, EditSOutline } from 'antd-mobile-icons';
import type { MigrationSheetKey } from '@rental-hub/api-client';
import RecordActions from '../../components/RecordActions';
import { formatMoney } from '../../lib/format';
import iconStyles from '../../styles/icon-button.module.css';
import styles from './MigrationRecord.module.css';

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
      <header className={styles.header}>
        <h3>{title}</h3>
        <small>第 {rowNumber} 行</small>
        {!compact && (
          <>
            <Button
              onClick={onEdit}
              aria-label={`编辑第 ${rowNumber} 行`}
              className={iconStyles.iconActionButton}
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
              className={iconStyles.iconActionButton}
              size="small"
              fill="none"
            >
              <DeleteOutline />
            </Button>
          </>
        )}
      </header>
      {details.length > 0 && (
        <dl className={compact ? styles.inlineDetails : styles.details}>
          {details.map(({ label, value, wide }) => (
            <div className={wide ? styles.wide : undefined} key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {errors.map((message) => (
        <p className={styles.error} key={message}>
          校验失败 · {message}
        </p>
      ))}
      {warnings.map((message) => (
        <p className={styles.warning} key={message}>
          提示 · {message}
        </p>
      ))}
    </>
  );
  if (!compact) return <Card className={styles.card}>{content}</Card>;
  return (
    <RecordActions
      className={styles.listItem}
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
      <article className={styles.row}>{content}</article>
    </RecordActions>
  );
}
