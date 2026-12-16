import { Skeleton, Tag } from 'antd-mobile';
import { LocationOutline, RightOutline } from 'antd-mobile-icons';
import type {
  ApartmentChoiceDto,
  CardSummaryDto,
} from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import styles from './ApartmentAccessCard.module.css';

/** 摘要只展示本成员可看的指标，整卡统一进入工作台。列表统一处理统计重试。 */
export default function ApartmentAccessCard({
  choice,
  last,
  busy,
  loading,
  failed,
  summary,
  onOpen,
  restore,
}: {
  choice: ApartmentChoiceDto;
  last: boolean;
  busy: boolean;
  loading: boolean;
  failed: boolean;
  summary?: CardSummaryDto;
  onOpen: () => void;
  restore?: (node: HTMLButtonElement | null) => void;
}) {
  const metrics = [
    { name: '全部房间', value: summary?.rooms },
    { name: '空房', value: summary?.vacant },
    { name: '待退房', value: summary?.plannedCheckouts },
    { name: '待抄表', value: summary?.readingTasks },
  ].filter(({ value }) => value !== undefined);
  return (
    <article className={'card-frame ' + styles.card}>
      <button
        type="button"
        ref={restore}
        disabled={busy}
        onClick={onOpen}
        className={styles.open}
        aria-label={`进入${choice.name} · ${choice.address} · ${choice.role}的工作台`}
      >
        <span className="flex gap-3 items-center">
          <span className={styles.icon}>
            <LocationOutline aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 break-all">
            <strong className="line-clamp-2 text-ui-section">
              {choice.name}
            </strong>
            <span className="line-clamp-2 text-ui-secondary text-muted mt-1">
              {choice.address}
            </span>
          </span>
          <RightOutline className="text-muted shrink-0" aria-hidden="true" />
        </span>
        <span className="flex gap-2 items-center flex-wrap text-ui-meta text-muted">
          <Tag color="primary" fill="outline" className="brand-foreground">
            {choice.role}
          </Tag>
          {last && '上次进入'}
          <span className="ms-auto text-brand-ink">进入工作台</span>
        </span>
        {loading && <Skeleton.Title animated className="w-full" />}
        {!!metrics.length && (
          <span className={styles.metrics}>
            {metrics.map(({ name, value }) => (
              <span key={name}>
                <span>{name}</span>
                <strong>{value}</strong>
              </span>
            ))}
          </span>
        )}
        {summary?.collectibleCount !== undefined && (
          <span className={styles.payment}>
            <span>待收款 · {summary.collectibleCount} 张</span>
            <strong>{formatMoney(summary.collectibleAmount)}</strong>
          </span>
        )}
        {!loading && (!summary || !!summary.unavailable.length) && (
          <span className="text-ui-meta text-muted">
            {failed || summary ? '部分统计暂不可用' : '访问权限已变化'}
          </span>
        )}
      </button>
    </article>
  );
}
