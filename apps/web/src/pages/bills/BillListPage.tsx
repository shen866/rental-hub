import { useMemo, useState } from 'react';
import {
  App,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  BillItemCategory,
  BillStatus,
  useBillsControllerApplyUtilityReading,
  useBillsControllerGenerate,
  useBillsControllerList,
  useBillsControllerRecordPayment,
  useBillsControllerRemove,
  useBillsControllerRetryBilling,
  useBillsControllerVoid,
  useBillsControllerWriteOff,
  useLeasesControllerList,
} from '@rental-hub/api-client';
import type {
  Bill,
  BillsControllerListStatus,
  RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import {
  BILL_CATEGORY,
  BILL_SOURCE,
  BILL_STATUS,
  PAYMENT_METHOD,
  enumLabel,
  enumOptions,
  enumTag,
} from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 账单是否包含水电项目（与后端 retry-billing / utility-reading 的判定一致） */
function hasUtilityItems(bill: Bill): boolean {
  const items = bill.items ?? [];
  return (
    items.some(
      (item) =>
        item.category === BillItemCategory.UTILITY && item.name === '水费',
    ) &&
    items.some(
      (item) =>
        item.category === BillItemCategory.UTILITY && item.name === '电费',
    )
  );
}

/** 未结清（可收款 / 核销 / 作废） */
function isUnsettled(bill: Bill): boolean {
  return (
    bill.status === BillStatus.UNPAID || bill.status === BillStatus.PENDING
  );
}

interface PaymentFormValues {
  amount: number;
  waiverAmount?: number;
  method: RecordPaymentDtoMethod;
  note?: string;
  paidAt?: Dayjs;
}

interface ReadingFormValues {
  previousWater: number;
  currentWater: number;
  previousPower: number;
  currentPower: number;
}

interface GenerateFormValues {
  leaseId?: string;
  today?: Dayjs;
}

/** 列表项：账单 + 后端派生的逾期标记（OpenAPI 未覆盖该附加字段） */
type BillWithOverdue = Bill & { isOverdue?: boolean };

export default function BillListPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [status, setStatus] = useState<BillsControllerListStatus>();
  const [overdueOnly, setOverdueOnly] = useState(false);
  const { data, isLoading, refetch } = useBillsControllerList({
    ...(status ? { status } : {}),
    ...(overdueOnly ? { overdue: true } : {}),
  });
  const bills = useMemo(
    () => (data?.data ?? []) as unknown as BillWithOverdue[],
    [data],
  );

  const [generateOpen, setGenerateOpen] = useState(false);
  const [paymentBill, setPaymentBill] = useState<Bill | null>(null);
  const [readingBill, setReadingBill] = useState<Bill | null>(null);
  const [writeOffBill, setWriteOffBill] = useState<Bill | null>(null);

  const [generateForm] = Form.useForm<GenerateFormValues>();
  const [paymentForm] = Form.useForm<PaymentFormValues>();
  const [readingForm] = Form.useForm<ReadingFormValues>();
  const [writeOffForm] = Form.useForm<{ note: string }>();

  // 生成账单弹窗里的租约选项（房间 - 租客）
  const { data: leasesData } = useLeasesControllerList();
  const leaseOptions = useMemo(
    () =>
      (leasesData?.data ?? []).map((lease) => ({
        value: lease.id,
        label: `${lease.room?.roomNo ?? lease.roomId} - ${lease.tenant?.name ?? lease.tenantId}`,
      })),
    [leasesData],
  );

  const generateMutation = useBillsControllerGenerate({
    mutation: {
      onSuccess: () => {
        message.success('账单生成完成');
        setGenerateOpen(false);
        void refetch();
      },
      onError: showError,
    },
  });

  const paymentMutation = useBillsControllerRecordPayment({
    mutation: {
      onSuccess: () => {
        message.success('收款成功');
        setPaymentBill(null);
        void refetch();
      },
      onError: showError,
    },
  });

  const readingMutation = useBillsControllerApplyUtilityReading({
    mutation: {
      onSuccess: () => {
        message.success('读数已补录');
        setReadingBill(null);
        void refetch();
      },
      onError: showError,
    },
  });

  const retryMutation = useBillsControllerRetryBilling({
    mutation: {
      onSuccess: () => {
        message.success('已重新出账');
        void refetch();
      },
      onError: showError,
    },
  });

  const writeOffMutation = useBillsControllerWriteOff({
    mutation: {
      onSuccess: () => {
        message.success('核销成功');
        setWriteOffBill(null);
        void refetch();
      },
      onError: showError,
    },
  });

  const voidMutation = useBillsControllerVoid({
    mutation: {
      onSuccess: () => {
        message.success('账单已作废');
        void refetch();
      },
      onError: showError,
    },
  });

  const removeMutation = useBillsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('账单已删除');
        void refetch();
      },
      onError: showError,
    },
  });

  const columns: ColumnsType<BillWithOverdue> = [
    {
      title: '出账日 / 截止日',
      key: 'period',
      render: (_, record) =>
        `${formatDate(record.billingDate)} ~ ${formatDate(record.dueDate)}`,
    },
    {
      title: '房间',
      key: 'room',
      render: (_, record) =>
        record.lease?.room?.roomNo ?? `租约 ${record.leaseId.slice(0, 8)}`,
    },
    {
      title: '类别',
      key: 'category',
      render: (_, record) => {
        const categories = [
          ...new Set((record.items ?? []).map((item) => item.category)),
        ];
        return categories.length
          ? categories.map((category) => (
              <span key={category} style={{ marginRight: 4 }}>
                {enumTag(BILL_CATEGORY, category)}
              </span>
            ))
          : '-';
      },
    },
    {
      title: '来源',
      dataIndex: 'source',
      key: 'source',
      render: (value: string) => enumLabel(BILL_SOURCE, value),
    },
    {
      title: '应收金额',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '已收',
      dataIndex: 'paidAmount',
      key: 'paidAmount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '待收',
      key: 'remaining',
      align: 'right',
      render: (_, record) =>
        formatAmount(record.totalAmount - record.paidAmount),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (_, record) => (
        <Space size={4}>
          {enumTag(BILL_STATUS, record.status)}
          {record.isOverdue && <Tag color="red">逾期</Tag>}
        </Space>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => {
        const remaining = record.totalAmount - record.paidAmount;
        const utility = hasUtilityItems(record);
        const canVoid =
          isUnsettled(record) ||
          (record.status === BillStatus.PAID &&
            record.totalAmount === 0 &&
            record.paidAmount === 0);
        const canRemove =
          (record.status === BillStatus.PAID ||
            record.status === BillStatus.VOID) &&
          record.totalAmount === 0;
        return (
          <Space size="small" wrap>
            {isUnsettled(record) && (
              <Button
                type="link"
                size="small"
                onClick={() => setPaymentBill(record)}
              >
                收款
              </Button>
            )}
            {utility && isUnsettled(record) && (
              <>
                <Button
                  type="link"
                  size="small"
                  onClick={() => setReadingBill(record)}
                >
                  读数补录
                </Button>
                <Popconfirm
                  title="按已有抄表读数重新计算水电金额？"
                  onConfirm={() => retryMutation.mutate({ id: record.id })}
                >
                  <Button type="link" size="small">
                    重新出账
                  </Button>
                </Popconfirm>
              </>
            )}
            {isUnsettled(record) && remaining > 0 && (
              <Button
                type="link"
                size="small"
                onClick={() => setWriteOffBill(record)}
              >
                核销
              </Button>
            )}
            {canVoid && (
              <Popconfirm
                title="确认作废该账单？"
                description="作废后不可恢复，条目金额将清零。"
                onConfirm={() => voidMutation.mutate({ id: record.id })}
              >
                <Button type="link" size="small" danger>
                  作废
                </Button>
              </Popconfirm>
            )}
            {canRemove && (
              <Popconfirm
                title="确认删除该账单？"
                description="删除后不可恢复，仅零额的已结清/已作废账单可删除。"
                onConfirm={() => removeMutation.mutate({ id: record.id })}
              >
                <Button type="link" size="small" danger>
                  删除
                </Button>
              </Popconfirm>
            )}
          </Space>
        );
      },
    },
  ];

  const handleGenerate = async () => {
    const values = await generateForm.validateFields();
    generateMutation.mutate({
      data: {
        leaseId: values.leaseId,
        today: values.today?.format('YYYY-MM-DD'),
      },
    });
  };

  const handlePayment = async () => {
    if (!paymentBill) return;
    const values = await paymentForm.validateFields();
    paymentMutation.mutate({
      id: paymentBill.id,
      data: {
        amount: values.amount,
        waiverAmount: values.waiverAmount,
        method: values.method,
        note: values.note,
        paidAt: values.paidAt?.format('YYYY-MM-DD'),
      },
    });
  };

  const handleReading = async () => {
    if (!readingBill) return;
    const values = await readingForm.validateFields();
    readingMutation.mutate({
      id: readingBill.id,
      data: {
        previousWater: values.previousWater,
        currentWater: values.currentWater,
        previousPower: values.previousPower,
        currentPower: values.currentPower,
      },
    });
  };

  const handleWriteOff = async () => {
    if (!writeOffBill) return;
    const values = await writeOffForm.validateFields();
    writeOffMutation.mutate({
      id: writeOffBill.id,
      data: { note: values.note },
    });
  };

  return (
    <Card
      title="账单管理"
      extra={
        <Space>
          <Select
            allowClear
            placeholder="按状态筛选"
            style={{ width: 140 }}
            options={enumOptions(BILL_STATUS)}
            value={status}
            onChange={(value) => setStatus(value)}
          />
          <Select
            allowClear
            placeholder="逾期筛选"
            style={{ width: 120 }}
            value={overdueOnly ? true : undefined}
            onChange={(value) => setOverdueOnly(value === true)}
            options={[{ label: '仅看逾期', value: true }]}
          />
          <Button type="primary" onClick={() => setGenerateOpen(true)}>
            生成账单
          </Button>
        </Space>
      }
    >
      <Table<BillWithOverdue>
        rowKey="id"
        loading={isLoading}
        dataSource={bills}
        columns={columns}
        pagination={{ pageSize: 20 }}
      />

      {/* 生成账单 */}
      <Modal
        title="生成账单"
        open={generateOpen}
        onOk={() => {
          void handleGenerate();
        }}
        onCancel={() => setGenerateOpen(false)}
        confirmLoading={generateMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          生成是幂等的：重复执行不会重复出账。不选租约时为所有租约生成到期账单。
        </Typography.Paragraph>
        <Form form={generateForm} layout="vertical">
          <Form.Item name="leaseId" label="租约（可选）">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="不选则为全部租约生成"
              options={leaseOptions}
            />
          </Form.Item>
          <Form.Item name="today" label="出账基准日（可选）">
            <DatePicker style={{ width: '100%' }} placeholder="默认今天" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 收款 */}
      <Modal
        title="收款"
        open={paymentBill !== null}
        onOk={() => {
          void handlePayment();
        }}
        onCancel={() => setPaymentBill(null)}
        confirmLoading={paymentMutation.isPending}
        destroyOnHidden
      >
        <Form
          form={paymentForm}
          layout="vertical"
          initialValues={{
            amount: paymentBill
              ? paymentBill.totalAmount - paymentBill.paidAmount
              : undefined,
          }}
        >
          <Form.Item
            name="amount"
            label="收款金额"
            rules={[{ required: true, message: '请输入收款金额' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="waiverAmount" label="抹零金额（可选，不超过 1 元）">
            <InputNumber
              min={0}
              max={1}
              precision={2}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name="method"
            label="收款方式"
            rules={[{ required: true, message: '请选择收款方式' }]}
          >
            <Select options={enumOptions(PAYMENT_METHOD)} />
          </Form.Item>
          <Form.Item name="paidAt" label="收款日期（可选）">
            <DatePicker style={{ width: '100%' }} placeholder="默认今天" />
          </Form.Item>
          <Form.Item name="note" label="备注（可选）">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      {/* 读数补录 */}
      <Modal
        title="水电读数补录"
        open={readingBill !== null}
        onOk={() => {
          void handleReading();
        }}
        onCancel={() => setReadingBill(null)}
        confirmLoading={readingMutation.isPending}
        destroyOnHidden
      >
        <Form form={readingForm} layout="vertical">
          <Form.Item
            name="previousWater"
            label="水表上期读数"
            rules={[{ required: true, message: '请输入水表上期读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="currentWater"
            label="水表本期读数"
            rules={[{ required: true, message: '请输入水表本期读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="previousPower"
            label="电表上期读数"
            rules={[{ required: true, message: '请输入电表上期读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="currentPower"
            label="电表本期读数"
            rules={[{ required: true, message: '请输入电表本期读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      {/* 核销 */}
      <Modal
        title="核销账单"
        open={writeOffBill !== null}
        onOk={() => {
          void handleWriteOff();
        }}
        onCancel={() => setWriteOffBill(null)}
        confirmLoading={writeOffMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          核销用于确认收不回的尾账，账单将转为「已核销」，不再计入未收。
        </Typography.Paragraph>
        <Form form={writeOffForm} layout="vertical">
          <Form.Item
            name="note"
            label="核销原因"
            rules={[{ required: true, message: '请输入核销原因' }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
