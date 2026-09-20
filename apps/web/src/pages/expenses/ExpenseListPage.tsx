import { PlusOutlined } from '@ant-design/icons';
import { useMemo, useState } from 'react';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Typography,
} from 'antd';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerGenerate,
  useExpensesControllerList,
  useExpensesControllerPay,
  useExpensesControllerRecordUtilityBill,
  useExpensesControllerRemove,
  useExpensesControllerVoid,
  useMasterLeasesControllerList,
  type Expense,
  type ExpensesControllerListSource,
  type ExpensesControllerListStatus,
  type RecordDisbursementDtoMethod,
} from '@rental-hub/api-client';
import {
  enumOptions,
  EXPENSE_CATEGORY,
  EXPENSE_SOURCE,
  EXPENSE_STATUS,
  PAYMENT_METHOD,
} from '../../constants/enums';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  ConfirmButton,
  EmptyState,
  EnumStatusTag,
  MoneyText,
  PageCard,
  PageHeader,
  PaymentModal,
  ResizableTable,
} from '../../components';
import type { ResizableColumnType } from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import {
  ExpenseHistoryModal,
  ManualExpenseAdjustModal,
  ManualExpenseModal,
} from './ManualExpenseModal';

interface GenerateFormValues {
  masterLeaseId?: string;
}

/** 房东直缴水电账单录入表单 */
interface UtilityBillFormValues {
  waterAmount: number;
  powerAmount: number;
  note?: string;
}

