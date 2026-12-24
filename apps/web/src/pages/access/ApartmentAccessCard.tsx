import { Skeleton, SwipeAction } from 'antd-mobile';
import { PayCircleOutline, RightOutline } from 'antd-mobile-icons';
import type {
  ApartmentChoiceDto,
  CardSummaryDto,
} from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import ApartmentIllustration from './ApartmentIllustration';
import ApartmentRoleBadge from './ApartmentRoleBadge';
import styles from './ApartmentAccessCard.module.css';

/** 摘要只展示本成员可看的指标，卡头进入工作台，指标直达对应列表。 */
export default function ApartmentAccessCard({
  choice,
  view,
  saving,
  onToggleResponsibility,
  last,
  busy,
  loading,
  failed,
  summary,
  onOpen,
  restore,
}: {
  choice: ApartmentChoiceDto;
  view: 'card' | 'compact' | 'directory';
  saving: boolean;
  onToggleResponsibility: () => void;
  last: boolean;
  busy: boolean;
  loading: boolean;
  failed: boolean;
  summary?: CardSummaryDto;
  onOpen: (path?: string) => void;
  restore?: (node: HTMLButtonElement | null) => void;
}) {
  const compact = view !== 'card';
  const directory = view === 'directory';
  const metrics = [
    {
      name: '全部房间',
      expandedOnly: true,
      tone: 'text-ink',
      value: summary?.rooms,
      path: '/apartments',
    },
    {
      name: '空房',
      tone: 'text-brand-ink',
      value: summary?.vacant,
      path: '/apartments?status=VACANT',
    },
    {
      name: '待退房',
      tone: 'text-status-warning',
      value: summary?.plannedCheckouts,
      path: '/leases?activity=CHECKOUT_PLANNED',
    },
    {
      name: '待抄表',
      tone: 'text-status-warning',
      value: summary?.readingTasks,
      path: '/meter-readings',
    },
  ].filter(
    ({ value, expandedOnly }) =>
      value !== undefined && !(compact && expandedOnly),
  );
  return (
    <article
      className={
        compact
          ? 'continuous-list-row'
          : 'card-frame min-w-0 overflow-hidden bg-surface'
      }
    >
      <SwipeAction
        key={choice.pinned ? 'pinned' : 'unpinned'}
        rightActions={
          busy || saving
            ? []
            : [
                {
                  key: 'responsibility',
                  color: choice.pinned ? 'weak' : 'primary',
                  text: choice.pinned ? '取消负责运营' : '设为负责运营',
                  onClick: onToggleResponsibility,
                },
              ]
        }
      >
        <div className={styles.card} data-view={view}>
          <button
            type="button"
            ref={restore}
            disabled={busy}
            onClick={() => onOpen()}
            className={styles.open}
            aria-label={`进入${choice.name} · ${choice.address} · ${choice.role}的工作台${directory && choice.pinned ? ' · 负责运营' : ''}`}
          >
            <span className="relative flex shrink-0">
              <ApartmentIllustration />
              {directory && choice.pinned && (
                <span
                  title="负责运营"
                  className="absolute -bottom-1 inset-x-0 rounded-md bg-primary py-0.5 text-center text-ui-meta text-white"
                >
                  我负责
                </span>
              )}
            </span>
            <span className="min-w-0 flex-1 break-all">
              <span className="flex items-center gap-2">
                <strong
                  className={
                    compact
                      ? 'truncate text-ui-section'
                      : 'line-clamp-2 text-ui-section'
                  }
                >
                  {choice.name}
                </strong>
                <ApartmentRoleBadge choice={choice} />
              </span>
              <span className="mt-0.5 flex items-center gap-1 text-ui-secondary text-muted">
                <span className={compact ? 'truncate' : 'line-clamp-2'}>
                  {choice.address}
                </span>
                {last && (
                  <span className="shrink-0 text-ui-meta">· 上次进入</span>
                )}
              </span>
            </span>
            <span className="flex items-center gap-1 text-ui-meta text-brand-ink shrink-0">
              {!compact && (
                <span className="hidden @sm:inline">进入工作台</span>
              )}
              <RightOutline aria-hidden="true" />
            </span>
          </button>
          {compact &&
            summary &&
            (summary.collectibleAmount !== undefined || metrics.length > 0) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ui-meta text-muted md:text-ui-secondary md:gap-x-5">
                {metrics.map(({ name, value, tone }) => (
                  <span key={name}>
                    {name}{' '}
                    <strong className={value ? tone : 'text-muted'}>
                      {value?.toLocaleString('zh-CN')}
                    </strong>
                  </span>
                ))}
                {summary.collectibleAmount !== undefined && (
                  <span className="ml-auto whitespace-nowrap">
                    待收{' '}
                    <strong
                      className={
                        summary.collectibleCount
                          ? 'text-status-warning'
                          : 'text-muted'
                      }
                    >
                      {formatMoney(summary.collectibleAmount)}
                    </strong>
                  </span>
                )}
              </div>
            )}
          {loading && <Skeleton.Title animated className="w-full" />}
          {!compact && !!metrics.length && (
            <div className={styles.metrics}>
              {metrics.map(({ name, value, path, tone }) => (
                <button
                  type="button"
                  key={name}
                  disabled={busy}
                  onClick={() => onOpen(path)}
                >
                  <span>{name}</span>
                  <strong className={value ? tone : 'text-muted'}>
                    {value?.toLocaleString('zh-CN')}
                    <RightOutline
                      aria-hidden="true"
                      className="text-ui-meta text-muted"
                    />
                  </strong>
                </button>
              ))}
            </div>
          )}
          {!compact && summary?.collectibleCount !== undefined && (
            <button
              type="button"
              disabled={busy}
              className={styles.payment}
              data-pending={summary.collectibleCount > 0}
              onClick={() => onOpen('/bills?view=COLLECTIBLE')}
            >
              <span className="flex items-center gap-1">
                <PayCircleOutline
                  aria-hidden="true"
                  className="text-ui-section"
                />
                待收款 · {summary.collectibleCount.toLocaleString('zh-CN')} 张
              </span>
              <strong>
                {formatMoney(summary.collectibleAmount)}
                <RightOutline aria-hidden="true" />
              </strong>
            </button>
          )}
          {!directory &&
            !loading &&
            (!summary || !!summary.unavailable.length) && (
              <span className="text-ui-meta text-status-warning">
                {failed || summary ? '部分统计暂不可用' : '访问权限已变化'}
              </span>
            )}
        </div>
      </SwipeAction>
    </article>
  );
}
