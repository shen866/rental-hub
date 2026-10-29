import { Button, Checkbox, Selector, Tabs } from 'antd-mobile';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useMasterMeterReadingTasksControllerListTasks,
  useMeterReadingsControllerListTasks,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS, usePermission } from '../../auth/permissions';
import Pager from '../../components/Pager';
import { ListState } from '../../components/UI';
import { useServerPagination } from '../../hooks/useServerPagination';
import { useUrlParam } from '../../hooks/useUrlParam';
import BatchReadingSheet from './BatchReadingSheet';
import MasterReadingCard from './MasterReadingCard';
import MeterHistorySheet from './MeterHistorySheet';
import MeterReadingCard from './MeterReadingCard';
import ModuleLayout from './ModuleLayout';

/** 以任务为单位办理分表和总表抄表，筛选、批量与历史均使用当前服务端契约。 */
export default function MeterReadingsPage() {
  const can = usePermission();
  const [params] = useSearchParams();
  const initialMaster =
    params.get('tab') === 'master' || !!params.get('masterLeaseId');
  const [tabParam, setTabParam] = useUrlParam(
    'tab',
    initialMaster ? 'master' : 'room',
  );
  const tab =
    tabParam === 'master' && can(PERMISSIONS.masterLeaseView) ? '总表' : '分表';
  const [apartmentId, setApartmentId] = useUrlParam('apartmentId');
  const [windowDays, setWindowDays] = useUrlParam('upcomingDays', '30');
  const [selected, setSelected] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [history, setHistory] = useState<{
    roomId?: string;
    masterLeaseId?: string;
  } | null>(null);
  const { page, pageSize, setPage, resetPage } = useServerPagination();
  const leaseId = params.get('leaseId') ?? undefined;
  const masterLeaseId = params.get('masterLeaseId') ?? undefined;
  const filter = {
    apartmentId: apartmentId || undefined,
    upcomingDays: windowDays === 'due' ? undefined : Number(windowDays),
  };
  const rooms = useMeterReadingsControllerListTasks(
    { ...filter, leaseId, page, pageSize },
    { query: { enabled: tab === '分表' } },
  );
  const masters = useMasterMeterReadingTasksControllerListTasks(
    { ...filter, masterLeaseId },
    { query: { enabled: tab === '总表' && can(PERMISSIONS.masterLeaseView) } },
  );
  const apartments = useApartmentsControllerListOptions({ pageSize: 100 });
  const tasks = rooms.data?.data.items ?? [];
  const masterTasks = masters.data?.data.items ?? [];
  const selectedTasks = tasks.filter((task) => selected.includes(task.taskId));
  const refresh = () => {
    if (tab === '分表') void rooms.refetch();
    else void masters.refetch();
  };
  return (
    <ModuleLayout
      title="抄表任务"
      eyebrow="METER READING"
      description="录入与更正后，由后端自动完成账单或应付重算。"
    >
      <Tabs
        className="soft-tabs"
        activeKey={tab}
        onChange={(key) => {
          setTabParam(key === '总表' ? 'master' : 'room');
          setSelected([]);
        }}
      >
        <Tabs.Tab title="分表" key="分表" />
        {can(PERMISSIONS.masterLeaseView) && (
          <Tabs.Tab title="总表" key="总表" />
        )}
      </Tabs>
      <Selector
        options={[
          { label: '全部公寓', value: '' },
          ...(apartments.data?.data.items ?? []).map((item) => ({
            label: item.name,
            value: item.id,
          })),
        ]}
        value={[apartmentId]}
        onChange={(value) => {
          setApartmentId(value[0] ?? '');
          resetPage();
        }}
      />
      <Selector
        options={[
          { label: '未来 7 天', value: '7' },
          { label: '未来 30 天', value: '30' },
          { label: '已到期', value: 'due' },
        ]}
        value={[windowDays]}
        onChange={(value) => {
          setWindowDays(value[0] ?? '30');
          resetPage();
        }}
      />
      {tab === '分表' ? (
        <>
          <Can permission={PERMISSIONS.billManage}>
            <Button
              block
              color="primary"
              disabled={!selectedTasks.length}
              onClick={() => setBatchOpen(true)}
            >
              批量录入
              {selectedTasks.length ? `（${selectedTasks.length}）` : ''}
            </Button>
            <Button
              block
              disabled={!tasks.some((task) => task.readingStatus !== 'INVALID')}
              onClick={() => {
                setSelected(
                  tasks
                    .filter((task) => task.readingStatus !== 'INVALID')
                    .map((task) => task.taskId),
                );
                setBatchOpen(true);
              }}
            >
              批量处理当前筛选任务
            </Button>
          </Can>
          <ListState
            loading={rooms.isLoading}
            error={rooms.error}
            empty={!tasks.length}
            onRetry={() => void rooms.refetch()}
            emptyText="当前没有待抄表的分表任务"
          />
          {tasks.map((task) => (
            <div key={task.taskId}>
              <Checkbox
                aria-label={`选择 ${task.roomNo} ${task.month} 批量任务`}
                checked={selected.includes(task.taskId)}
                disabled={task.readingStatus === 'INVALID'}
                onChange={(checked) =>
                  setSelected((current) =>
                    checked
                      ? [...current, task.taskId]
                      : current.filter((id) => id !== task.taskId),
                  )
                }
              >
                选择批量任务
              </Checkbox>
              <MeterReadingCard
                task={task}
                onHistory={() => setHistory({ roomId: task.roomId })}
              />
            </div>
          ))}
          <Pager
            page={page}
            pageSize={pageSize}
            total={rooms.data?.data.total ?? 0}
            onChange={setPage}
          />
        </>
      ) : (
        <>
          <ListState
            loading={masters.isLoading}
            error={masters.error}
            empty={!masterTasks.length}
            onRetry={() => void masters.refetch()}
            emptyText="当前没有待抄表的总表任务"
          />
          {masterTasks.map((task) => (
            <MasterReadingCard
              key={task.taskId}
              task={task}
              onSaved={refresh}
              onHistory={() =>
                setHistory({ masterLeaseId: task.masterLeaseId })
              }
            />
          ))}
        </>
      )}
      <BatchReadingSheet
        tasks={selectedTasks}
        open={batchOpen}
        onClose={() => {
          setBatchOpen(false);
          setSelected([]);
        }}
        onSaved={refresh}
      />
      <MeterHistorySheet
        roomId={history?.roomId}
        masterLeaseId={history?.masterLeaseId}
        open={!!history}
        onClose={() => setHistory(null)}
        onChanged={refresh}
      />
    </ModuleLayout>
  );
}
