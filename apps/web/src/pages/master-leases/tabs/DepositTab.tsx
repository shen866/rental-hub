import { useState } from 'react';
import {
  App,
  Button,
  DatePicker,
  Descriptions,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
} from 'antd';
import type { Dayjs } from 'dayjs';
import {
  ApiError,
  useMasterLeasesControllerGetDeposit,
  useMasterLeasesControllerPayDeposit,
} from '@rental-hub/api-client';
import type {
  LandlordDepositDetailDto,
  LandlordDepositTransaction,
} from '@rental-hub/api-client';
import { EnumStatusTag, ResizableTable } from '../../../components';
import type { ResizableColumnType } from '../../../components';
import {
  enumLabel,
  enumOptions,
  DEPOSIT_STATUS,
  PAYMENT_METHOD,
} from '../../../constants/enums';
import { formatAmount, formatDate } from '../../../lib/format';
import { useErrorMessage } from '../../../lib/http';
import { useStickyTable } from '../../../hooks/useStickyScroll';

/** 押金流水类型（房东押金只有 PAY/DEDUCT/RECOVER 三种） */
const DEPOSIT_TXN_TYPE: Record<string, string> = {
  PAY: '支付',
  DEDUCT: '扣减',
  RECOVER: '回收',
};

interface PayDepositFormValues {
  amount: number;
  method: string;
  paidAt?: Dayjs;
  note?: string;
}

/** 押金 Tab：付房东押金详情 + 流水 + 支付/清算 */
export function DepositTab({ masterLeaseId }: { masterLeaseId: string }) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const depositQuery = useMasterLeasesControllerGetDeposit(masterLeaseId);
  // 响应联合类型里 404 分支 data 为 void，运行态 200 时即 LandlordDepositDetailDto（无记录时后端可能直接给 null）
  const deposit = (depositQuery.data?.data ??
    null) as LandlordDepositDetailDto | null;
  const depositError = depositQuery.error as unknown;
  const notFound =
    !depositQuery.isLoading &&
    (deposit === null ||
      (depositError instanceof ApiError && depositError.status === 404));

  const [payOpen, setPayOpen] = useState(false);
  const [payForm] = Form.useForm<PayDepositFormValues>();

  const payMutation = useMasterLeasesControllerPayDeposit({
    mutation: {
      onSuccess: () => {
        message.success('押金支付成功');
        setPayOpen(false);
        void depositQuery.refetch();
      },
      onError: showError,
    },
  });

  const onPay = async () => {
    const values = await payForm.validateFields();
    payMutation.mutate({
      id: masterLeaseId,
      data: {
        amount: values.amount,
        method: values.method as NonNullable<
          LandlordDepositTransaction['method']
        >,
        paidAt: values.paidAt
          ? values.paidAt.format('YYYY-MM-DD HH:mm:ss')
          : undefined,
        note: values.note,
      },
    });
  };

  const txnColumns: ResizableColumnType<LandlordDepositTransaction>[] = [
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 100,
      minWidth: 90,
      render: (v: string) => DEPOSIT_TXN_TYPE[v] ?? v,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (v: number) => formatAmount(v),
    },
    {
      title: '方式',
      dataIndex: 'method',
      key: 'method',
      width: 100,
      minWidth: 90,
      render: (v: string | null) => enumLabel(PAYMENT_METHOD, v),
    },
    {
      title: '时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 115,
      minWidth: 100,
      render: (v: string) => formatDate(v),
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      width: 200,
      minWidth: 120,
      ellipsis: true,
      render: (v: string | null) => v ?? '-',
    },
  ];

  if (depositQuery.isLoading) {
    return <Spin />;
  }

  if (notFound) {
    return (
      <Empty description="暂无押金记录">
        <Button type="primary" onClick={() => setPayOpen(true)}>
          支付押金
        </Button>
      </Empty>
    );
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Descriptions column={5} size="small">
        <Descriptions.Item label="押金金额">
          {formatAmount(deposit?.amount)}
        </Descriptions.Item>
        <Descriptions.Item label="已付">
          {formatAmount(deposit?.paidAmount)}
        </Descriptions.Item>
        <Descriptions.Item label="被扣减">
          {formatAmount(deposit?.deductedAmount)}
        </Descriptions.Item>
        <Descriptions.Item label="已回收">
          {formatAmount(deposit?.refundedAmount)}
        </Descriptions.Item>
        <Descriptions.Item label="状态">
          <EnumStatusTag map={DEPOSIT_STATUS} value={deposit?.status} />
        </Descriptions.Item>
      </Descriptions>
      <Space>
        {(deposit?.amount ?? 0) - (deposit?.paidAmount ?? 0) > 0 && (
          <Button type="primary" onClick={() => setPayOpen(true)}>
            支付押金
          </Button>
        )}
      </Space>
      <ResizableTable
        rowKey="id"
        size="small"
        columns={txnColumns}
        dataSource={deposit?.transactions ?? []}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="支付押金"
        open={payOpen}
        onOk={() => void onPay()}
        confirmLoading={payMutation.isPending}
        onCancel={() => setPayOpen(false)}
        destroyOnHidden
      >
        <Form form={payForm} layout="vertical" preserve={false}>
          <Form.Item
            name="amount"
            label="金额"
            rules={[{ required: true, message: '请输入金额' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="method"
            label="支付方式"
            rules={[{ required: true, message: '请选择支付方式' }]}
          >
            <Select options={enumOptions(PAYMENT_METHOD)} />
          </Form.Item>
          <Form.Item name="paidAt" label="支付时间">
            <DatePicker showTime style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
