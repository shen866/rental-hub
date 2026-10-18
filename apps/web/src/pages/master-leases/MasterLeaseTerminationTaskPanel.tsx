import { useEffect, useRef } from 'react';
import {
  Alert,
  Button,
  Card,
  List,
  Progress,
  Space,
  Steps,
  Tag,
  Typography,
} from 'antd';
import {
  useMasterLeasesControllerGetTerminationTask,
  useMasterLeasesControllerRetryTerminationTask,
} from '@rental-hub/api-client';
import type { MasterLeaseTerminationTaskDto } from '@rental-hub/api-client';
import {
  enumLabel,
  MASTER_LEASE_TERMINATION_STEP_STATUS,
  MASTER_LEASE_TERMINATION_TASK_STATUS,
} from '../../constants/enums';
import { useErrorMessage } from '../../lib/http';

const TERMINAL_TASK_STATUSES = new Set(['SUCCEEDED', 'FAILED']);

function isTerminal(task: MasterLeaseTerminationTaskDto | undefined): boolean {
  return !!task && TERMINAL_TASK_STATUSES.has(task.status);
}

function stepProgressStatus(
  status: string,
): 'wait' | 'process' | 'finish' | 'error' {
  if (status === 'SUCCEEDED' || status === 'SKIPPED') return 'finish';
  if (status === 'FAILED') return 'error';
  if (status === 'RUNNING') return 'process';
  return 'wait';
}

/** 强制清退任务进度：整体状态、逐租约步骤、失败原因与重试 */
export function MasterLeaseTerminationTaskPanel({
  taskId,
  onSettled,
}: {
  taskId: string;
  /** 任务成功或失败后回调，供宿主刷新合同/公寓/租约/应付/押金 */
  onSettled?: (task: MasterLeaseTerminationTaskDto) => void;
}) {
  const showError = useErrorMessage();
  const settledRef = useRef<string | null>(null);

  const taskQuery = useMasterLeasesControllerGetTerminationTask(taskId, {
    query: {
      refetchInterval: (query) =>
        isTerminal(
          query.state.data?.data as unknown as
            MasterLeaseTerminationTaskDto | undefined,
        )
          ? false
          : 1000,
    },
  });
  const task = taskQuery.data?.data as
    MasterLeaseTerminationTaskDto | undefined;

  const retryMutation = useMasterLeasesControllerRetryTerminationTask({
    mutation: {
      onSuccess: () => {
        settledRef.current = null;
        void taskQuery.refetch();
      },
      onError: (err) => {
        showError(err);
      },
    },
  });

  useEffect(() => {
    if (!task || settledRef.current === task.taskId) return;
    if (task.status !== 'SUCCEEDED' && task.status !== 'FAILED') return;
    settledRef.current = task.taskId;
    onSettled?.(task);
  }, [task, onSettled]);

  const steps = task?.steps ?? [];
  const finished = steps.filter(
    (step) => step.status === 'SUCCEEDED' || step.status === 'SKIPPED',
  ).length;
  const percent = steps.length
    ? Math.round((finished / steps.length) * 100)
    : 0;
  const currentIndex = steps.findIndex(
    (step) => step.status !== 'SUCCEEDED' && step.status !== 'SKIPPED',
  );

  return (
    <Card
      title="强制清退进度"
      extra={
        task ? (
          <Tag
            color={
              MASTER_LEASE_TERMINATION_TASK_STATUS[task.status]?.color ??
              'default'
            }
          >
            {enumLabel(MASTER_LEASE_TERMINATION_TASK_STATUS, task.status)}
          </Tag>
        ) : null
      }
    >
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Progress
          percent={percent}
          status={
            task?.status === 'FAILED'
              ? 'exception'
              : task?.status === 'SUCCEEDED'
                ? 'success'
                : 'active'
          }
        />
        {task?.error || task?.status === 'FAILED' ? (
          <Alert
            type="error"
            showIcon
            message="清退执行失败"
            description={task?.error ?? '请查看失败步骤后重试'}
            action={
              <Button
                size="small"
                danger
                loading={retryMutation.isPending}
                onClick={() => retryMutation.mutate({ taskId })}
              >
                重试
              </Button>
            }
          />
        ) : null}
        {steps.length > 0 ? (
          <Steps
            direction="vertical"
            size="small"
            current={currentIndex < 0 ? steps.length : currentIndex}
            items={steps.map((step) => ({
              title:
                step.stepType === 'MASTER_LEASE'
                  ? '拿房合同终止'
                  : `租约退租${step.roomNo ? ` · ${step.roomNo}` : ''}`,
              status: stepProgressStatus(step.status),
              description: (
                <Space direction="vertical" size={2}>
                  <span>
                    {enumLabel(
                      MASTER_LEASE_TERMINATION_STEP_STATUS,
                      step.status,
                    )}
                  </span>
                  {step.error ? (
                    <Typography.Text type="danger">
                      {step.error}
                    </Typography.Text>
                  ) : null}
                </Space>
              ),
            }))}
          />
        ) : null}
        <List
          size="small"
          bordered
          dataSource={steps}
          locale={{ emptyText: '任务准备中…' }}
          renderItem={(step) => (
            <List.Item>
              <Space wrap>
                <span>
                  {step.stepType === 'MASTER_LEASE'
                    ? '拿房合同'
                    : `房间 ${step.roomNo ?? step.leaseId ?? '-'}`}
                </span>
                <Tag
                  color={
                    MASTER_LEASE_TERMINATION_STEP_STATUS[step.status]?.color ??
                    'default'
                  }
                >
                  {enumLabel(MASTER_LEASE_TERMINATION_STEP_STATUS, step.status)}
                </Tag>
                {step.checkoutId ? (
                  <span>验收单 {step.checkoutId.slice(0, 8)}</span>
                ) : null}
              </Space>
            </List.Item>
          )}
        />
      </Space>
    </Card>
  );
}
