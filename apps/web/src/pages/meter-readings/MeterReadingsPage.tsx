import { RightOutline, UploadOutline } from 'antd-mobile-icons';
import { Button, Card, Tag, Toast } from 'antd-mobile';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useMeterReadingsControllerListTasks,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { mobileStatusColor } from '../../lib/status-color';
import ModuleHeader from '../../layout/ModuleHeader';
import AsyncContent from '../../components/AsyncContent';
import EntityPicker from '../../components/EntityPicker';
import { formatDate } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import BatchRoomReadingsPopup from './BatchRoomReadingsPopup';
import RecordReadingPopup from './RecordReadingPopup';
import { DEFAULT_READING_TASK_QUERY } from './reading-task-query';
import ReadingTaskFilter from './ReadingTaskFilter';
import cardStyles from '../../styles/card.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import recordStyles from '../../styles/record.module.css';
import layoutStyles from '../../styles/layout.module.css';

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
  const [taskFilter, setTaskFilter] = useState(
    DEFAULT_READING_TASK_QUERY.upcomingDays,
  );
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
      ...DEFAULT_READING_TASK_QUERY,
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
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看抄表任务的权限。
          </p>
        </Card>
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
            <Button size="small" onClick={() => setImportVisible(true)}>
              <UploadOutline aria-hidden="true" />
              导入抄表记录
            </Button>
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
                <ActionCard
                  key={item.taskId}
                  aria-label={`${taskName(item)} ${item.month} 抄表任务`}
                  aria-haspopup={canRecord ? 'dialog' : undefined}
                  onOpen={canRecord ? () => setTask(item) : undefined}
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
                      <Tag
                        className={statusStyles.statusTag}
                        color={mobileStatusColor(item.readingStatus)}
                        fill="outline"
                      >
                        {readingLabels[item.readingStatus] ??
                          item.readingStatus}
                      </Tag>
                      {canRecord && <RightOutline aria-hidden="true" />}
                    </div>
                  </div>
                </ActionCard>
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
