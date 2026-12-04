import { RightOutline, UploadOutline } from 'antd-mobile-icons';
import { Button, Card, Tag, Toast } from 'antd-mobile';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useMeterReadingsControllerListTasks,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import usePopupTarget from '../../hooks/usePopupTarget';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import styles from './MeterReadingsPage.module.css';
import ActionCard from '../../components/ActionCard';
import { mobileStatusColor } from '../../lib/status-color';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import EntityPicker from '../../components/EntityPicker/EntityPicker';
import { formatDate } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import BatchRoomReadingsPopup from './BatchRoomReadingsPopup';
import RecordReadingForm from './RecordReadingForm';
import { DEFAULT_READING_TASK_QUERY } from './reading-task-query';
import ReadingTaskFilter from './ReadingTaskFilter';
import cardStyles from '../../styles/card.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import recordStyles from '../../styles/record.module.css';
import layoutStyles from '../../styles/layout.module.css';

const readingLabels: Record<string, string> = {
  MISSING_INITIAL: '缺少初始读数',
  OVERDUE: '已逾期',
  PENDING: '待抄表',
  INVALID: '读数异常',
  READ: '已抄表',
};

/** 房间分表抄表任务及读数录入。 */
export default function MeterReadingsPage() {
  const desktop = useDesktopLayout();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [focusConsumed, setFocusConsumed] = useState(false);
  const [taskFilter, setTaskFilter] = useState(
    DEFAULT_READING_TASK_QUERY.upcomingDays,
  );
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const [task, setTask] = useState<MeterReadingTaskDto | null>(null);
  const [importVisible, setImportVisible] = useState(false);
  const [formTask, taskTransition] = usePopupTarget(task);
  const [showImport, importTransition] = usePopupTarget(importVisible);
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
      <DetailPageLayout title="抄表" back="/">
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看抄表任务的权限。
          </p>
        </Card>
      </DetailPageLayout>
    );
  }

  const handleCloseImport = () => {
    setImportVisible(false);
    void rooms.refetch();
  };

  const importButton = canManageRooms && (
    <Button size="small" onClick={() => setImportVisible(true)}>
      <UploadOutline aria-hidden="true" />
      导入抄表记录
    </Button>
  );
  return (
    <DetailPageLayout title="抄表" back="/">
      <div className={layoutStyles.listContent}>
        <div className={desktop ? layoutStyles.listFilters : styles.filters}>
          {!desktop && (
            <div className={styles.taskHeading}>
              <h2>抄表任务</h2>
              {importButton}
            </div>
          )}
          {!desktop && canViewApartments && (
            <span className={styles.fieldLabel}>公寓范围</span>
          )}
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
          {!desktop && (
            <span className={styles.fieldLabel}>未来几天到期（含已到期）</span>
          )}
          <ReadingTaskFilter value={taskFilter} onChange={setTaskFilter} />
          {desktop && importButton}
        </div>
        {!desktop && (
          <div className={styles.listHeading}>
            <h2>房间任务</h2>
            {rooms.isSuccess && <span>{rooms.data.data.total} 项</span>}
          </div>
        )}
        <AsyncContent
          loading={rooms.isLoading}
          error={rooms.error}
          empty={!tasks.length}
          emptyDescription="暂无房间抄表任务"
          onRetry={() => void rooms.refetch()}
        >
          <div className={desktop ? recordStyles.recordList : styles.taskList}>
            {tasks.map((item) => {
              const statusLabel =
                readingLabels[item.readingStatus] ?? item.readingStatus;
              const statusTag = (
                <Tag
                  className={statusStyles.statusTag}
                  color={mobileStatusColor(item.readingStatus)}
                  fill="outline"
                >
                  {statusLabel}
                </Tag>
              );
              return (
                <ActionCard
                  key={item.taskId}
                  aria-label={`${taskName(item)} ${item.month} 抄表任务`}
                  aria-haspopup={canManageRooms ? 'dialog' : undefined}
                  onOpen={canManageRooms ? () => setTask(item) : undefined}
                >
                  {!desktop ? (
                    <article>
                      <div className={styles.taskHeading}>
                        <div>
                          <span className={styles.fieldLabel}>
                            {item.apartmentName} · {item.month}
                          </span>
                          <h3>{item.roomNo} 房间</h3>
                        </div>
                        {statusTag}
                      </div>
                      <dl className={styles.readings}>
                        <div>
                          <dt>上期水表</dt>
                          <dd>
                            {item.previousWaterValue == null
                              ? '待补录'
                              : `${item.previousWaterValue} m³`}
                          </dd>
                        </div>
                        <div>
                          <dt>上期电表</dt>
                          <dd>
                            {item.previousPowerValue == null
                              ? '待补录'
                              : `${item.previousPowerValue} kWh`}
                          </dd>
                        </div>
                      </dl>
                      <div className={styles.due}>
                        <span>截止 {formatDate(item.billingDate)}</span>
                        {canManageRooms && (
                          <span>
                            录入读数 <RightOutline aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    </article>
                  ) : (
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
                        {statusTag}
                        {canManageRooms && <RightOutline aria-hidden="true" />}
                      </div>
                    </div>
                  )}
                </ActionCard>
              );
            })}
          </div>
        </AsyncContent>
      </div>
      {formTask && canManageRooms && (
        <RecordReadingForm
          task={formTask}
          transition={taskTransition}
          onClose={() => setTask(null)}
        />
      )}
      {showImport && (
        <BatchRoomReadingsPopup
          transition={importTransition}
          onClose={handleCloseImport}
        />
      )}
    </DetailPageLayout>
  );
}
