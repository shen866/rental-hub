import { Link } from 'react-router-dom';
import { Alert, Button } from 'antd';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMasterLeasesControllerGetByIdQueryKey,
  useMasterLeasesControllerGetLatestTerminationTask,
  useMasterLeasesControllerRetryTerminationTask,
} from '@rental-hub/api-client';
import { getErrorMessage, useErrorMessage } from '../../lib/http';

const POLL_INTERVAL_MS = 1500;
const labels = {
  PENDING: '等待执行',
  RUNNING: '执行中',
  FAILED: '执行失败',
  SUCCEEDED: '已完成',
};

/** 恢复合同的最新清退任务，在执行期间刷新进度。 */
export default function TerminationProgress({
  id,
  canManage,
}: {
  id: string;
  canManage: boolean;
}) {
  const client = useQueryClient();
  const onError = useErrorMessage();
  const query = useMasterLeasesControllerGetLatestTerminationTask(id, {
    query: {
      refetchInterval: ({ state }) => {
        const task = state.data?.data;
        const status = task && task.status;
        return status === 'RUNNING' || status === 'PENDING'
          ? POLL_INTERVAL_MS
          : false;
      },
    },
  });
  const task = query.data?.data || null;
  useEffect(() => {
    if (task?.status === 'SUCCEEDED')
      void client.invalidateQueries({
        queryKey: getMasterLeasesControllerGetByIdQueryKey(id),
      });
  }, [client, id, task?.status]);
  const retry = useMasterLeasesControllerRetryTerminationTask({
    mutation: {
      onError,
      onSuccess: async () => {
        await query.refetch();
      },
    },
  });
  if (query.error)
    return (
      <Alert
        type="error"
        title={getErrorMessage(query.error)}
        action={
          <Button onClick={() => void query.refetch()}>重新加载任务</Button>
        }
      />
    );
  if (!task) return null;
  const waitingStep =
    task.currentStep === 'WAITING_FOR_SETTLEMENT'
      ? task.steps.find((step) => step.status === 'RUNNING' && step.leaseId)
      : undefined;
  const done = task.steps.filter(
    (step) => step.status === 'SUCCEEDED' || step.status === 'SKIPPED',
  ).length;
  return (
    <Alert
      showIcon
      type={
        task.status === 'FAILED'
          ? 'error'
          : task.status === 'SUCCEEDED'
            ? 'success'
            : waitingStep || task.status === 'PENDING'
              ? 'warning'
              : 'info'
      }
      title={`强制清退 · ${waitingStep ? '待人工结清' : labels[task.status]}`}
      description={task.error ?? `已完成 ${done} / ${task.steps.length} 个步骤`}
      action={
        waitingStep?.leaseId ? (
          <Link to={`/leases/${waitingStep.leaseId}`}>
            办理{waitingStep.roomNo}房退租结算
          </Link>
        ) : (
          task.status === 'FAILED' &&
          canManage && (
            <Button
              loading={retry.isPending}
              onClick={() => retry.mutate({ taskId: task.taskId })}
            >
              重试清退
            </Button>
          )
        )
      }
    />
  );
}