export default function ExpenseListPage() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [status, setStatus] = useState<ExpensesControllerListStatus>();
  const [source, setSource] = useState<ExpensesControllerListSource>();
  const [masterLeaseId, setMasterLeaseId] = useState<string>();
  const [apartmentId, setApartmentId] = useState<string>();
  const { page, pageSize, setPage, pagination } = usePagination();
  const [generateOpen, setGenerateOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Expense | null>(null);
  const [utilityBillTarget, setUtilityBillTarget] = useState<Expense | null>(
    null,
  );
  const [adjustTarget, setAdjustTarget] = useState<Expense | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Expense | null>(null);

  const [generateForm] = Form.useForm<GenerateFormValues>();
  const [utilityBillForm] = Form.useForm<UtilityBillFormValues>();

  const params = useMemo(
    () => ({
      ...(status ? { status } : {}),
      ...(source ? { source } : {}),
      ...(masterLeaseId ? { masterLeaseId } : {}),
      ...(apartmentId ? { apartmentId } : {}),
      page,
      pageSize,
    }),
    [status, source, masterLeaseId, apartmentId, page, pageSize],
  );

  const { data, isLoading, refetch } = useExpensesControllerList(params);
  const expenses = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;

  const { data: masterLeaseData } = useMasterLeasesControllerList({
    pageSize: 1000,
  });
  const masterLeases = masterLeaseData?.data?.items ?? [];

  const { data: apartmentData } = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartmentOptions = (apartmentData?.data?.items ?? []).map(
    (apartment) => ({ label: apartment.name, value: apartment.id }),
  );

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

  const handleGenerate = () => {
    generateForm
      .validateFields()
      .then((values) => {
        generateMutation.mutate({
          data: {
            ...(values.masterLeaseId
              ? { masterLeaseId: values.masterLeaseId }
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
          <EnumStatusTag
            key={category}
            map={EXPENSE_CATEGORY}
            value={category}
          />
        ))}
      </Space>
    );
  };

  const columns: ResizableColumnType<Expense>[] = [
    {
      title: '账期期间',
      key: 'period',
      width: 200,
      minWidth: 160,
      render: (_, record) => renderPeriod(record),
    },
    {
      title: '来源',
      dataIndex: 'source',
      key: 'source',
      width: 90,
      minWidth: 80,
      render: (value: string) => (
        <EnumStatusTag map={EXPENSE_SOURCE} value={value} />
      ),
    },
    {
      title: '拿房合同 / 收款方',
      key: 'masterLease',
      width: 180,
      minWidth: 140,
      render: (_, record) => {
        if (record.source === 'MANUAL') {
          return record.payee ?? '-';
        }
        return (
          masterLeaseMap.get(record.masterLeaseId) ??
          (record.masterLease
            ? `${record.masterLease.apartment?.name ?? ''} - ${record.masterLease.landlord?.name ?? ''}`
            : (record.apartment?.name ?? '-'))
        );
      },
    },
    {
      title: '类别',
      key: 'category',
      width: 140,
      minWidth: 100,
      render: (_, record) => renderCategories(record),
    },
    {
      title: '金额',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) => <MoneyText value={value} />,
    },
    {
      title: '已付 / 待付',
      key: 'paid',
      width: 170,
      minWidth: 130,
      align: 'right',
      render: (_, record) => (
        <span>
          <MoneyText value={record.paidAmount} tone="green" /> /{' '}
          <MoneyText
            value={Number((record.totalAmount - record.paidAmount).toFixed(2))}
            tone="red"
          />
        </span>
      ),
    },
    {
      title: '应付日期',
      dataIndex: 'dueDate',
      key: 'dueDate',
      width: 115,
      minWidth: 100,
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
      width: 100,
      minWidth: 80,
      render: (value: string) => (
        <EnumStatusTag map={EXPENSE_STATUS} value={value} />
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 220,
      minWidth: 180,
      fixed: 'right',
      render: (_, record) => {
        const canPay =
          record.status === 'UNPAID' || record.status === 'PENDING';
        const isZeroPaid =
          record.status === 'PAID' &&
          record.totalAmount === 0 &&
          record.paidAmount === 0;
        // 已有付款流水的应付不能作废/删除：作废只清应付却留已付，删除更会抹掉流水证据
        const hasCashFlow =
          (record.disbursements ?? []).length > 0 || record.paidAmount !== 0;
        const canVoid = (canPay || isZeroPaid) && !hasCashFlow;
        const canDelete =
          (record.status === 'VOID' ||
            (record.status === 'PAID' && record.totalAmount === 0)) &&
          !hasCashFlow;
        // 房东直缴的待录账应付，按房东账单录入水电金额
        const canRecordUtilityBill =
          record.status === 'PENDING' &&
          record.masterLease?.utilityBillingMode === 'LANDLORD_BILL';
        // 手工支出走带版本与原因的调整流程，不走普通覆盖
        const canAdjust =
          record.source === 'MANUAL' && record.status !== 'VOID';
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
            {canAdjust && (
              <Button
                type="link"
                size="small"
                onClick={() => setAdjustTarget(record)}
              >
                调整
              </Button>
            )}
            {canPay && (
              <Button
                type="link"
                size="small"
                onClick={() => setPayTarget(record)}
              >
                付款
              </Button>
            )}
            {canVoid && (
              <ConfirmButton
                title="确认作废该应付？"
                description="作废保留原金额与条目并记录操作留痕，作废后不参与经营计算。"
                variant="link"
                danger
                onConfirm={() => voidMutation.mutate({ id: record.id })}
              >
                作废
              </ConfirmButton>
            )}
            {canDelete && (
              <ConfirmButton
                title="确认删除该应付？"
                description="删除后不可恢复。"
                variant="link"
                danger
                onConfirm={() => removeMutation.mutate({ id: record.id })}
              >
                删除
              </ConfirmButton>
            )}
            {record.source === 'MANUAL' && (
              <Button
                type="link"
                size="small"
                onClick={() => setHistoryTarget(record)}
              >
                历史
              </Button>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="应付管理"
        sub="按拿房合同自动生成应付账单，支持生成、付款、作废与房东直缴水电录入；清退、维修等手工经营支出一并登记。"
        actions={
          <>
            <Button icon={<PlusOutlined />} onClick={() => setManualOpen(true)}>
              登记支出
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setGenerateOpen(true)}
            >
              生成应付
            </Button>
          </>
        }
      />
      <PageCard>
        <Space style={{ marginBottom: 16 }} wrap>
          <Select
            allowClear
            placeholder="请选择状态"
            style={{ width: 160 }}
            options={enumOptions(EXPENSE_STATUS)}
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
          />
          <Select
            allowClear
            placeholder="请选择来源"
            style={{ width: 140 }}
            options={enumOptions(EXPENSE_SOURCE)}
            value={source}
            onChange={(value) => {
              setSource(value);
              setPage(1);
            }}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="请选择公寓"
            style={{ width: 200 }}
            options={apartmentOptions}
            value={apartmentId}
            onChange={(value) => {
              setApartmentId(value);
              setPage(1);
            }}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="请选择拿房合同"
            style={{ width: 280 }}
            options={masterLeaseOptions}
            value={masterLeaseId}
            onChange={(value) => {
              setMasterLeaseId(value);
              setPage(1);
            }}
          />
        </Space>

        <ResizableTable<Expense>
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={expenses}
          sticky={tableSticky}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText:
              status || source || masterLeaseId || apartmentId ? (
                <EmptyState text="没有符合条件的应付记录" />
              ) : (
                <EmptyState
                  icon="💸"
                  text="还没有应付记录，应付会按拿房合同到期自动生成"
                  action={
                    <Button
                      type="primary"
                      onClick={() => setGenerateOpen(true)}
                    >
                      生成应付
                    </Button>
                  }
                />
              ),
          }}
          pagination={{ ...pagination, total }}
        />
      </PageCard>

      <ManualExpenseModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSuccess={() => {
          void refetch();
        }}
      />

      {adjustTarget && (
        <ManualExpenseAdjustModal
          expense={adjustTarget}
          open={adjustTarget !== null}
          onClose={() => setAdjustTarget(null)}
          onSuccess={() => {
            setAdjustTarget(null);
            void refetch();
          }}
        />
      )}

      {historyTarget && (
        <ExpenseHistoryModal
          expense={historyTarget}
          open={historyTarget !== null}
          onClose={() => setHistoryTarget(null)}
        />
      )}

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
        <Form form={generateForm} layout="vertical" preserve={false}>
          <Form.Item
            name="masterLeaseId"
            label="拿房合同"
            extra="不选则对全部生效中的拿房合同生成"
          >
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="请选择拿房合同"
              options={masterLeaseOptions}
            />
          </Form.Item>
        </Form>
      </Modal>

      <PaymentModal
        open={payTarget !== null}
        direction="pay"
        title="应付付款"
        methods={enumOptions(PAYMENT_METHOD)}
        initialAmount={
          payTarget
            ? Number((payTarget.totalAmount - payTarget.paidAmount).toFixed(2))
            : undefined
        }
        amountMin={0.01}
        confirmLoading={payMutation.isPending}
        onCancel={() => setPayTarget(null)}
        onSubmit={(values) => {
          if (!payTarget) return;
          payMutation.mutate({
            id: payTarget.id,
            data: {
              amount: values.amount,
              method: values.method as RecordDisbursementDtoMethod,
              ...(values.note ? { note: values.note } : {}),
              ...(values.paidAt
                ? { paidAt: values.paidAt.format('YYYY-MM-DD') }
                : {}),
            },
          });
        }}
      />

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
        <Form form={utilityBillForm} layout="vertical" preserve={false}>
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
    </>
  );
}
