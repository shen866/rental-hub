import { useState } from 'react';
import { App, Button, Form, Input, InputNumber, Modal } from 'antd';
import type { FormListFieldData } from 'antd';
import { useMeterReadingsControllerRecordBatch } from '@rental-hub/api-client';
import type { MeterReadingTaskDto } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { formatMonth } from '../../lib/format';
import { previousReadingText, readingRegressionWarning } from './meter-reading';
import ResizableTable, {
  type ResizableColumnType,
} from '../../components/ResizableTable';

/** 批量录入表单值：备注共用，读数与应抄月份按任务行填写 */
interface BatchReadingFormValues {
  note?: string;
  readings: {
    roomId: string;
    month: string;
    waterValue?: number;
    powerValue?: number;
  }[];
}

/**
 * 待抄任务批量录入弹窗：一行一任务（含各自应抄月份）填水电读数，一次请求提交全部任务。
 * 后端逐任务独立事务、部分成功：失败行标注原因，修正后可整表重交
 * （已成功任务同月同值重交幂等）。换表/回零请改用单任务录入弹窗。
 */
export function BatchMeterReadingModal({
  tasks,
  onClose,
  onAnySaved,
}: {
  /** 打开时的待抄任务快照（父组件条件渲染，每次打开重新挂载） */
  tasks: MeterReadingTaskDto[];
  onClose: () => void;
  /** 任一任务录入成功后回调（父组件刷新待抄列表） */
  onAnySaved: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<BatchReadingFormValues>();
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  const batchMutation = useMeterReadingsControllerRecordBatch({
    mutation: {
      onSuccess: (response) => {
        const errors: Record<string, string> = {};
        let savedCount = 0;
        for (const result of response.data) {
          if (result.success) savedCount += 1;
          else if (result.error) errors[result.roomId] = result.error;
        }
        setRowErrors(errors);
        if (savedCount > 0) onAnySaved();
        if (Object.keys(errors).length === 0) {
          message.success(`已录入 ${savedCount} 条读数`);
          onClose();
        } else {
          message.warning(
            `录入完成：成功 ${savedCount} 条、失败 ${
              Object.keys(errors).length
            } 条，请修正失败行后重试`,
          );
        }
      },
      onError: showError,
    },
  });

  const handleOk = async () => {
    let values: BatchReadingFormValues | null = null;
    try {
      values = await form.validateFields();
    } catch {
      return; // 校验失败：错误信息已展示在对应输入框下
    }
    batchMutation.mutate({
      data: {
        readings: values.readings.map((row) => ({
          roomId: row.roomId,
          month: row.month,
          waterValue: row.waterValue,
          powerValue: row.powerValue,
          note: values.note || undefined,
        })),
      },
    });
  };

  const inputRule = (label: string, lastValue: number | null) => ({
    style: { marginBottom: 0 },
    rules: [
      { required: true, message: '必填' },
      readingRegressionWarning(label, lastValue),
    ],
  });

  const columns: ResizableColumnType<FormListFieldData>[] = [
    {
      title: '公寓-房间',
      key: 'room',
      width: 140,
      minWidth: 120,
      render: (_, field) => {
        const task = tasks[field.key];
        return (
          <>
            {/* 隐藏字段注册归属与月份，使 validateFields 返回值携带行归属 */}
            <Form.Item name={[field.name, 'roomId']} hidden>
              <input />
            </Form.Item>
            <Form.Item name={[field.name, 'month']} hidden>
              <input />
            </Form.Item>
            {task.apartmentName}-{task.roomNo}
          </>
        );
      },
    },
    {
      title: '应抄月份',
      key: 'month',
      width: 90,
      minWidth: 90,
      render: (_, field) => formatMonth(tasks[field.key].month),
    },
    {
      title: '上期水表',
      key: 'lastWater',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, field) =>
        previousReadingText(
          tasks[field.key].previousWaterValue,
          tasks[field.key].previousWaterMonth,
        ),
    },
    {
      title: '水表读数',
      key: 'water',
      width: 130,
      minWidth: 120,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'waterValue']}
          {...inputRule('水表', tasks[field.key].previousWaterValue)}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
      ),
    },
    {
      title: '上期电表',
      key: 'lastPower',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, field) =>
        previousReadingText(
          tasks[field.key].previousPowerValue,
          tasks[field.key].previousPowerMonth,
        ),
    },
    {
      title: '电表读数',
      key: 'power',
      width: 130,
      minWidth: 120,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'powerValue']}
          {...inputRule('电表', tasks[field.key].previousPowerValue)}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
      ),
    },
    {
      title: '失败原因',
      key: 'error',
      width: 200,
      minWidth: 140,
      ellipsis: true,
      render: (_, field) => {
        const error = rowErrors[tasks[field.key].roomId];
        return error ? (
          <span style={{ color: 'var(--danger)' }}>{error}</span>
        ) : (
          '-'
        );
      },
    },
  ];

  return (
    <Modal
      title={`批量录入读数（${tasks.length} 条任务）`}
      open
      width={860}
      onCancel={onClose}
      onOk={() => {
        void handleOk();
      }}
      confirmLoading={batchMutation.isPending}
      okText="提交全部"
      cancelText="取消"
    >
      <Form<BatchReadingFormValues>
        form={form}
        layout="vertical"
        initialValues={{
          readings: tasks.map((task) => ({
            roomId: task.roomId,
            month: task.month,
            waterValue: task.previousWaterValue ?? undefined,
            powerValue: task.previousPowerValue ?? undefined,
          })),
        }}
      >
        <Form.Item
          name="note"
          label="备注（选填，全部任务共用）"
          style={{ marginBottom: 12 }}
        >
          <Input placeholder="选填" />
        </Form.Item>
        <Form.List name="readings">
          {(fields, { remove }) => (
            <ResizableTable
              rowKey={(field) => tasks[field.key].taskId}
              dataSource={fields}
              columns={[
                ...columns,
                {
                  title: '',
                  key: 'action',
                  width: 90,
                  minWidth: 90,
                  render: (_, field) => (
                    <Button
                      type="link"
                      size="small"
                      danger
                      onClick={() => remove(field.name)}
                    >
                      移除
                    </Button>
                  ),
                },
              ]}
              pagination={false}
              scroll={{ x: 'max-content', y: 380 }}
              size="small"
            />
          )}
        </Form.List>
      </Form>
    </Modal>
  );
}
