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
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  useExpensesControllerGenerate,
  useExpensesControllerList,
  useExpensesControllerPay,
  useExpensesControllerRecordUtilityBill,
  useExpensesControllerRemove,
  useExpensesControllerVoid,
  useMasterLeasesControllerList,
  type Expense,
  type ExpensesControllerListStatus,
  type RecordDisbursementDtoMethod,
} from '@rental-hub/api-client';
import {
  enumOptions,
  enumTag,
  EXPENSE_CATEGORY,
  EXPENSE_STATUS,
  PAYMENT_METHOD,
} from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface PayFormValues {
  amount: number;
  method: RecordDisbursementDtoMethod;
  note?: string;
  paidAt?: Dayjs;
}

interface GenerateFormValues {
  masterLeaseId?: string;
  today?: Dayjs;
}

/** 房东直缴水电账单录入表单 */
interface UtilityBillFormValues {
  waterAmount: number;
  powerAmount: number;
  note?: string;
}

export default function ExpenseListPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [status, setStatus] = useState<ExpensesControllerListStatus>();
  const [masterLeaseId, setMasterLeaseId] = useState<string>();
  const [generateOpen, setGenerateOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Expense | null>(null);
  const [utilityBillTarget, setUtilityBillTarget] = useState<Expense | null>(
    null,
  );

  const [generateForm] = Form.useForm<GenerateFormValues>();
  const [payForm] = Form.useForm<PayFormValues>();
  const [utilityBillForm] = Form.useForm<UtilityBillFormValues>();

  const params = useMemo(
    () => ({
      ...(status ? { status } : {}),
      ...(masterLeaseId ? { masterLeaseId } : {}),
    }),
    [status, masterLeaseId],
  );

  const { data, isLoading, refetch } = useExpensesControllerList(params);
  const expenses = data?.data ?? [];

  const { data: masterLeaseData } = useMasterLeasesControllerList();
  const masterLeases = masterLeaseData?.data ?? [];

  const masterLeaseMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const ml of masterLeases) {
      map.set(
        ml.id,
        `${ml.apartment?.name ?? '未知公寓'} - ${ml.landlord?.name ?? '未知房东'}`,
      );
    }
    return map;
  }, [masterLeases]);

  const masterLeaseOptions = [...masterLeaseMap.entries()].map(
    ([value, label]) => ({ label, value }),
  );

  const generateMutation = useExpensesControllerGenerate({
    mutation: {
      onSuccess: () => {
        message.success('应付生成完成');
        setGenerateOpen(false);
        void refetch();
      },
      onError: showError,
    },
  });

  const payMutation = useExpensesControllerPay({
    mutation: {
      onSuccess: () => {
        message.success('付款成功');
        setPayTarget(null);
        void refetch();
      },
      onError: showError,
    },
  });

  const voidMutation = useExpensesControllerVoid({
    mutation: {
      onSuccess: () => {
        message.success('已作废');
        void refetch();
      },
      onError: showError,
    },
  });

  const removeMutation = useExpensesControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('已删除');
        void refetch();
      },
      onError: showError,
    },
  });

  const recordUtilityBillMutation = useExpensesControllerRecordUtilityBill({
    mutation: {
      onSuccess: () => {
        message.success('水电账单已录入');
        setUtilityBillTarget(null);
        void refetch();
      },
      onError: showError,
    },
  });

  const handleRecordUtilityBill = () => {
    if (!utilityBillTarget) return;
    utilityBillForm
      .validateFields()
      .then((values) => {
        recordUtilityBillMutation.mutate({
          id: utilityBillTarget.id,
          data: {
            waterAmount: values.waterAmount,
            powerAmount: values.powerAmount,
            ...(values.note ? { note: values.note } : {}),
          },
        });
      })
      .catch(() => undefined);
  };

  const openPayModal = (expense: Expense) => {
    setPayTarget(expense);
    payForm.setFieldsValue({
      amount: Number((expense.totalAmount - expense.paidAmount).toFixed(2)),
      method: undefined,
      note: undefined,
      paidAt: undefined,
    });
  };

  const handleGenerate = () => {
    generateForm
      .validateFields()
      .then((values) => {
        generateMutation.mutate({
          data: {
            ...(values.masterLeaseId
              ? { masterLeaseId: values.masterLeaseId }
              : {}),
            ...(values.today
              ? { today: values.today.format('YYYY-MM-DD') }
              : {}),
          },
        });
      })
      .catch(() => undefined);
  };

  const handlePay = () => {
    if (!payTarget) return;
    payForm
      .validateFields()
      .then((values) => {
        payMutation.mutate({
          id: payTarget.id,
          data: {
            amount: values.amount,
            method: values.method,
            ...(values.note ? { note: values.note } : {}),
            ...(values.paidAt
              ? { paidAt: values.paidAt.format('YYYY-MM-DD') }
              : {}),
          },
        });
      })
      .catch(() => undefined);
  };

  const renderPeriod = (expense: Expense) => {
    if (!expense.items?.length) {
      return '-';
    }
    const starts = expense.items.map((item) => item.periodStart).sort();
    const ends = expense.items.map((item) => item.periodEnd).sort();
    return `${formatDate(starts[0])} ~ ${formatDate(ends[ends.length - 1])}`;
  };

  const renderCategories = (expense: Expense) => {
    const categories = [
      ...new Set((expense.items ?? []).map((item) => item.category)),
    ];
    if (!categories.length) {
      return '-';
    }
    return (
      <Space size={4}>
        {categories.map((category) => (
          <span key={category}>{enumTag(EXPENSE_CATEGORY, category)}</span>
        ))}
      </Space>
    );
  };

  const columns: ColumnsType<Expense> = [
    {
      title: '账期期间',
      key: 'period',
      render: (_, record) => renderPeriod(record),
    },
    {
      title: '拿房合同',
      key: 'masterLease',
      render: (_, record) =>
        masterLeaseMap.get(record.masterLeaseId) ??
        (record.masterLease
          ? `${record.masterLease.apartment?.name ?? ''} - ${record.masterLease.landlord?.name ?? ''}`
          : '-'),
    },
    {
      title: '类别',
      key: 'category',
      render: (_, record) => renderCategories(record),
    },
    {
      title: '金额',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '已付 / 待付',
      key: 'paid',
      align: 'right',
      render: (_, record) =>
        `${formatAmount(record.paidAmount)} / ${formatAmount(
          Number((record.totalAmount - record.paidAmount).toFixed(2)),
        )}`,
    },
    {
      title: '应付日期',
      dataIndex: 'dueDate',
      key: 'dueDate',
      render: (_, record) => (
        <span>
          {formatDate(record.dueDate)}
          <br />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            出账 {formatDate(record.billingDate)}
          </Typography.Text>
        </span>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => enumTag(EXPENSE_STATUS, value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => {
        const canPay =
          record.status === 'UNPAID' || record.status === 'PENDING';
        const isZeroPaid =
          record.status === 'PAID' &&
          record.totalAmount === 0 &&
          record.paidAmount === 0;
        const canVoid = canPay || isZeroPaid;
        const canDelete =
          record.status === 'VOID' ||
          (record.status === 'PAID' && record.totalAmount === 0);
        // 房东直缴的待录账应付，按房东账单录入水电金额
        const canRecordUtilityBill =
          record.status === 'PENDING' &&
          record.masterLease?.utilityBillingMode === 'LANDLORD_BILL';
        return (
          <Space size={4}>
            {canRecordUtilityBill && (
              <Button
                type="link"
                size="small"
                onClick={() => setUtilityBillTarget(record)}
              >
                录入水电账单
              </Button>
            )}
            {canPay && (
              <Button
                type="link"
                size="small"
                onClick={() => openPayModal(record)}
              >
                付款
              </Button>
            )}
            {canVoid && (
              <Popconfirm
                title="确认作废该应付？"
                description="作废后条目金额将清零。"
                onConfirm={() => voidMutation.mutate({ id: record.id })}
              >
                <Button type="link" size="small" danger>
                  作废
                </Button>
              </Popconfirm>
            )}
            {canDelete && (
              <Popconfirm
                title="确认删除该应付？"
                description="删除后不可恢复。"
                onConfirm={() => removeMutation.mutate({ id: record.id })}
              >
                <Button type="link" size="small" danger>
                  删除
                </Button>
              </Popconfirm>
            )}
            {!canRecordUtilityBill && !canPay && !canVoid && !canDelete && '-'}
          </Space>
        );
      },
    },
  ];

  return (
    <Card
      title="应付管理"
      extra={
        <Button type="primary" onClick={() => setGenerateOpen(true)}>
          生成应付
        </Button>
      }
    >
      <Space style={{ marginBottom: 16 }} wrap>
        <Select
          allowClear
          placeholder="状态筛选"
          style={{ width: 160 }}
          options={enumOptions(EXPENSE_STATUS)}
          value={status}
          onChange={(value) => setStatus(value)}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="拿房合同筛选"
          style={{ width: 280 }}
          options={masterLeaseOptions}
          value={masterLeaseId}
          onChange={(value) => setMasterLeaseId(value)}
        />
      </Space>

      <Table<Expense>
        rowKey="id"
        loading={isLoading}
        columns={columns}
        dataSource={expenses}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="生成应付"
        open={generateOpen}
        onOk={handleGenerate}
        onCancel={() => setGenerateOpen(false)}
        confirmLoading={generateMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          按拿房合同生成到期应付，操作幂等，可重复执行；自动应用免租期与递增公式。
        </Typography.Paragraph>
        <Form form={generateForm} layout="vertical">
          <Form.Item
            name="masterLeaseId"
            label="拿房合同"
            extra="不选则对全部生效中的拿房合同生成"
          >
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="全部生效合同"
              options={masterLeaseOptions}
            />
          </Form.Item>
          <Form.Item
            name="today"
            label="基准日期"
            extra="不选则按今天计算到期账期"
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="应付付款"
        open={payTarget !== null}
        onOk={handlePay}
        onCancel={() => setPayTarget(null)}
        confirmLoading={payMutation.isPending}
        destroyOnHidden
      >
        <Form form={payForm} layout="vertical">
          <Form.Item
            name="amount"
            label="付款金额"
            rules={[{ required: true, message: '请输入付款金额' }]}
          >
            <InputNumber min={0.01} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="method"
            label="付款方式"
            rules={[{ required: true, message: '请选择付款方式' }]}
          >
            <Select
              options={enumOptions(PAYMENT_METHOD)}
              placeholder="请选择"
            />
          </Form.Item>
          <Form.Item name="paidAt" label="付款日期">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} maxLength={200} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="录入水电账单"
        open={utilityBillTarget !== null}
        onOk={handleRecordUtilityBill}
        onCancel={() => setUtilityBillTarget(null)}
        confirmLoading={recordUtilityBillMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          按房东提供的水电账单实报实销，录入后该应付转为待支付。
        </Typography.Paragraph>
        <Form form={utilityBillForm} layout="vertical">
          <Form.Item
            name="waterAmount"
            label="水费金额"
            rules={[{ required: true, message: '请输入水费金额' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="powerAmount"
            label="电费金额"
            rules={[{ required: true, message: '请输入电费金额' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} maxLength={200} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
