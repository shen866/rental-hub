import type { ReactNode } from 'react';
import { Button, Card, Tag } from 'antd-mobile';
import type { BatchReviewDto } from '@rental-hub/api-client';
import { formatMoney } from '../../../../lib/format';

/** 分开核对本次迁入的房间、已有公寓额度、历史收付与押金，保留各表问题入口。 */
export default function TakeoverReview({
  review,
  extraRooms,
  canCreateProfile,
  onViewApartment,
  children,
}: {
  review: NonNullable<BatchReviewDto['review']>;
  extraRooms: number;
  canCreateProfile: boolean;
  onViewApartment?: (id: string) => void;
  children: ReactNode;
}) {
  const { matchedApartmentId, currentRooms, roomLimit, newRooms } = review;
  const counts = [
    ['台账房间', review.roomCount, '间'],
    ['租约', review.leaseCount, '份'],
    ['空房', review.vacantRooms, '间'],
  ] as const;
  const groups: { title: string; rows: [string, number, string][] }[] = [
    {
      title: '历史收付',
      rows: [
        ['历史实收', review.received, 'text-income'],
        ['历史实付', review.paid, 'text-expense'],
      ],
    },
    {
      title: '押金核对',
      rows: [
        ['租客押金实收', review.tenantDeposits, 'text-ink'],
        ['付房东押金余额', review.landlordDeposit, 'text-ink'],
      ],
    },
  ];
  return (
    <Card
      className="card-frame bg-surface"
      headerClassName="section-heading"
      title={<h2>接管核对</h2>}
      extra={
        <Tag
          fill="outline"
          color={matchedApartmentId || canCreateProfile ? 'primary' : 'warning'}
        >
          {matchedApartmentId
            ? '复用公寓'
            : canCreateProfile
              ? '将建立公寓档案'
              : '请核对公寓台账'}
        </Tag>
      }
    >
      <div className="grid gap-4 tabular-nums">
        {matchedApartmentId && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-[1_1_8rem] break-all">
              <strong className="text-ui-section">
                {review.matchedApartmentName || '已有公寓'}
              </strong>
              {review.matchedAddress && (
                <p className="supporting-text">{review.matchedAddress}</p>
              )}
            </div>
            {onViewApartment && (
              <Button
                size="small"
                onClick={() => onViewApartment(matchedApartmentId)}
              >
                查看已有公寓
              </Button>
            )}
          </div>
        )}
        <dl className="m-0 grid grid-cols-3 rounded-lg bg-surface-info py-3 text-center">
          {counts.map(([label, value, unit]) => (
            <div key={label} className="min-w-0 px-1">
              <dt className="text-ui-meta text-muted">{label}</dt>
              <dd className="m-0 mt-1 text-brand-ink break-all">
                <strong className="text-ui-page">
                  {value.toLocaleString('zh-CN')}
                </strong>{' '}
                {unit}
              </dd>
            </div>
          ))}
        </dl>
        <div
          className={`grid items-start gap-4 md:grid-cols-2 md:gap-6 ${newRooms != null ? 'lg:grid-cols-3' : ''}`}
        >
          {newRooms != null && (
            <div className="grid gap-2 text-ui-secondary md:col-span-2 lg:col-span-1 lg:border-0 lg:border-t lg:border-solid lg:border-line lg:pt-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 lg:grid">
                <h3>房间匹配</h3>
                <span>
                  匹配 {review.roomCount - newRooms} 间 · 新增{' '}
                  <strong className="text-brand-ink">{newRooms} 间</strong>
                </span>
              </div>
              {currentRooms != null && (
                <div className="flex flex-wrap justify-between gap-2 text-muted">
                  <span>当前已用 {currentRooms} 间</span>
                  {roomLimit != null && (
                    <span>
                      房间上限 {roomLimit === -1 ? '不限' : roomLimit + ' 间'}
                    </span>
                  )}
                </div>
              )}
              {extraRooms > 0 && (
                <p className="rounded-lg bg-(--surface-warning) p-3 text-status-warning">
                  超出上限 {extraRooms} 间，请先调整额度或减少新增房间。
                </p>
              )}
            </div>
          )}

          {groups.map(({ title, rows }) => (
            <section
              key={title}
              className="min-w-0 border-0 border-t border-solid border-line pt-3"
            >
              <h3>{title}</h3>
              <dl className="m-0 mt-2 grid gap-2">
                {rows.map(([label, amount, color]) => (
                  <div
                    key={label}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"
                  >
                    <dt className="supporting-text">{label}</dt>
                    <dd
                      className={`m-0 ms-auto whitespace-nowrap font-semibold ${color}`}
                    >
                      {formatMoney(amount)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 empty:hidden">{children}</div>
      </div>
    </Card>
  );
}
