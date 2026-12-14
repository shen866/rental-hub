import { CheckOutline } from 'antd-mobile-icons';
import { TextArea, Input, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMeterReadingsControllerListTasksQueryKey,
  useMeterReadingsControllerRecord,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import Selector from '../../components/Selector';
import Form from '../../components/Form';
import DescriptionList from '../../components/DescriptionList/DescriptionList';
import type { PopupTransition } from '../../hooks/usePopupTarget';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import { getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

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

/** 录入单个房间的水电读数及换表信息。 */
export default function RecordReadingForm({
  task,
  onClose,
  transition,
}: {
  task: MeterReadingTaskDto;
  transition?: PopupTransition;
  onClose: () => void;
}) {
  const standalone = !transition;
  const { user } = useAuth();
  const client = useQueryClient();
  const [waterTransitionKind, setWaterTransitionKind] = useState('NORMAL');
  const [powerTransitionKind, setPowerTransitionKind] = useState('NORMAL');
  /** 保存后刷新房间分表任务。 */
  const afterRecord = async () => {
    Toast.show({ icon: 'success', content: '水电读数已保存' });
    onClose();
    await client.invalidateQueries({
      queryKey: getMeterReadingsControllerListTasksQueryKey(),
    });
  };
  const roomsMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: afterRecord,
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  /** 将读数和衔接信息提交到房间抄表接口。 */
  const save = (values: ReadingForm) => {
    if (roomsMutation.isPending) return;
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

    roomsMutation.mutate({
      data: { ...data, roomId: task.roomId, leaseId: task.leaseId },
    });
  };
  const isPending = roomsMutation.isPending;
  const canConfirmTransition = hasPermission(user, 'meter:transition_confirm');

  const submitButton = (
    <Form.Submit
      size={standalone ? 'middle' : 'small'}
      block={standalone}
      color="primary"

      loading={isPending}
      disabled={isPending}
    >
      <CheckOutline aria-hidden="true" />
      保存并重算
    </Form.Submit>
  );
  const fields = (
    <>
      <section className="py-3 px-4 bg-surface border border-solid border-line rounded-ui-card">
        <strong>
          {task.apartmentName} · {task.roomNo}
        </strong>
        <DescriptionList
          layout="stacked"
          mobileColumns={2}
          className="p-3 my-2 rounded-field bg-(--adm-color-fill-content) [&_dd]:font-semibold"
          items={[
            {
              label: '上期水表读数',
              value: task.previousWaterValue ?? '未记录',
            },
            {
              label: '上期电表读数',
              value: task.previousPowerValue ?? '未记录',
            },
          ]}
        />
      </section>
      <Form
        className={standalone ? 'card-frame bg-surface py-3' : undefined}
        key={task.taskId}
        initialValues={{
          waterValue: '',
          powerValue: '',
          waterTransitionKind: ['NORMAL'],
          powerTransitionKind: ['NORMAL'],
        }}
        onFinish={save}
        footer={submitButton}
      >
        <Form.Item label="抄表月份">
          <span>{task.month}</span>
        </Form.Item>
        <Form.Item
          name="waterValue"
          label="本期水表读数"
          rules={[{ required: true }]}
        >
          <Input
            className="field-input"
            type="number"
            inputMode="decimal"
            min={0}
          />
        </Form.Item>
        {canConfirmTransition && (
          <>
            <Form.Item name="waterTransitionKind" label="水表读数衔接">
              <Selector
                className="field-selector"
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
                <div className="form-field-pair">
                  <Form.Item
                    name="waterOldFinalValue"
                    label="旧水表终值 / 回零边界"
                    rules={[{ required: true, message: '请填写旧表终值' }]}
                  >
                    <Input
                      className="field-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                    />
                  </Form.Item>
                  <Form.Item
                    name="waterNewInitialValue"
                    label="新水表起值（回零填 0）"
                    rules={[{ required: true, message: '请填写新表起值' }]}
                  >
                    <Input
                      className="field-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                    />
                  </Form.Item>
                </div>
                <Form.Item
                  name="waterTransitionReason"
                  label="水表换表 / 回零原因"
                  rules={[{ required: true, message: '请填写原因' }]}
                >
                  <TextArea
                    rows={3}
                    showCount
                    className="field-textarea"
                    maxLength={500}
                  />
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
          <Input
            className="field-input"
            type="number"
            inputMode="decimal"
            min={0}
          />
        </Form.Item>
        {canConfirmTransition && (
          <>
            <Form.Item name="powerTransitionKind" label="电表读数衔接">
              <Selector
                className="field-selector"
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
                <div className="form-field-pair">
                  <Form.Item
                    name="powerOldFinalValue"
                    label="旧电表终值 / 回零边界"
                    rules={[{ required: true, message: '请填写旧表终值' }]}
                  >
                    <Input
                      className="field-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                    />
                  </Form.Item>
                  <Form.Item
                    name="powerNewInitialValue"
                    label="新电表起值（回零填 0）"
                    rules={[{ required: true, message: '请填写新表起值' }]}
                  >
                    <Input
                      className="field-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                    />
                  </Form.Item>
                </div>
                <Form.Item
                  name="powerTransitionReason"
                  label="电表换表 / 回零原因"
                  rules={[{ required: true, message: '请填写原因' }]}
                >
                  <TextArea
                    rows={3}
                    showCount
                    className="field-textarea"
                    maxLength={500}
                  />
                </Form.Item>
              </>
            )}
          </>
        )}
        <Form.Item name="note" label="备注">
          <TextArea rows={3} showCount className="field-textarea" />
        </Form.Item>
      </Form>
    </>
  );
  return standalone ? (
    fields
  ) : (
    <FullPageTaskLayout
      {...transition}
      label="录入水电读数"
      onClose={isPending ? undefined : onClose}
    >
      {fields}
    </FullPageTaskLayout>
  );
}
