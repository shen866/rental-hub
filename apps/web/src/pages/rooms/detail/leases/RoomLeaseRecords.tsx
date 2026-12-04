import { Card, Tag } from 'antd-mobile';
import { FileOutline, RightOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import type { LeaseListItemResponseDto } from '@rental-hub/api-client';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import { formatDate, formatMoney } from '../../../../lib/format';
import { leaseStatusLabels } from '../../../../lib/labels';
import { mobileStatusColor } from '../../../../lib/status-color';

/** 先展示当前合同，再列出该房间的历史租约及合同详情入口。 */
export default function RoomLeaseRecords({
  current,
  history,
}: {
  current?: LeaseListItemResponseDto;
  history: LeaseListItemResponseDto[];
}) {
  return (
    <>
      {current && (
        <Card
          className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
          headerClassName="section-heading"
          title={
            <div className="flex flex-wrap items-center gap-2">
              <h2>当前租约合同</h2>
              <Tag
                className="status-tag"
                color={mobileStatusColor(current.status)}
                fill="outline"
              >
                {leaseStatusLabels[current.status] ?? current.status}
              </Tag>
            </div>
          }
          extra={
            <Link
              className="inline-flex items-center gap-1 min-h-11 text-primary"
              to={`/leases/${current.id}`}
            >
              <FileOutline aria-hidden="true" />
              查看合同详情
            </Link>
          }
        >
          <DescriptionList
            items={[
              { label: '租客', value: current.tenant?.name ?? '—' },
              { label: '合同编号', value: current.ref },
              {
                label: '租期',
                value: `${formatDate(current.startDate)} 至 ${formatDate(current.endDate)}`,
              },
              {
                label: '每期租金',
                value: formatMoney(current.rentAmount),
              },
              {
                label: '附加费（每期）',
                value: formatMoney(
                  current.fees.reduce((sum, fee) => sum + fee.amount, 0),
                ),
              },
              {
                label: '合同房租押金',
                value: formatMoney(current.depositAmount),
              },
            ]}
          />
        </Card>
      )}
      {history.length > 0 && (
        <section>
          <div className="detail-list-heading">
            <h2>历史租约记录</h2>
          </div>
          <div className="flex flex-col gap-0">
            {history.map((lease) => (
              <Link
                className="block rounded-ui-card cursor-pointer
                  focus-visible:[outline:2px_solid_var(--adm-color-primary)] focus-visible:[outline-offset:2px]
                  text-inherit no-underline"
                key={lease.id}
                to={`/leases/${lease.id}`}
                aria-label={`查看合同 ${lease.ref}`}
              >
                <Card>
                  <div className="flex items-start justify-between gap-3 [&>:first-child]:min-w-0">
                    <div>
                      <div className="text-ui-body leading-ui-body font-semibold">
                        {lease.tenant?.name ?? lease.ref}
                      </div>
                      <div className="text-muted text-ui-meta leading-ui-body mt-1">
                        {formatDate(lease.startDate)} 至
                        {formatDate(lease.endDate)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag
                        className="status-tag"
                        color={mobileStatusColor(lease.status)}
                        fill="outline"
                      >
                        {leaseStatusLabels[lease.status] ?? lease.status}
                      </Tag>
                      <RightOutline aria-hidden="true" />
                    </div>
                  </div>
                  <p className="text-muted text-ui-meta leading-ui-body mt-1">
                    每期租金 {formatMoney(lease.rentAmount)} · 附加费
                    {formatMoney(
                      lease.fees.reduce((sum, fee) => sum + fee.amount, 0),
                    )}
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
