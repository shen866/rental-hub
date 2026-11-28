import { useEffect, useState } from 'react';
import { Empty } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { usePermission } from '../../auth/AuthContext';
import { PageCard, PageHeader } from '../../components';
import { RoomsReadingTab } from './RoomsReadingTab';

/** 展示房间分表任务，并定位从租约或账单打开的补录月份。 */
export default function MeterReadingTasksPage() {
  const has = usePermission();
  const [searchParams, setSearchParams] = useSearchParams();

  // 深链参数仅在首次挂载消费一次，转为 focus 状态传给对应 Tab
  const [focus] = useState(() => ({
    leaseId: searchParams.get('leaseId') ?? undefined,
    month: searchParams.get('month') ?? undefined,
  }));
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    ['leaseId', 'masterLeaseId', 'month', 'tab'].forEach((key) =>
      next.delete(key),
    );
    if (next.toString() === searchParams.toString()) return;
    setSearchParams(next, { replace: true });
    // 仅在首次挂载时清理深链参数（react-hooks 插件未启用，无需禁用注释）
  }, []);

  return (
    <>
      <PageHeader
        title="抄表"
        sub="分表用于生成租客水电账单；支持历史月份补录。"
      />
      <PageCard>
        {has('bill:view') ? (
          <RoomsReadingTab
            focusLeaseId={focus.leaseId}
            focusMonth={focus.month}
          />
        ) : (
          <Empty description="没有可查看的抄表任务" />
        )}
      </PageCard>
    </>
  );
}
