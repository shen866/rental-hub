import { RightOutline, UploadOutline } from 'antd-mobile-icons';
import { Toast } from 'antd-mobile';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useMeterReadingsControllerListTasks,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import ActionButton from '../components/ActionButton';
import ModuleHeader from '../components/ModuleHeader';
import AsyncContent from '../components/AsyncContent';
import EntityPicker from '../components/EntityPicker';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import { formatDate } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import BatchRoomReadingsPopup from './meter-readings/BatchRoomReadingsPopup';
import RecordReadingPopup from './meter-readings/RecordReadingPopup';
import ReadingTaskFilter from './meter-readings/ReadingTaskFilter';
import recordStyles from '../styles/record.module.css';
import layoutStyles from '../styles/layout.module.css';

const readingLabels: Record<string, string> = {
  MISSING_INITIAL: '缺少初始读数',
  OVERDUE: '已逾期',
  DUE: '待抄表',
  PENDING: '待抄表',
};

/** 房间分表抄表任务及读数录入。 */
export default function MeterReadingsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [focusConsumed, setFocusConsumed] = useState(false);
  const [taskFilter, setTaskFilter] = useState(5);
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const [task, setTask] = useState<MeterReadingTaskDto | null>(null);
  const [importVisible, setImportVisible] = useState(false);
  const [focusLeaseId] = useState(
    () => searchParams.get('leaseId') ?? undefined,
  );
  const [focusMonth] = useState(() => searchParams.get('month') ?? undefined);

  const canViewRooms = hasPermission(user, 'bill:view');
  const canViewApartments = hasPermission(user, 'apartment:view');

  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canViewApartments } },
  );
  const rooms = useMeterReadingsControllerListTasks(
    {
      pageSize: 1000,
      upcomingDays: taskFilter,
      leaseId: focusLeaseId,
      apartmentId: apartmentId[0],
    },
    { query: { enabled: canViewRooms } },
  );
  const canManageRooms = hasPermission(user, 'meter:record');
  const apartmentOptions = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const tasks = rooms.data?.data.items ?? [];

  useEffect(() => {
    if (focusConsumed || rooms.isLoading || !focusLeaseId) return;
    const target = tasks.find(
      (item) =>
        item.leaseId === focusLeaseId &&
        (!focusMonth || item.month === focusMonth),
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
    rooms.isLoading,
    focusConsumed,
    focusLeaseId,
    focusMonth,
    setSearchParams,
    tasks,
  ]);

  const taskName = (item: MeterReadingTaskDto) =>
    `${item.apartmentName} · ${item.roomNo}`;
  if (!canViewRooms) {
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

  const handleCloseImport = () => {
    setImportVisible(false);
    void rooms.refetch();
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      <div className={layoutStyles.listContent}>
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
          {canManageRooms && (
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
          loading={rooms.isLoading}
          error={rooms.error}
          empty={!tasks.length}
          emptyDescription="暂无房间抄表任务"
          onRetry={() => void rooms.refetch()}
        >
          <div className={recordStyles.recordList}>
            {tasks.map((item) => {
              const canRecord = canManageRooms;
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
      {task && canManageRooms && (
        <RecordReadingPopup task={task} onClose={() => setTask(null)} />
      )}
      {importVisible && <BatchRoomReadingsPopup onClose={handleCloseImport} />}
    </div>
  );
}
