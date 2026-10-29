import { Button, List, ProgressBar, Toast } from 'antd-mobile';
import { useEffect, useRef } from 'react';
import {
  useMasterLeasesControllerGetTerminationTask,
  useMasterLeasesControllerRetryTerminationTask,
} from '@rental-hub/api-client';
import { errorMessage } from '../../lib/format';

/** 轮询强制清退任务直至终态，刷新页面后也可按 taskId 恢复进度。 */
export default function TerminationTaskPanel({
  taskId,
  onSettled,
}: {
  taskId: string;
  onSettled: () => void;
}) {
  const settled = useRef(false);
  const query = useMasterLeasesControllerGetTerminationTask(taskId, {
    query: {
      refetchInterval: (current) => {
        const task = current.state.data?.data;
        return task && ['SUCCEEDED', 'FAILED'].includes(task.status)
          ? false
          : 1000;
      },
    },
  });
  const task = query.data?.data || undefined;
  const retry = useMasterLeasesControllerRetryTerminationTask({
    mutation: {
      onSuccess() {
        settled.current = false;
        void query.refetch();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  useEffect(() => {
    if (
      !task ||
      settled.current ||
      !['SUCCEEDED', 'FAILED'].includes(task.status)
    )
      return;
    settled.current = true;
    onSettled();
  }, [task, onSettled]);
  const steps = task?.steps ?? [];
  const finished = steps.filter((step) =>
    ['SUCCEEDED', 'SKIPPED'].includes(step.status),
  ).length;
  return (
    <section className="contract-panel">
      <h2>强制清退进度 · {task?.status ?? '加载中'}</h2>
      <ProgressBar
        percent={steps.length ? Math.round((finished / steps.length) * 100) : 0}
      />
      {task?.error && <p className="danger-text">{task.error}</p>}
      {task?.status === 'FAILED' && (
        <Button
          color="danger"
          loading={retry.isPending}
          onClick={() => retry.mutate({ taskId })}
        >
          重试失败任务
        </Button>
      )}
      <List>
        {steps.map((step) => (
          <List.Item
            key={step.stepKey}
            description={`${step.status}${step.error ? ` · ${step.error}` : ''}`}
          >
            {step.stepType === 'MASTER_LEASE'
              ? '拿房合同终止'
              : `租约退租 · ${step.roomNo ?? step.leaseId}`}
          </List.Item>
        ))}
      </List>
    </section>
  );
}
