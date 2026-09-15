import { useState } from 'react';
import { Select, Space, Tabs, Typography } from 'antd';
import { PageCard, PageHeader } from '../../components';
import { MasterReadingTab } from './MasterReadingTab';
import { RoomsReadingTab } from './RoomsReadingTab';

/** 出账窗口可选项：未来 N 天（N=1 表示明天出账） */
const UPCOMING_DAY_OPTIONS = [1, 2, 3, 4, 5, 6, 7];

/** 默认展示未来 5 天内出账的租约 */
const DEFAULT_UPCOMING_DAYS = 5;

/**
 * 抄表任务：分表（租约）与总表（拿房合同）合并工作台。
 * 两个 Tab 均展示完整租约列表并按抄表紧急程度排序，可按「未来 N 天出账」过滤。
 */
export default function MeterReadingTasksPage() {
  /** 出账窗口天数，null 表示不限（看全量） */
  const [upcomingDays, setUpcomingDays] = useState<number | null>(
    DEFAULT_UPCOMING_DAYS,
  );

  const windowFilter = (
    <Space size={8}>
      <Typography.Text type="secondary">出账窗口</Typography.Text>
      <Select<number | null>
        value={upcomingDays}
        onChange={setUpcomingDays}
        style={{ width: 132 }}
        options={[
          { value: null, label: '全部' },
          ...UPCOMING_DAY_OPTIONS.map((days) => ({
            value: days,
            label: `未来 ${days} 天`,
          })),
        ]}
      />
    </Space>
  );

  return (
    <>
      <PageHeader
        title="抄表任务"
        sub="按出账紧急程度排列待抄表读数：分表用于生成租客水电账单，总表用于生成房东水电应付。"
      />
      <PageCard>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {windowFilter}
          <Tabs
            items={[
              {
                key: 'rooms',
                label: '分表抄表',
                children: <RoomsReadingTab upcomingDays={upcomingDays} />,
              },
              {
                key: 'master',
                label: '总表抄表',
                children: <MasterReadingTab upcomingDays={upcomingDays} />,
              },
            ]}
          />
        </Space>
      </PageCard>
    </>
  );
}
