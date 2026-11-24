import ActionButton from '../../components/ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import { Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMasterMeterReadingTasksControllerListTasksQueryKey,
  getMeterReadingsControllerListTasksQueryKey,
  useMasterMeterReadingsControllerRecord,
  useMeterReadingsControllerRecord,
  type MasterLeaseReadingTaskDto,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import popupStyles from '../../styles/popup.module.css';
type ReadingTask = MeterReadingTaskDto | MasterLeaseReadingTaskDto;
type ReadingForm = {
  waterValue: string;
  powerValue: string;
  waterTransitionKind: string[];
  powerTransitionKind: string[];
  waterOldFinalValue?: string;
  waterNewInitialValue?: string;
  waterTransitionReason?: string;
  powerOldFinalValue?: string;
  powerNewInitialValue?: string;
  powerTransitionReason?: string;
  note?: string;
};

const transitionOptions = [
  { label: '正常抄表', value: 'NORMAL' },
  { label: '换表', value: 'REPLACEMENT' },
  { label: '回零', value: 'RESET' },
];

/** 录入单个房间或公寓的水电读数及换表信息。 */
export default function RecordReadingPopup({
  task,
  onClose,
}: {
  task: ReadingTask;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [waterTransitionKind, setWaterTransitionKind] = useState('NORMAL');
  const [powerTransitionKind, setPowerTransitionKind] = useState('NORMAL');
  /** 保存后刷新房间分表与公寓总表任务。 */
  const afterRecord = async () => {
    onClose();
    await Promise.all([
      client.invalidateQueries({
        queryKey: getMeterReadingsControllerListTasksQueryKey(),
      }),
      client.invalidateQueries({
        queryKey: getMasterMeterReadingTasksControllerListTasksQueryKey(),
      }),
    ]);
  };
  const roomsMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: afterRecord,
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const masterMutation = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess: afterRecord,
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  /** 将读数和衔接信息提交到对应的房间或总表接口。 */
  const save = (values: ReadingForm) => {
    const transition = (
      kind: string,
      oldFinalValue?: string,
      newInitialValue?: string,
      reason?: string,
    ) =>
      kind === 'NORMAL'
        ? undefined
        : {
            kind: kind as 'REPLACEMENT' | 'RESET',
            oldFinalValue: Number(oldFinalValue),
            newInitialValue: Number(newInitialValue),
            reason: reason?.trim() ?? '',
          };
    const data = {
      month: task.month,
      waterValue: Number(values.waterValue),
      powerValue: Number(values.powerValue),
      waterTransition: transition(
        values.waterTransitionKind?.[0] ?? 'NORMAL',
        values.waterOldFinalValue,
        values.waterNewInitialValue,
        values.waterTransitionReason,
      ),
      powerTransition: transition(
        values.powerTransitionKind?.[0] ?? 'NORMAL',
        values.powerOldFinalValue,
        values.powerNewInitialValue,
        values.powerTransitionReason,
      ),
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
    };
    if ('roomNo' in task) {
      roomsMutation.mutate({
        data: { ...data, roomId: task.roomId, leaseId: task.leaseId },
      });
    } else {
      masterMutation.mutate({ id: task.masterLeaseId, data });
    }
  };
  const isPending = roomsMutation.isPending || masterMutation.isPending;
  const canConfirmTransition = hasPermission(user, 'meter:transition_confirm');
  const showTransitions = Boolean(!('roomNo' in task) || canConfirmTransition);

  return (
    <Popup
      visible
      onClose={() => onClose()}
      onMaskClick={() => onClose()}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>录入水电读数</h2>
        <p className={popupStyles.popupSubtitle}>
          {'roomNo' in task
            ? `${task.apartmentName} · ${task.roomNo}`
            : task.apartmentName}{' '}
          · 上期水 {task.previousWaterValue ?? '未记录'} · 电{' '}
          {task.previousPowerValue ?? '未记录'}
        </p>
        <Form
          key={task.taskId}
          initialValues={{
            waterValue: '',
            powerValue: '',
            waterTransitionKind: ['NORMAL'],
            powerTransitionKind: ['NORMAL'],
          }}
          onFinish={save}
          footer={
            <ActionButton
              icon={<CheckOutline />}
              block
              color="primary"
              type="submit"
              loading={isPending}
              disabled={isPending}
            >
              {'roomNo' in task ? '保存并重算' : '保存读数'}
            </ActionButton>
          }
        >
          <Form.Item label="抄表月份">
            <span>{task.month}</span>
          </Form.Item>
          <Form.Item
            name="waterValue"
            label="本期水表读数"
            rules={[{ required: true }]}
          >
            <Input type="number" inputMode="decimal" min={0} />
          </Form.Item>
          {showTransitions && (
            <>
              <Form.Item name="waterTransitionKind" label="水表读数衔接">
                <Selector
                  options={transitionOptions}
                  value={[waterTransitionKind]}
                  onChange={(value) =>
                    setWaterTransitionKind(value[0] ?? 'NORMAL')
                  }
                  columns={3}
                />
              </Form.Item>
              {waterTransitionKind !== 'NORMAL' && (
                <>
                  <Form.Item
                    name="waterOldFinalValue"
                    label="旧水表终值 / 回零边界"
                    rules={[{ required: true, message: '请填写旧表终值' }]}
                  >
                    <Input type="number" inputMode="decimal" min={0} />
                  </Form.Item>
                  <Form.Item
                    name="waterNewInitialValue"
                    label="新水表起值（回零填 0）"
                    rules={[{ required: true, message: '请填写新表起值' }]}
                  >
                    <Input type="number" inputMode="decimal" min={0} />
                  </Form.Item>
                  <Form.Item
                    name="waterTransitionReason"
                    label="水表换表 / 回零原因"
                    rules={[{ required: true, message: '请填写原因' }]}
                  >
                    <Input maxLength={500} />
                  </Form.Item>
                </>
              )}
            </>
          )}
          <Form.Item
            name="powerValue"
            label="本期电表读数"
            rules={[{ required: true }]}
          >
            <Input type="number" inputMode="decimal" min={0} />
          </Form.Item>
          {showTransitions && (
            <>
              <Form.Item name="powerTransitionKind" label="电表读数衔接">
                <Selector
                  options={transitionOptions}
                  value={[powerTransitionKind]}
                  onChange={(value) =>
                    setPowerTransitionKind(value[0] ?? 'NORMAL')
                  }
                  columns={3}
                />
              </Form.Item>
              {powerTransitionKind !== 'NORMAL' && (
                <>
                  <Form.Item
                    name="powerOldFinalValue"
                    label="旧电表终值 / 回零边界"
                    rules={[{ required: true, message: '请填写旧表终值' }]}
                  >
                    <Input type="number" inputMode="decimal" min={0} />
                  </Form.Item>
                  <Form.Item
                    name="powerNewInitialValue"
                    label="新电表起值（回零填 0）"
                    rules={[{ required: true, message: '请填写新表起值' }]}
                  >
                    <Input type="number" inputMode="decimal" min={0} />
                  </Form.Item>
                  <Form.Item
                    name="powerTransitionReason"
                    label="电表换表 / 回零原因"
                    rules={[{ required: true, message: '请填写原因' }]}
                  >
                    <Input maxLength={500} />
                  </Form.Item>
                </>
              )}
            </>
          )}
          <Form.Item name="note" label="备注">
            <Input />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
