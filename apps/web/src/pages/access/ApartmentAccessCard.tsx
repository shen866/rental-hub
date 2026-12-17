import { Skeleton, Tag } from 'antd-mobile';
import { LocationOutline, RightOutline } from 'antd-mobile-icons';
import type {
  ApartmentChoiceDto,
  CardSummaryDto,
} from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import styles from './ApartmentAccessCard.module.css';

/** 摘要只展示本成员可看的指标，卡头进入工作台，指标直达对应列表。 */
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
  onOpen: (path?: string) => void;
  restore?: (node: HTMLButtonElement | null) => void;
}) {
  const metrics = [
    { name: '全部房间', value: summary?.rooms, path: '/apartments' },
    { name: '空房', value: summary?.vacant, path: '/apartments?status=VACANT' },
    {
      name: '待退房',
      value: summary?.plannedCheckouts,
      path: '/leases?activity=CHECKOUT_PLANNED',
    },
    { name: '待抄表', value: summary?.readingTasks, path: '/meter-readings' },
  ].filter(({ value }) => value !== undefined);
  return (
    <article className={'card-frame ' + styles.card}>
      <button
        type="button"
        ref={restore}
        disabled={busy}
        onClick={() => onOpen()}
        className={styles.open}
        aria-label={`进入${choice.name} · ${choice.address} · ${choice.role}的工作台`}
      >
        <span className={styles.icon}>
          <LocationOutline aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 break-all">
          <span className="flex items-center gap-2">
            <strong className="line-clamp-2 text-ui-section">
              {choice.name}
            </strong>
            <Tag
              color="primary"
              fill="outline"
              className="brand-foreground shrink-0 max-w-1/2"
            >
              <span className="block truncate">{choice.role}</span>
            </Tag>
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-ui-secondary text-muted">
            <span className="line-clamp-2">{choice.address}</span>
            {last && <span className="shrink-0 text-ui-meta">· 上次进入</span>}
          </span>
        </span>
        <span className="flex items-center gap-1 text-ui-meta text-brand-ink shrink-0">
          <span className="hidden @xs:inline">进入工作台</span>
          <RightOutline aria-hidden="true" />
        </span>
      </button>
      {loading && <Skeleton.Title animated className="w-full" />}
      {!!metrics.length && (
        <div className={styles.metrics}>
          {metrics.map(({ name, value, path }) => (
            <button
              type="button"
              key={name}
              disabled={busy}
              onClick={() => onOpen(path)}
            >
              <span>{name}</span>
              <strong>
                {value?.toLocaleString('zh-CN')}
                <RightOutline aria-hidden="true" className="text-ui-meta" />
              </strong>
            </button>
          ))}
        </div>
      )}
      {summary?.collectibleCount !== undefined && (
        <button
          type="button"
          disabled={busy}
          className={styles.payment}
          onClick={() => onOpen('/bills?view=COLLECTIBLE')}
        >
          <span>
            待收款 · {summary.collectibleCount.toLocaleString('zh-CN')} 张
          </span>
          <strong>
            {formatMoney(summary.collectibleAmount)}
            <RightOutline aria-hidden="true" />
          </strong>
        </button>
      )}
      {!loading && (!summary || !!summary.unavailable.length) && (
        <span className="text-ui-meta text-muted">
          {failed || summary ? '部分统计暂不可用' : '访问权限已变化'}
        </span>
      )}
    </article>
  );
}
