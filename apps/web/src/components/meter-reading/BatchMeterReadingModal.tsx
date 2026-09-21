import { useState } from 'react';
import { App, Button, DatePicker, Form, Input, InputNumber, Modal } from 'antd';
import type { FormListFieldData } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useMeterReadingsControllerRecordBatch } from '@rental-hub/api-client';
import type { MeterReadingRoomDto } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { readingRegressionWarning } from '../../lib/meter-reading';
import ResizableTable, { type ResizableColumnType } from '../ResizableTable';

/** 批量录入表单值：共用抄表月份与备注，读数按行填写 */
interface BatchReadingFormValues {
  month: Dayjs;
  note?: string;
  readings: {
    roomId: string;
    waterValue?: number;
    powerValue?: number;
  }[];
}

/**
 * 待抄表批量录入弹窗：一行一房填本期水电读数，一次请求提交全部房间。
 * 后端逐房间独立事务、部分成功：失败行标注原因，修正后可整表重交
 * （已成功房间同月同值重交幂等）。换表/回零请改用单间录入弹窗。
 */
export function BatchMeterReadingModal({
  rooms,
  defaultMonth,
  onClose,
  onAnySaved,
}: {
  /** 打开时的待抄房间快照（父组件条件渲染，每次打开重新挂载） */
  rooms: MeterReadingRoomDto[];
  /** 默认抄表月份（缺省当月；勾选缺初始读数任务时传最早起始月） */
  defaultMonth?: Dayjs;
  onClose: () => void;
  /** 任一房间录入成功后回调（父组件刷新待抄列表） */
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
          message.success(`已录入 ${savedCount} 间读数`);
          onClose();
        } else {
          message.warning(
            `录入完成：成功 ${savedCount} 间、失败 ${
              Object.keys(errors).length
            } 间，请修正失败行后重试`,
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
          month: values.month.format('YYYY-MM'),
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
        const room = rooms[field.key];
        return (
          <>
            {/* 隐藏字段注册 roomId，使 validateFields 返回值携带行归属 */}
            <Form.Item name={[field.name, 'roomId']} hidden>
              <input />
            </Form.Item>
            {room.apartmentName}-{room.roomNo}
          </>
        );
      },
    },
    {
      title: '上期水表',
      key: 'lastWater',
      width: 90,
      minWidth: 90,
      align: 'right',
      render: (_, field) => rooms[field.key].lastWaterValue ?? '-',
    },
    {
      title: '水表读数',
      key: 'water',
      width: 130,
      minWidth: 120,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'waterValue']}
          {...inputRule('水表', rooms[field.key].lastWaterValue)}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
      ),
    },
    {
      title: '上期电表',
      key: 'lastPower',
      width: 90,
      minWidth: 90,
      align: 'right',
      render: (_, field) => rooms[field.key].lastPowerValue ?? '-',
    },
    {
      title: '电表读数',
      key: 'power',
      width: 130,
      minWidth: 120,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'powerValue']}
          {...inputRule('电表', rooms[field.key].lastPowerValue)}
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
        const error = rowErrors[rooms[field.key].roomId];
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
      title={`批量录入读数（${rooms.length} 间）`}
      open
      width={820}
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
          month: defaultMonth ?? dayjs(),
          readings: rooms.map((room) => ({
            roomId: room.roomId,
            waterValue: room.lastWaterValue ?? undefined,
            powerValue: room.lastPowerValue ?? undefined,
          })),
        }}
      >
        <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
          <Form.Item
            name="month"
            label="抄表月份（全部房间共用）"
            rules={[{ required: true, message: '请选择抄表月份' }]}
            style={{ marginBottom: 0, width: 200 }}
          >
            <DatePicker picker="month" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="note"
            label="备注（选填，全部房间共用）"
            style={{ marginBottom: 0, flex: 1 }}
          >
            <Input placeholder="选填" />
          </Form.Item>
        </div>
        <Form.List name="readings">
          {(fields, { remove }) => (
            <ResizableTable
              rowKey={(field) => rooms[field.key].roomId}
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
