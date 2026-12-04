import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import { useNavigate } from 'react-router-dom';
import { RedoOutline, StopOutline } from 'antd-mobile-icons';
import { TextArea, Input, Button, Tag, Form, Toast } from 'antd-mobile';
import { useEffect, useState } from 'react';
import {
  useMasterLeasesControllerHandover,
  useMasterLeasesControllerGetTerminationTask,
  useMasterLeasesControllerGetLatestTerminationTask,
  useMasterLeasesControllerRetryTerminationTask,
  type ManagementHandoverDto,
  type MasterLeaseTerminationTaskDto,
  type MasterLease,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../lib/status-color';
import SheetForm from '../../../components/SheetForm';
import { getErrorMessage } from '../../../lib/format';
import fieldStyles from '../../../styles/fields.module.css';
import statusStyles from '../../../styles/status-tag.module.css';
import layoutStyles from '../../../styles/layout.module.css';
import popupStyles from '../../../styles/popup.module.css';
import recordStyles from '../../../styles/record.module.css';

const taskLabels = {
  PENDING: '待处理',
  RUNNING: '进行中',
  SUCCEEDED: '已完成',
  FAILED: '失败',
  SKIPPED: '已跳过',
};

/** 展示合同交割操作及清退任务进度。 */
export default function MasterLeaseTerminationPopup({
  lease,
  visible,
  onClose,
  onSuccess,
  canView,
}: {
  lease: MasterLease;
  visible: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  canView: boolean;
}) {
  const navigate = useNavigate();
  const [taskId, setTaskId] = useState('');
  const latestTask = useMasterLeasesControllerGetLatestTerminationTask(
    lease.id,
    { query: { enabled: canView && lease.isTerminating } },
  );
  useEffect(() => {
    const latestId = latestTask.data?.data?.taskId;
    if (latestId) setTaskId(latestId);
  }, [latestTask.data]);
  const task = useMasterLeasesControllerGetTerminationTask(taskId, {
    query: {
      enabled: !!taskId,
      refetchInterval: (result) => {
        const status = (
          result.state.data?.data as MasterLeaseTerminationTaskDto | undefined
        )?.status;
        return status === 'PENDING' || status === 'RUNNING' ? 1500 : false;
      },
    },
  });
  const retry = useMasterLeasesControllerRetryTerminationTask({
    mutation: {
      onSuccess: async () => {
        await Promise.all([task.refetch(), onSuccess()]);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const terminate = useMasterLeasesControllerHandover({
    mutation: {
      onSuccess: async () => {
        await onSuccess();
        onClose();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const taskResponse = task.data?.data ?? latestTask.data?.data;

  return (
    <ResponsivePopup
      formLayout
      label="公寓管理交割"
      visible={visible}
      onClose={onClose}
    >
      <p className={popupStyles.popupSubtitle}>
        确认后由接手房东自行管理，保留在住租约和押金、账期明细，并停止后续出账。
      </p>
      {!lease.isTerminating && (
        <SheetForm
          initialValues={{ recipient: lease.landlord?.name }}
          onFinish={(data: ManagementHandoverDto) =>
            terminate.mutate({ id: lease.id, data })
          }
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={terminate.isPending}
              disabled={terminate.isPending}
            >
              <StopOutline aria-hidden="true" />
              确认交割并停止出账
            </Button>
          }
        >
          <Form.Item
            name="recipient"
            label="接手房东"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input className={fieldStyles.fieldInput} maxLength={100} />
          </Form.Item>
          <Form.Item name="note" label="交割约定">
            <TextArea
              rows={3}
              showCount
              className={fieldStyles.fieldTextarea}
              maxLength={2000}
              placeholder="欠租、预收租金和押金的承接约定"
            />
          </Form.Item>
        </SheetForm>
      )}
      <div className={popupStyles.popupSection}>
        {lease.isTerminating && latestTask.isLoading && (
          <p className={layoutStyles.emptyHint}>正在加载清退任务进度…</p>
        )}
        {taskResponse && (
          <div className={recordStyles.recordList}>
            <strong>
              任务状态：
              <Tag
                className={statusStyles.statusTag}
                color={mobileStatusColor(taskResponse.status)}
                fill="outline"
              >
                {taskLabels[taskResponse.status] ?? taskResponse.status}
              </Tag>
            </strong>
            {taskResponse.currentStep && (
              <span>
                {taskResponse.currentStep === 'WAITING_FOR_SETTLEMENT'
                  ? '待人工结清'
                  : taskResponse.currentStep}
              </span>
            )}
            {taskResponse.error && (
              <span className={recordStyles.recordRowDescription}>
                {taskResponse.error}
              </span>
            )}
            {taskResponse.steps.map((step) => (
              <div className={recordStyles.recordRow} key={step.stepKey}>
                <span>
                  {step.roomNo ?? '房东合同'} ·
                  <Tag
                    className={statusStyles.statusTag}
                    color={mobileStatusColor(step.status)}
                    fill="outline"
                  >
                    {taskLabels[step.status] ?? step.status}
                  </Tag>
                </span>
                {taskResponse.currentStep === 'WAITING_FOR_SETTLEMENT' &&
                  step.status === 'RUNNING' &&
                  step.leaseId && (
                    <Button
                      size="small"
                      fill="none"
                      color="primary"
                      onClick={() => void navigate(`/leases/${step.leaseId}`)}
                    >
                      办理退租结算
                    </Button>
                  )}
                {step.error && (
                  <span className={recordStyles.recordRowDescription}>
                    {step.error}
                  </span>
                )}
              </div>
            ))}
            {taskResponse.status === 'FAILED' && (
              <Button
                size="small"
                loading={retry.isPending}
                disabled={retry.isPending}
                onClick={() => retry.mutate({ taskId })}
              >
                <RedoOutline aria-hidden="true" />
                重试清退任务
              </Button>
            )}
          </div>
        )}
      </div>
    </ResponsivePopup>
  );
}
