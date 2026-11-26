import ActionButton from '../components/ActionButton';
import { RightOutline, UploadOutline } from 'antd-mobile-icons';
import ModuleHeader from '../components/ModuleHeader';
import { Toast } from 'antd-mobile';
import { Tabs } from '../components/FieldControls';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useMasterMeterReadingTasksControllerListTasks,
  useMeterReadingsControllerListTasks,
  type MasterLeaseReadingTaskDto,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import recordStyles from '../styles/record.module.css';
import EntityPicker from '../components/EntityPicker';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import { formatDate } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import BatchRoomReadingsPopup from './meter-readings/BatchRoomReadingsPopup';
import RecordReadingPopup from './meter-readings/RecordReadingPopup';
import ReadingTaskFilter from './meter-readings/ReadingTaskFilter';
import layoutStyles from '../styles/layout.module.css';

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
  const canManageRooms = hasPermission(user, 'meter:record');
  const canViewMasters =
    hasPermission(user, 'master_meter:record') ||
    hasPermission(user, 'expense:view');
  const canManageMasters =
    hasPermission(user, 'master_meter:record') ||
    hasPermission(user, 'expense:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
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
  const [taskFilter, setTaskFilter] = useState(5);
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const [task, setTask] = useState<ReadingTask | null>(null);
  const [importVisible, setImportVisible] = useState(false);
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canViewApartments } },
  );
  const apartmentOptions = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const rooms = useMeterReadingsControllerListTasks(
    {
      pageSize: 1000,
      upcomingDays: taskFilter,
      leaseId: focusLeaseId,
      apartmentId: apartmentId[0],
    },
    { query: { enabled: canViewRooms && tab === 'rooms' } },
  );
  const masters = useMasterMeterReadingTasksControllerListTasks(
    {
      pageSize: 1000,
      upcomingDays: taskFilter,
      masterLeaseId: focusMasterLeaseId,
      apartmentId: apartmentId[0],
    },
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
      <div className={layoutStyles.page}>
        <ModuleHeader module="rental" />
        <Section>
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看抄表任务的权限。
          </p>
        </Section>
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      <div className={layoutStyles.listContent}>
        <Tabs activeKey={tab} onChange={setTab}>
          {canViewRooms && <Tabs.Tab title="房间分表" key="rooms" />}
          {canViewMasters && <Tabs.Tab title="公寓总表" key="master" />}
        </Tabs>
        <div className={layoutStyles.listFilters}>
          {canViewApartments && (
            <EntityPicker
              title="公寓"
              placeholder="全部公寓"
              triggerVariant="text"
              clearable
              loading={apartments.isLoading}
              error={apartments.error}
              onRetry={() => void apartments.refetch()}
              options={apartmentOptions}
              value={apartmentId}
              onChange={setApartmentId}
            />
          )}
          <ReadingTaskFilter value={taskFilter} onChange={setTaskFilter} />
          {tab === 'rooms' && canManageRooms && (
            <ActionButton
              icon={<UploadOutline />}
              size="small"
              onClick={() => setImportVisible(true)}
            >
              导入抄表记录
            </ActionButton>
          )}
        </div>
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
          <div className={recordStyles.recordList}>
            {tasks.map((item) => {
              const canRecord =
                'roomNo' in item ? canManageRooms : canManageMasters;
              return (
                <button
                  type="button"
                  className={recordStyles.recordRow}
                  key={item.taskId}
                  disabled={!canRecord}
                  aria-label={`${taskName(item)} ${item.month} 抄表任务`}
                  aria-haspopup={canRecord ? 'dialog' : undefined}
                  onClick={() => setTask(item)}
                >
                  <div className={recordStyles.recordRowMain}>
                    <div>
                      <div className={recordStyles.recordRowTitle}>
                        {taskName(item)}
                      </div>
                      <div className={recordStyles.recordRowDescription}>
                        截止日期 {formatDate(item.billingDate)}
                      </div>
                    </div>
                    <div className={layoutStyles.inlineActions}>
                      <StatusTag
                        status={item.readingStatus}
                        label={
                          readingLabels[item.readingStatus] ??
                          item.readingStatus
                        }
                      />
                      {canRecord && <RightOutline aria-hidden="true" />}
                    </div>
                  </div>
                </button>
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
