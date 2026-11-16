import ModuleHeader from '../components/ModuleHeader';
import { Button, Toast } from 'antd-mobile';
import { Tabs } from '../components/FieldControls';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useMasterMeterReadingTasksControllerListTasks,
  useMeterReadingsControllerListTasks,
  type MasterLeaseReadingTaskDto,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import { formatDate } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import BatchRoomReadingsPopup from './meter-readings/BatchRoomReadingsPopup';
import RecordReadingPopup from './meter-readings/RecordReadingPopup';

type ReadingTask = MeterReadingTaskDto | MasterLeaseReadingTaskDto;
const readingLabels: Record<string, string> = {
  MISSING_INITIAL: '缺少初始读数',
  OVERDUE: '已逾期',
  DUE: '待抄表',
  PENDING: '待抄表',
};

/** 分表与总表抄表任务及读数录入。 */
export default function MeterReadingsPage() {
  const { user } = useAuth();
  const canViewRooms = hasPermission(user, 'bill:view');
  const canManageRooms = hasPermission(user, 'bill:manage');
  const canViewMasters = hasPermission(user, 'expense:view');
  const canManageMasters = hasPermission(user, 'expense:manage');
  const [searchParams, setSearchParams] = useSearchParams();
  const [focusLeaseId] = useState(
    () => searchParams.get('leaseId') ?? undefined,
  );
  const [focusMasterLeaseId] = useState(
    () => searchParams.get('masterLeaseId') ?? undefined,
  );
  const [focusMonth] = useState(() => searchParams.get('month') ?? undefined);
  const [focusConsumed, setFocusConsumed] = useState(false);
  const [tab, setTab] = useState(() =>
    focusMasterLeaseId && canViewMasters
      ? 'master'
      : canViewRooms
        ? 'rooms'
        : 'master',
  );
  const [upcomingDays, setUpcomingDays] = useState<number | undefined>(30);
  const [task, setTask] = useState<ReadingTask | null>(null);
  const [importVisible, setImportVisible] = useState(false);
  const rooms = useMeterReadingsControllerListTasks(
    { pageSize: 1000, upcomingDays, leaseId: focusLeaseId },
    { query: { enabled: canViewRooms && tab === 'rooms' } },
  );
  const masters = useMasterMeterReadingTasksControllerListTasks(
    { pageSize: 1000, upcomingDays, masterLeaseId: focusMasterLeaseId },
    { query: { enabled: canViewMasters && tab === 'master' } },
  );
  const active = tab === 'rooms' ? rooms : masters;
  const tasks = (active.data?.data.items ?? []) as ReadingTask[];
  useEffect(() => {
    if (
      focusConsumed ||
      active.isLoading ||
      (!focusLeaseId && !focusMasterLeaseId)
    )
      return;
    const target = tasks.find((item) =>
      'roomNo' in item
        ? item.leaseId === focusLeaseId &&
          (!focusMonth || item.month === focusMonth)
        : item.masterLeaseId === focusMasterLeaseId,
    );
    if (target) {
      setTask(target);
    } else {
      Toast.show({
        icon: 'fail',
        content: '没有找到对应抄表任务，可能已抄齐或当前无需抄表',
      });
    }
    setFocusConsumed(true);
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [
    active.isLoading,
    focusConsumed,
    focusLeaseId,
    focusMasterLeaseId,
    focusMonth,
    setSearchParams,
    tasks,
  ]);
  const taskName = (item: ReadingTask) =>
    'roomNo' in item
      ? `${item.apartmentName} · ${item.roomNo}`
      : item.apartmentName;
  if (!canViewRooms && !canViewMasters) {
    return (
      <div className="page">
        <ModuleHeader module="rental" />
        <Section title="抄表任务">
          <p className="empty-hint">当前账号没有查看抄表任务的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      <ModuleHeader module="rental" />
      <div className="list-content">
        <div className="page-title">
          <strong>抄表任务</strong>
          {tab === 'rooms' && canManageRooms && (
            <Button
              size="small"
              color="primary"
              onClick={() => setImportVisible(true)}
            >
              导入抄表记录
            </Button>
          )}
        </div>
        <div className="inline-actions">
          <Button
            size="small"
            color={upcomingDays === 30 ? 'primary' : 'default'}
            onClick={() => setUpcomingDays(30)}
          >
            未来 30 天
          </Button>
          <Button
            size="small"
            color={upcomingDays === undefined ? 'primary' : 'default'}
            onClick={() => setUpcomingDays(undefined)}
          >
            仅已到期
          </Button>
        </div>
        <Tabs activeKey={tab} onChange={setTab}>
          {canViewRooms && <Tabs.Tab title="房间分表" key="rooms" />}
          {canViewMasters && <Tabs.Tab title="公寓总表" key="master" />}
        </Tabs>
        <AsyncContent
          loading={active.isLoading}
          error={active.error}
          empty={!tasks.length}
          emptyDescription={
            tab === 'rooms'
              ? '分表读数用于计算租客水电账单。'
              : '总表读数仅用于记录和对账，房东水电费用按实际账单登记。'
          }
          onRetry={() => void active.refetch()}
        >
          <div className="entity-list">
            {tasks.map((item) => {
              const canRecord =
                'roomNo' in item ? canManageRooms : canManageMasters;
              return (
                <EntityCard
                  key={item.taskId}
                  title={taskName(item)}
                  subtitle={`截止日期 ${formatDate(item.billingDate)}`}
                  status={
                    <StatusTag
                      status={item.readingStatus}
                      label={
                        readingLabels[item.readingStatus] ?? item.readingStatus
                      }
                    />
                  }
                  {...(canRecord
                    ? {
                        ariaLabel: `${taskName(item)} ${item.month} 抄表任务`,
                        opensDialog: true,
                        onClick: () => setTask(item),
                      }
                    : { onClick: undefined })}
                />
              );
            })}
          </div>
        </AsyncContent>
      </div>
      {task && ('roomNo' in task ? canManageRooms : canManageMasters) && (
        <RecordReadingPopup task={task} onClose={() => setTask(null)} />
      )}
      {importVisible && (
        <BatchRoomReadingsPopup
          onClose={() => {
            setImportVisible(false);
            void rooms.refetch();
          }}
        />
      )}
    </div>
  );
}
