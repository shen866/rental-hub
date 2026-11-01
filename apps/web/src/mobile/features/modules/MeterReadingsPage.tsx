import { Button, Picker, SearchBar, Tabs } from 'antd-mobile';
import { DownOutline } from 'antd-mobile-icons';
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
import LeaseMeterReadings from './LeaseMeterReadings';
import MasterReadingCard from './MasterReadingCard';
import MeterHistorySheet from './MeterHistorySheet';
import MeterReadingCard from './MeterReadingCard';
import ModuleLayout from './ModuleLayout';

/** 以任务为单位办理分表和总表抄表，筛选、批量与历史均使用服务端契约。 */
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
  const [keyword, setKeyword] = useUrlParam('keyword');
  const [picker, setPicker] = useState<'apartment' | 'window' | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [history, setHistory] = useState<{
    roomId?: string;
    masterLeaseId?: string;
  } | null>(null);
  const { page, pageSize, setPage, resetPage } = useServerPagination();
  const leaseId = params.get('leaseId') ?? undefined;
  const masterLeaseId = params.get('masterLeaseId') ?? undefined;
  const leaseHistory = params.get('view') === 'history' && !!leaseId;
  const filter = {
    apartmentId: apartmentId || undefined,
    upcomingDays: windowDays === 'due' ? undefined : Number(windowDays),
  };
  const rooms = useMeterReadingsControllerListTasks(
    { ...filter, leaseId, keyword: keyword || undefined, page, pageSize },
    { query: { enabled: !leaseHistory && tab === '分表' } },
  );
  const masters = useMasterMeterReadingTasksControllerListTasks(
    { ...filter, masterLeaseId },
    {
      query: {
        enabled:
          !leaseHistory && tab === '总表' && can(PERMISSIONS.masterLeaseView),
      },
    },
  );
  const apartments = useApartmentsControllerListOptions({ pageSize: 100 });
  const apartmentOptions = [
    { label: '全部公寓', value: '' },
    ...(apartments.data?.data.items ?? []).map((item) => ({
      label: item.name,
      value: item.id,
    })),
  ];
  const windowOptions = [
    { label: '未来 7 天', value: '7' },
    { label: '未来 30 天', value: '30' },
    { label: '已到期', value: 'due' },
  ];
  const tasks = rooms.data?.data.items ?? [];
  const masterTasks = masters.data?.data.items ?? [];
  const selectedTasks = tasks.filter((task) => selected.includes(task.taskId));
  const validTasks = tasks.filter((task) => task.readingStatus !== 'INVALID');
  const refresh = () => {
    if (tab === '分表') void rooms.refetch();
    else void masters.refetch();
  };

  if (leaseHistory) {
    return (
      <ModuleLayout>
        <LeaseMeterReadings
          leaseId={leaseId}
          roomId={params.get('roomId') ?? ''}
        />
      </ModuleLayout>
    );
  }

  return (
    <ModuleLayout>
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
      <div className="meter-pick-grid">
        <Button
          fill="none"
          className="meter-pick-card"
          onClick={() => setPicker('apartment')}
        >
          <span>
            <small>抄表公寓</small>
            <strong>
              {apartmentOptions.find((item) => item.value === apartmentId)
                ?.label ?? '全部公寓'}
            </strong>
          </span>
          <DownOutline />
        </Button>
        <Button
          fill="none"
          className="meter-pick-card"
          onClick={() => setPicker('window')}
        >
          <span>
            <small>任务范围</small>
            <strong>
              {windowOptions.find((item) => item.value === windowDays)?.label ??
                '未来 30 天'}
            </strong>
          </span>
          <DownOutline />
        </Button>
      </div>
      <SearchBar
        className="soft-search-bar meter-task-search"
        placeholder="搜索房间号"
        value={keyword}
        onChange={(value) => {
          setKeyword(value);
          resetPage();
        }}
      />
      <Picker
        visible={picker === 'apartment'}
        columns={[apartmentOptions]}
        value={[apartmentId]}
        onClose={() => setPicker(null)}
        onConfirm={(value) => {
          setApartmentId(String(value[0] ?? ''));
          resetPage();
        }}
      />
      <Picker
        visible={picker === 'window'}
        columns={[windowOptions]}
        value={[windowDays]}
        onClose={() => setPicker(null)}
        onConfirm={(value) => {
          setWindowDays(String(value[0] ?? '30'));
          resetPage();
        }}
      />
      {tab === '分表' ? (
        <>
          <div className="meter-progress">
            <span>
              当前 {tasks.length} 项任务 · 已选择 {selected.length} 项
            </span>
            <strong>录入后自动更新账单</strong>
          </div>
          <Can permission={PERMISSIONS.billManage}>
            <div className="meter-batch-actions">
              <Button
                color="primary"
                disabled={!selectedTasks.length}
                onClick={() => setBatchOpen(true)}
              >
                批量录入
                {selectedTasks.length ? `（${selectedTasks.length}）` : ''}
              </Button>
              <Button
                disabled={!validTasks.length}
                onClick={() => {
                  setSelected(validTasks.map((task) => task.taskId));
                  setBatchOpen(true);
                }}
              >
                处理当前全部任务
              </Button>
            </div>
          </Can>
          <ListState
            loading={rooms.isLoading}
            error={rooms.error}
            empty={!tasks.length}
            onRetry={() => void rooms.refetch()}
            emptyText="当前没有待抄表的分表任务"
          />
          {tasks.map((task) => (
            <MeterReadingCard
              key={task.taskId}
              task={task}
              selected={selected.includes(task.taskId)}
              onSelect={(checked) =>
                setSelected((current) =>
                  checked
                    ? [...current, task.taskId]
                    : current.filter((id) => id !== task.taskId),
                )
              }
              onHistory={() => setHistory({ roomId: task.roomId })}
              onRecord={() => {
                setSelected([task.taskId]);
                setBatchOpen(true);
              }}
            />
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
