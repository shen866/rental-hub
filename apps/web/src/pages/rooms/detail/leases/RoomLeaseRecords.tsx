import { Card, Tag } from 'antd-mobile';
import { FileOutline, RightOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import type { LeaseListItemResponseDto } from '@rental-hub/api-client';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import { formatDate, formatMoney } from '../../../../lib/format';
import { leaseStatusLabels } from '../../../../lib/labels';
import { mobileStatusColor } from '../../../../lib/status-color';
import cardStyles from '../../../../styles/card.module.css';
import layoutStyles from '../../../../styles/layout.module.css';
import recordStyles from '../../../../styles/record.module.css';
import statusStyles from '../../../../styles/status-tag.module.css';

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
          className={cardStyles.card}
          headerClassName={cardStyles.sectionHeading}
          title={
            <div className={layoutStyles.inlineActions}>
              <h2>当前租约合同</h2>
              <Tag
                className={statusStyles.statusTag}
                color={mobileStatusColor(current.status)}
                fill="outline"
              >
                {leaseStatusLabels[current.status] ?? current.status}
              </Tag>
            </div>
          }
          extra={
            <Link
              className={layoutStyles.detailLink}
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
          <div className={layoutStyles.detailListHeading}>
            <h2>历史租约记录</h2>
          </div>
          <div className={recordStyles.recordList}>
            {history.map((lease) => (
              <Link
                className={cardStyles.cardLink}
                key={lease.id}
                to={`/leases/${lease.id}`}
                aria-label={`查看合同 ${lease.ref}`}
              >
                <Card>
                  <div className={recordStyles.recordRowMain}>
                    <div>
                      <div className={recordStyles.recordRowTitle}>
                        {lease.tenant?.name ?? lease.ref}
                      </div>
                      <div className={recordStyles.recordRowDescription}>
                        {formatDate(lease.startDate)} 至
                        {formatDate(lease.endDate)}
                      </div>
                    </div>
                    <div className={layoutStyles.inlineActions}>
                      <Tag
                        className={statusStyles.statusTag}
                        color={mobileStatusColor(lease.status)}
                        fill="outline"
                      >
                        {leaseStatusLabels[lease.status] ?? lease.status}
                      </Tag>
                      <RightOutline aria-hidden="true" />
                    </div>
                  </div>
                  <p className={recordStyles.recordRowDescription}>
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
