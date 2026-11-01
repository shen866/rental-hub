import { Button, Form, TextArea, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useMeterReadingsControllerRecordBatch,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type BatchDraft = { note?: string } & Record<
  string,
  { water?: number | null; power?: number | null } | string | undefined
>;

/** 一次提交所选任务，保留失败行供修正后重提；成功任务由后端幂等处理。 */
export default function BatchReadingSheet({
  tasks,
  open,
  onClose,
  onSaved,
}: {
  tasks: MeterReadingTaskDto[];
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<BatchDraft>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const batch = useMeterReadingsControllerRecordBatch({
    mutation: {
      onSuccess(response) {
        const nextErrors: Record<string, string> = {};
        let saved = 0;
        response.data.forEach((result) => {
          if (result.success) saved += 1;
          else if (result.error) nextErrors[result.roomId] = result.error;
        });
        setErrors(nextErrors);
        if (saved) onSaved();
        if (!Object.keys(nextErrors).length) {
          Toast.show(`已录入 ${saved} 项任务`);
          onClose();
        } else
          Toast.show(
            `成功 ${saved} 项，失败 ${Object.keys(nextErrors).length} 项`,
          );
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const initialValues = Object.fromEntries(
    tasks.map((task) => [
      task.taskId,
      { water: task.previousWaterValue, power: task.previousPowerValue },
    ]),
  );
  return (
    <FormSheet
      open={open}
      form={form}
      title={tasks.length === 1 ? '录入读数' : `批量录入 ${tasks.length} 项`}
      submitText={tasks.length === 1 ? '保存读数' : '提交全部'}
      loading={batch.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialValues}
        onFinish={(values: BatchDraft) =>
          batch.mutate({
            data: {
              readings: tasks.map((task) => {
                const row = values[task.taskId] as {
                  water?: number | null;
                  power?: number | null;
                };
                return {
                  roomId: task.roomId,
                  leaseId: task.leaseId,
                  month: task.month,
                  waterValue: row.water ?? 0,
                  powerValue: row.power ?? 0,
                  note:
                    typeof values.note === 'string' ? values.note : undefined,
                };
              }),
            },
          })
        }
      >
        {tasks.map((task) => (
          <section key={task.taskId} className="contract-panel">
            <strong>
              {task.apartmentName} · {task.roomNo} · {task.month}
            </strong>
            <Form.Item
              name={[task.taskId, 'water']}
              label="水表读数"
              rules={[{ required: true }]}
            >
              <NumberInput min={0} />
            </Form.Item>
            <Form.Item
              name={[task.taskId, 'power']}
              label="电表读数"
              rules={[{ required: true }]}
            >
              <NumberInput min={0} />
            </Form.Item>
            {errors[task.roomId] && (
              <p className="danger-text">{errors[task.roomId]}</p>
            )}
          </section>
        ))}
        <Form.Item name="note" label="共用备注">
          <TextArea rows={2} maxLength={500} />
        </Form.Item>
        <Button fill="none" onClick={onClose}>
          取消
        </Button>
      </Form>
    </FormSheet>
  );
}
