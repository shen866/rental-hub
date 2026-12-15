import { BusinessLink } from '../../../lib/businessRoutes';
import Form from '../../../components/Form';

import { useState } from 'react';
import { useMeterReadingsControllerListTasks } from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import usePageBack from '../../../hooks/usePageBack';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import RoomPicker from '../../rooms/RoomPicker';
import RecordReadingForm from '../RecordReadingForm';
import { DEFAULT_READING_TASK_QUERY } from '../reading-task-query';

/** 从工作台直接录入读数，房间和月份共同确定抄表任务。 */
export default function RecordReadingPage() {
  const { user } = useAuth();
  const goBack = usePageBack();
  const [selection, setSelection] = useState<string[]>([]);
  const canRecord =
    hasPermission(user, 'bill:view') && hasPermission(user, 'meter:record');
  const query = useMeterReadingsControllerListTasks(
    DEFAULT_READING_TASK_QUERY,
    {
      query: { enabled: canRecord },
    },
  );
  const tasks = query.data?.data.items ?? [];
  const task =
    tasks.length === 1
      ? tasks[0]
      : tasks.find((item) => item.taskId === selection[0]);

  return (
    <DetailPageLayout desktopDrawer title="水电录入" back="/dashboard">
      {canRecord ? (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={tasks.length === 0}
          emptyDescription="当前没有待录入的抄表任务"
          emptyAction={
            <BusinessLink
              className="inline-flex min-h-11 items-center rounded-field px-4 text-brand-ink bg-surface-info no-underline"
              to="/meter-readings"
              replace
            >
              调整抄表日期范围
            </BusinessLink>
          }
          onRetry={() => void query.refetch()}
        >
          {tasks.length > 1 && (
            <Form className="card-frame bg-surface py-3">
              <Form.Item label="抄表房间">
                <RoomPicker
                  title="房间及月份"
                  placeholder="选择房间及月份"
                  rooms={tasks.map((item) => ({
                    id: item.taskId,
                    roomNo: item.roomNo,
                    apartmentId: item.apartmentId,
                    apartmentName: item.apartmentName,
                    floor: item.floor,
                    status: item.roomStatus,
                    detail: item.month,
                  }))}
                  value={selection}
                  onChange={setSelection}
                />
              </Form.Item>
            </Form>
          )}
          {task && (
            <RecordReadingForm
              key={task.taskId}
              task={task}
              onClose={() => goBack('/dashboard')}
            />
          )}
        </AsyncContent>
      ) : (
        <p>当前账号没有录入水电读数的权限。</p>
      )}
    </DetailPageLayout>
  );
}
