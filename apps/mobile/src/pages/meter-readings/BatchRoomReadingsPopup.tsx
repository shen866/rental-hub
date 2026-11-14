import { Button, Form, Input, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  getMeterReadingsControllerListTasksQueryKey,
  useMeterReadingsControllerRecordBatch,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import { formatDate, getErrorMessage } from '../../lib/format';

/** 手机端为多个房间分表任务一次录入读数，并保留逐任务失败结果。 */
export default function BatchRoomReadingsPopup({
  tasks,
  onClose,
}: {
  tasks: MeterReadingTaskDto[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [results, setResults] = useState<
    Array<{ taskId: string; success: boolean; error?: string }>
  >([]);
  const mutation = useMeterReadingsControllerRecordBatch({
    mutation: {
      onSuccess: async (response) => {
        const nextResults = response.data.map((result, index) => ({
          taskId: tasks[index].taskId,
          success: result.success,
          error: result.error,
        }));
        setResults(nextResults);
        const successCount = nextResults.filter((item) => item.success).length;
        const failureCount = nextResults.length - successCount;
        if (successCount > 0) {
          await queryClient.invalidateQueries({
            queryKey: getMeterReadingsControllerListTasksQueryKey(),
            refetchType: 'none',
          });
        }
        if (failureCount === 0) {
          Toast.show({
            icon: 'success',
            content: `已录入 ${successCount} 条读数`,
          });
          onClose();
        } else {
          Toast.show({
            icon: 'fail',
            content: `成功 ${successCount} 条，失败 ${failureCount} 条；修正后可重试`,
          });
        }
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: Record<string, string>) => {
    const readings = tasks.map((task) => ({
      roomId: task.roomId,
      leaseId: task.leaseId,
      month: task.month,
      waterValue: Number(values[`water-${task.taskId}`]),
      powerValue: Number(values[`power-${task.taskId}`]),
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
    }));
    mutation.mutate({ data: { readings } });
  };
  const resultByTask = new Map(
    results.map((result) => [result.taskId, result]),
  );

  return (
    <Popup
      visible
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName="bottom-sheet-body bottom-sheet-body-detail"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">批量录入房间读数</h2>
        <p className="popup-subtitle">
          共 {tasks.length} 项任务，逐项独立保存；失败项修正后可再次提交。
        </p>
        <Form
          onFinish={submit}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
              disabled={mutation.isPending}
            >
              提交批量读数
            </Button>
          }
        >
          {tasks.map((task) => {
            const result = resultByTask.get(task.taskId);
            const failed = result?.success === false;
            return (
              <section className="popup-section" key={task.taskId}>
                <strong>
                  {task.apartmentName} · {task.roomNo} · {task.month}
                </strong>
                <p className="record-row-description">
                  上期水表 {task.previousWaterValue ?? '未记录'} · 电表{' '}
                  {task.previousPowerValue ?? '未记录'} · 出账{' '}
                  {formatDate(task.billingDate)}
                </p>
                {result && (
                  <p className="record-row-description">
                    {result.success ? '录入成功' : `录入失败：${result.error}`}
                  </p>
                )}
                <Form.Item
                  name={`water-${task.taskId}`}
                  label="本期水表读数"
                  initialValue={
                    failed ? undefined : (task.previousWaterValue ?? undefined)
                  }
                  rules={[{ required: true, message: '请填写水表读数' }]}
                >
                  <Input type="number" inputMode="decimal" min={0} />
                </Form.Item>
                <Form.Item
                  name={`power-${task.taskId}`}
                  label="本期电表读数"
                  initialValue={
                    failed ? undefined : (task.previousPowerValue ?? undefined)
                  }
                  rules={[{ required: true, message: '请填写电表读数' }]}
                >
                  <Input type="number" inputMode="decimal" min={0} />
                </Form.Item>
              </section>
            );
          })}
          <Form.Item name="note" label="备注（所有任务共用）">
            <Input placeholder="选填" />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
