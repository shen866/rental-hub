import { useEffect } from 'react';
import { Divider, Drawer, Flex, Statistic } from 'antd';
import { useExpensesControllerSummary } from '@rental-hub/api-client';
import { EmptyState } from '../../../components';
import { useIsMobile } from '../../../hooks/useResponsive';
import { useErrorMessage } from '../../../lib/http';

interface ExpenseSummaryDrawerProps {
  open: boolean;
  onClose: () => void;
  /** 账期（YYYY-MM，与工作台账期切换一致） */
  period: string;
}

/**
 * 支出详情抽屉：按账期展示三类支出——
 * 固定支出（房租）的应付 / 已付，水电支出与其他支出（手工支出）的实际支付。
 */
export default function ExpenseSummaryDrawer({
  open,
  onClose,
  period,
}: ExpenseSummaryDrawerProps) {
  const isMobile = useIsMobile();
  const showError = useErrorMessage();
  const summaryQuery = useExpensesControllerSummary(
    { period },
    { query: { enabled: open, retry: false, meta: { silentError: true } } },
  );
  const summary = summaryQuery.data?.data ?? null;

  useEffect(() => {
    if (summaryQuery.isError) {
      showError(summaryQuery.error);
    }
    // 仅在错误态变化时提示一次，避免重渲染重复弹窗
  }, [summaryQuery.isError]);

  return (
    <Drawer
      title={`支出详情（${period}）`}
      open={open}
      onClose={onClose}
      styles={{ wrapper: { width: isMobile ? '100%' : 480 } }}
    >
      {summaryQuery.isLoading || !summary ? (
        <EmptyState
          loading={summaryQuery.isLoading}
          text="支出汇总加载失败，请稍后重试"
        />
      ) : (
        <Flex vertical gap={8}>
          <div style={{ fontWeight: 600 }}>固定支出（房租）</div>
          <Flex gap={48}>
            <Statistic
              title="应付"
              value={Number(summary.rent.payable)}
              precision={2}
            />
            <Statistic
              title="已付"
              value={Number(summary.rent.paid)}
              precision={2}
            />
          </Flex>
          <Divider style={{ margin: '12px 0' }} />
          <div style={{ fontWeight: 600 }}>水电支出</div>
          <Statistic
            title="实际支付"
            value={Number(summary.utility.paid)}
            precision={2}
          />
          <Divider style={{ margin: '12px 0' }} />
          <div style={{ fontWeight: 600 }}>其他支出（手工支出）</div>
          <Statistic
            title="实际支付"
            value={Number(summary.other.paid)}
            precision={2}
          />
        </Flex>
      )}
    </Drawer>
  );
}
