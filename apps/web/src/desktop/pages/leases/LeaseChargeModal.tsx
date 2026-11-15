import { useRef } from 'react';
import { App, DatePicker, Form, Input, InputNumber, Modal } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  leaseChargesControllerChangePrice,
  type LeaseCharge,
  leaseChargesControllerCreate,
  leaseChargesControllerIncidental,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

type ChargeFormValues = {
  name: string;
  amount: number;
  date: Dayjs;
  note?: string;
};

/** 周期服务和临时费用独立于合同条款登记。 */
export default function LeaseChargeModal({
  leaseId,
  startDate,
  recurring,
  charge,
  onClose,
}: {
  leaseId: string;
  startDate: string;
  recurring: boolean;
  charge?: LeaseCharge;
  onClose: () => void;
}) {
  const [form] = Form.useForm();
  const requestId = useRef(crypto.randomUUID());
  const client = useQueryClient();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const mutation = useMutation({
    mutationFn: async (values: ChargeFormValues) => {
      if (charge) {
        await leaseChargesControllerChangePrice(leaseId, charge.id, {
          monthlyAmount: Number(values.amount),
        });
        return;
      }
      const date = values.date.format('YYYY-MM-DD');
      if (recurring)
        await leaseChargesControllerCreate(leaseId, {
          name: values.name.trim(),
          monthlyAmount: values.amount,
          startDate: date,
          note: values.note?.trim(),
        });
      else
        await leaseChargesControllerIncidental(leaseId, {
          requestId: requestId.current,
          name: values.name.trim(),
          amount: values.amount,
          date,
          note: values.note?.trim(),
        });
    },
    onSuccess: async () => {
      void message.success(charge ? '后续月费已调整' : '已登记并生成费用账单');
      onClose();
      await client.invalidateQueries();
    },
    onError: showError,
  });
  return (
    <Modal
      open
      title={
        charge ? '调整后续月费' : recurring ? '开通周期服务' : '新增临时费用'
      }
      onCancel={onClose}
      onOk={() => form.submit()}
      confirmLoading={mutation.isPending}
      maskClosable={!mutation.isPending}
      closable={!mutation.isPending}
    >
      {recurring && (
        <p>
          {charge
            ? '仅调整未出账月份，已有账单保持原金额。'
            : '首月按账期实际天数计算，后续每月随房租收取；已收不退。'}
        </p>
      )}
      <Form<ChargeFormValues>
        form={form}
        layout="vertical"
        initialValues={{
          name: charge?.name ?? (recurring ? '网费' : ''),
          amount: charge?.monthlyAmount,
          date: dayjs(),
        }}
        onFinish={(values: ChargeFormValues) => mutation.mutate(values)}
      >
        <Form.Item
          name="name"
          label="费用名称"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={50} readOnly={Boolean(charge)} />
        </Form.Item>
        <Form.Item
          name="amount"
          label={recurring ? '每月金额（元）' : '金额（元）'}
          rules={[{ required: true }]}
        >
          <InputNumber min={0.01} precision={2} />
        </Form.Item>
        {!charge && (
          <>
            <Form.Item
              name="date"
              label={recurring ? '开通日期' : '发生日期'}
              rules={[{ required: true }]}
            >
              <DatePicker
                disabledDate={(date) =>
                  date.isBefore(dayjs(startDate), 'day') ||
                  date.isAfter(dayjs(), 'day')
                }
              />
            </Form.Item>
            <Form.Item name="note" label="说明">
              <Input.TextArea maxLength={500} />
            </Form.Item>
          </>
        )}
      </Form>
    </Modal>
  );
}
