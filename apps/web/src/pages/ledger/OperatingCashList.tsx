import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { downloadFile } from '../../lib/download-file';
import { Button, List, Toast, InfiniteScroll } from 'antd-mobile';
import {
  getLedgerControllerExportCashUrl,
  ledgerControllerCash,
  getLedgerControllerCashQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import useCardList from '../../hooks/useCardList';
import { formatMoney } from '../../lib/format';

/** 与经营概览同月，保留退款和冲正的方向，不提供原始凭证入口。 */
export default function OperatingCashList({ period }: { period: string }) {
  const { user, apartment } = useAuth();
  const [exporting, setExporting] = useState(false);
  const canExport = hasPermission(user, 'data:export');
  /** 导出完整月份，不受当前已加载的页数影响。 */
  async function exportMonth() {
    setExporting(true);
    try {
      await downloadFile(
        getLedgerControllerExportCashUrl({ period }),
        (apartment
          ? (
              apartment.name.slice(0, 25) +
              '-' +
              apartment.apartmentId.slice(0, 8)
            ).replace(/[\\/:*?"<>|]/g, '_') + '-'
          : '') +
          '经营流水-' +
          period +
          '.csv',
      );
    } catch (error) {
      Toast.show({
        icon: 'fail',
        content: error instanceof Error ? error.message : '导出失败，请重试',
      });
    } finally {
      setExporting(false);
    }
  }
  const query = useCardList(
    ledgerControllerCash,
    getLedgerControllerCashQueryKey,
    { period, pageSize: 20 },
  );
  const rows = query.data?.data.items ?? [];
  return (
    <section>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2>经营流水</h2>
        {canExport && (
          <Button
            size="small"
            loading={exporting}
            disabled={!rows.length}
            onClick={exportMonth}
          >
            导出本月流水
          </Button>
        )}
      </div>
      <p className="supporting-text">
        按发生日期列示，不含押金。负数表示退款或冲正。
      </p>
      <AsyncContent
        loading={query.isLoading}
        error={query.isFetchNextPageError ? null : query.error}
        empty={!rows.length}
        emptyDescription="本月暂无经营流水"
        onRetry={() => void query.refetch()}
      >
        <List className="mt-3 rounded-ui-card overflow-hidden tabular-nums">
          {rows.map((row, index) => (
            <List.Item
              key={index}
              description={row.day}
              extra={
                <span
                  className={
                    row.incoming === row.amount >= 0
                      ? 'text-income'
                      : 'text-expense'
                  }
                >
                  {formatMoney(row.amount)}
                </span>
              }
            >
              {row.incoming ? '经营实收' : '经营实付'}
            </List.Item>
          ))}
        </List>
        {!!rows.length && (
          <InfiniteScroll
            key={query.listKey}
            hasMore={!!query.hasNextPage}
            loadMore={query.loadMore}
          />
        )}
      </AsyncContent>
    </section>
  );
}
