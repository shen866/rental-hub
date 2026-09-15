import { Tabs } from 'antd';
import { PageCard, PageHeader } from '../../components';
import { MasterReadingTab } from './MasterReadingTab';
import { RoomsReadingTab } from './RoomsReadingTab';

/**
 * 抄表任务：分表（租约）与总表（拿房合同）合并工作台。
 * 两个 Tab 均展示完整任务列表并按抄表紧急程度排序；筛选为页面级，
 * 每个 Tab 在表格上方持有独立的「出账窗口 + 公寓」筛选。
 */
export default function MeterReadingTasksPage() {
  return (
    <>
      <PageHeader
        title="抄表任务"
        sub="按出账紧急程度排列待抄表读数：分表用于生成租客水电账单，总表用于生成房东水电应付。"
      />
      <PageCard>
        <Tabs
          items={[
            {
              key: 'rooms',
              label: '分表抄表',
              children: <RoomsReadingTab />,
            },
            {
              key: 'master',
              label: '总表抄表',
              children: <MasterReadingTab />,
            },
          ]}
        />
      </PageCard>
    </>
  );
}
