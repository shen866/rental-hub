import { Button } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeaseChargesControllerSummary,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import LeaseDepositItem from './LeaseDepositItem';
import AsyncContent from '../../components/AsyncContent';
import { formatDateTime, formatMoney } from '../../lib/format';
import KeyDepositForm from './KeyDepositForm';

/** 两个操作和逐次记录构成钥匙管理，保留历史资料。 */
export default function LeaseKeysSection({
  leaseId,
  active,
  canManage,
  deposits,
}: {
  leaseId: string;
  active: boolean;
  canManage: boolean;
  deposits: LeaseDetailResponseDto['deposits'];
}) {
  const summary = useLeaseChargesControllerSummary(leaseId);
  const [mode, setMode] = useState<'issue' | 'return' | null>(null);
  const data = summary.data?.data;
  return (
    <section aria-label="钥匙" style={{ marginTop: 16 }}>
      <h3>钥匙押金</h3>
      <AsyncContent
        loading={summary.isLoading}
        error={summary.error}
        onRetry={() => void summary.refetch()}
      >
        <p className="metric-label">
          {data?.keyHolding == null
            ? '历史钥匙数量未记录'
            : `未退回 ${data.keyHolding} 把`}{' '}
          · 未退押金 {formatMoney(data?.keyDepositBalance)}
        </p>
        {active && canManage && (
          <div className="inline-actions">
            <Button
              size="small"
              color="primary"
              onClick={() => setMode('issue')}
            >
              发放
            </Button>
            <Button
              size="small"
              disabled={
                !data || (data.keyHolding === 0 && data.keyDepositBalance === 0)
              }
              onClick={() => setMode('return')}
            >
              退还
            </Button>
          </div>
        )}
        <div className="record-list">
          {deposits.map((deposit) => (
            <LeaseDepositItem
              key={deposit.id}
              deposit={deposit}
              issue={data?.keyRecords.find(
                (record) =>
                  record.depositId === deposit.id &&
                  (record.action === 'ISSUE' || record.action === 'HISTORY'),
              )}
            />
          ))}
          {(data?.keyRecords ?? [])
            .filter((record) => !record.depositId || record.action === 'RETURN')
            .map((record) => (
              <article className="record-row" key={record.id}>
                <div className="record-row-main">
                  <strong>
                    {record.action === 'ISSUE'
                      ? '发放'
                      : record.action === 'RETURN'
                        ? '退还'
                        : '历史记录'}{' '}
                    {record.quantity} 把{record.reversed ? '（已撤销）' : ''}
                  </strong>
                  <span>
                    {record.action === 'ISSUE'
                      ? '收押金'
                      : record.action === 'RETURN'
                        ? '退押金'
                        : '金额'}{' '}
                    {formatMoney(record.amount)}
                  </span>
                </div>
                <div className="record-row-description">
                  {formatDateTime(record.createdAt)}
                  {record.note ? ` · ${record.note}` : ''}
                </div>
              </article>
            ))}
        </div>
        {!data?.keyRecords.length && (
          <p className="empty-hint">暂无发放、退还记录</p>
        )}
      </AsyncContent>
      {mode && (
        <KeyDepositForm
          leaseId={leaseId}
          mode={mode}
          holding={data?.keyHolding ?? null}
          balance={data?.keyDepositBalance ?? 0}
          onClose={() => setMode(null)}
        />
      )}
    </section>
  );
}
