import { useEffect, useState } from 'react';
import { Empty, Tabs } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { usePermission } from '../../auth/AuthContext';
import { PageCard, PageHeader } from '../../components';
import { MasterReadingTab } from './MasterReadingTab';
import { RoomsReadingTab } from './RoomsReadingTab';

/** 抄表台深链定位参数：其他页面的「去抄表 / 去补录」统一跳到这里 */
export interface MeterReadingFocus {
  leaseId?: string;
  masterLeaseId?: string;
  /** 补录月份（YYYY-MM），缺省按任务默认月份打开 */
  month?: string;
}

/**
 * 抄表台：分表（租约）与总表（拿房合同）合并工作台，也是全系统唯一的读数录入入口。
 * 两个 Tab 均展示完整任务列表并按抄表紧急程度排序；筛选为页面级，
 * 每个 Tab 在表格上方持有独立的「出账窗口 + 公寓」筛选。
 * 深链：/meter-readings?tab=master&masterLeaseId=xx / ?leaseId=xx&month=YYYY-MM
 */
export default function MeterReadingTasksPage() {
  const has = usePermission();
  const [searchParams, setSearchParams] = useSearchParams();

  // 深链参数仅在首次挂载消费一次，转为 focus 状态传给对应 Tab
  const [focus] = useState<MeterReadingFocus>(() => ({
    leaseId: searchParams.get('leaseId') ?? undefined,
    masterLeaseId: searchParams.get('masterLeaseId') ?? undefined,
    month: searchParams.get('month') ?? undefined,
  }));
  const [activeKey, setActiveKey] = useState<string>(() =>
    focus.masterLeaseId ? 'master' : (searchParams.get('tab') ?? 'rooms'),
  );

  const canViewRooms = has('bill:view');
  const canViewMaster = has('expense:view') || has('master_meter:record');
  const content = (
    <Tabs
      activeKey={
        (activeKey === 'master' && canViewMaster) || !canViewRooms
          ? 'master'
          : 'rooms'
      }
      onChange={setActiveKey}
      items={[
        {
          key: 'rooms',
          label: '分表抄表',
          children: (
            <RoomsReadingTab
              focusLeaseId={focus.leaseId}
              focusMonth={focus.month}
            />
          ),
        },
        {
          key: 'master',
          label: '总表抄表',
          children: (
            <MasterReadingTab focusMasterLeaseId={focus.masterLeaseId} />
          ),
        },
      ].filter(({ key }) => (key === 'rooms' ? canViewRooms : canViewMaster))}
    />
  );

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
        sub="分表用于生成租客水电账单，总表读数用于记录和对账；支持历史月份补录。"
      />
      <PageCard>
        {canViewRooms || canViewMaster ? (
          content
        ) : (
          <Empty description="没有可查看的抄表任务" />
        )}
      </PageCard>
    </>
  );
}
