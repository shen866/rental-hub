import { Link } from 'react-router-dom';
import { RedoOutline, StopOutline } from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import { Dialog, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useEffect, useState } from 'react';
import {
  useMasterLeasesControllerForceTerminate,
  useMasterLeasesControllerGetTerminationTask,
  useMasterLeasesControllerGetLatestTerminationTask,
  useMasterLeasesControllerRetryTerminationTask,
  useMasterLeasesControllerTerminate,
  type ForceTerminateMasterLeaseResultDto,
  type MasterLeaseTerminationTaskDto,
  type MasterLease,
  type TerminateMasterLeaseDto,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

const methods = Object.entries(paymentMethodLabels).map(([value, label]) => ({
  value,
  label,
}));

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
  const [taskId, setTaskId] = useState('');
  const [mode, setMode] = useState<'terminate' | 'force'>('terminate');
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
  const forceTerminate = useMasterLeasesControllerForceTerminate({
    mutation: {
      onSuccess: async (result) => {
        const response = result.data as ForceTerminateMasterLeaseResultDto;
        setTaskId(response.taskId);
        await onSuccess();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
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
  const terminate = useMasterLeasesControllerTerminate({
    mutation: {
      onSuccess: async () => {
        await onSuccess();
        onClose();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: {
    inspectionNote?: string;
    damageDeduction?: string;
    paymentAmount?: string;
    paymentMethod?: string[];
    recoverMethod?: string[];
  }) => {
    if (values.paymentAmount !== undefined && values.paymentAmount !== '') {
      if (Number(values.paymentAmount) <= 0) {
        Toast.show({ icon: 'fail', content: '现场结清金额必须大于 0' });
        return;
      }
      if (!values.paymentMethod?.[0]) {
        Toast.show({ icon: 'fail', content: '现场结清时必须选择付款方式' });
        return;
      }
    }
    const data: TerminateMasterLeaseDto = {
      ...(values.inspectionNote?.trim()
        ? { inspectionNote: values.inspectionNote.trim() }
        : {}),
      ...(values.damageDeduction !== undefined && values.damageDeduction !== ''
        ? { damageDeduction: Number(values.damageDeduction) }
        : {}),
      ...(values.paymentAmount !== undefined && values.paymentAmount !== ''
        ? { paymentAmount: Number(values.paymentAmount) }
        : {}),
      ...(values.paymentMethod?.[0]
        ? {
            paymentMethod: values.paymentMethod[0] as NonNullable<
              TerminateMasterLeaseDto['paymentMethod']
            >,
          }
        : {}),
      ...(values.recoverMethod?.[0]
        ? {
            recoverMethod: values.recoverMethod[0] as NonNullable<
              TerminateMasterLeaseDto['recoverMethod']
            >,
          }
        : {}),
    };
    if (mode === 'force') {
      void Dialog.confirm({
        content: '强制清退会后台逐项终止该公寓的租约并完成房东退房。确认继续？',
      }).then((confirmed) => {
        if (confirmed) forceTerminate.mutate({ id: lease.id, data });
      });
      return;
    }
    terminate.mutate({ id: lease.id, data });
  };
  const taskResponse = task.data?.data ?? latestTask.data?.data;

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>拿房合同退房</h2>
        <p className={popupStyles.popupSubtitle}>
          后端会检查公寓内是否还有履约租约，并依次完成验收、应付结清和押金清算。存在履约租约时请改用强制清退流程。
        </p>
        {!lease.isTerminating && (
          <Form
            onFinish={submit}
            footer={
              <ActionButton
                icon={<StopOutline />}
                block
                color={mode === 'force' ? 'danger' : 'primary'}
                type="submit"
                loading={terminate.isPending || forceTerminate.isPending}
                disabled={terminate.isPending || forceTerminate.isPending}
              >
                {mode === 'force' ? '确认强制清退' : '确认退房'}
              </ActionButton>
            }
          >
            <Form.Item label="办理方式">
              <Selector
                value={[mode]}
                onChange={(value) => {
                  if (value[0] === 'terminate' || value[0] === 'force')
                    setMode(value[0]);
                }}
                options={[
                  { label: '普通退房', value: 'terminate' },
                  { label: '强制清退', value: 'force' },
                ]}
                columns={2}
              />
            </Form.Item>
            {mode === 'force' && (
              <p className={popupStyles.popupSubtitle}>
                后台将逐项办理公寓内的租约退租。清退损失请在退房结算页另行登记。
              </p>
            )}
            <Form.Item name="inspectionNote" label="验收说明">
              <Input placeholder="房屋和设施验收情况" />
            </Form.Item>
            <Form.Item name="damageDeduction" label="损坏扣款">
              <Input type="number" inputMode="decimal" min={0} />
            </Form.Item>
            <Form.Item name="paymentAmount" label="现场结清应付金额">
              <Input type="number" inputMode="decimal" min={0} />
            </Form.Item>
            <Form.Item name="paymentMethod" label="结清付款方式">
              <Selector options={methods} columns={3} />
            </Form.Item>
            <Form.Item name="recoverMethod" label="押金回收方式">
              <Selector options={methods} columns={3} />
            </Form.Item>
          </Form>
        )}
        <div className={popupStyles.popupSection}>
          {lease.isTerminating && latestTask.isLoading && (
            <p className={layoutStyles.emptyHint}>正在加载清退任务进度…</p>
          )}
          {taskResponse && (
            <div className={recordStyles.recordList}>
              <strong>任务状态：{taskResponse.status}</strong>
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
                    {step.roomNo ?? '房东合同'} · {step.status}
                  </span>
                  {taskResponse.currentStep === 'WAITING_FOR_SETTLEMENT' &&
                    step.status === 'RUNNING' &&
                    step.checkoutId && (
                      <Link to={`/checkouts/${step.checkoutId}`}>
                        办理退租结算
                      </Link>
                    )}
                  {step.error && (
                    <span className={recordStyles.recordRowDescription}>
                      {step.error}
                    </span>
                  )}
                </div>
              ))}
              {taskResponse.status === 'FAILED' && (
                <ActionButton
                  icon={<RedoOutline />}
                  size="small"
                  loading={retry.isPending}
                  disabled={retry.isPending}
                  onClick={() => retry.mutate({ taskId })}
                >
                  重试清退任务
                </ActionButton>
              )}
            </div>
          )}
        </div>
      </div>
    </Popup>
  );
}
