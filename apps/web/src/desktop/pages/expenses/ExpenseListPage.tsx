import { PlusOutlined } from '@ant-design/icons';
import { useEffect, useMemo, useState } from 'react';
import { App, Button, Select, Space, Typography } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerList,
  useExpensesControllerPay,
  useExpensesControllerRemove,
  useExpensesControllerVoid,
  useMasterLeasesControllerList,
  type Expense,
  type ExpensesControllerListView,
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
import { expenseCategoryList, expensePeriodText } from '../../lib/expense';
import { useErrorMessage } from '../../lib/http';
import {
  ConfirmButton,
  EmptyState,
  EnumStatusTag,
  ExpensePaySummary,
  MoneyText,
  PageCard,
  PageHeader,
  PaymentModal,
  ResizableTable,
  SegmentedFilter,
} from '../../components';
import type { ResizableColumnType } from '../../components';
import { BillingFailuresBanner } from '../../components/BillingFailures';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import {
  ExpenseHistoryModal,
  ManualExpenseAdjustModal,
  ManualExpenseModal,
} from './ManualExpenseModal';
import { ExpenseDetailDrawer } from './ExpenseDetailDrawer';
import { GenerateExpenseModal } from './GenerateExpenseModal';
import { UtilityBillModal } from './UtilityBillModal';

/** 应付列表视图：待办（未付+待抄表）为默认口径 */
const EXPENSE_VIEW_ITEMS = [
  { key: 'ALL', label: '全部' },
  { key: 'TODO', label: '待办' },
  { key: 'PAID', label: '已付' },
  { key: 'VOID', label: '已作废' },
];

function renderCategories(expense: Expense) {
  const categories = expenseCategoryList(expense);
  if (!categories.length) {
    return '-';
  }
  return (
    <Space size={4}>
      {categories.map((category) => (
        <EnumStatusTag key={category} map={EXPENSE_CATEGORY} value={category} />
      ))}
    </Space>
  );
}

export default function ExpenseListPage() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [view, setView] = useState<ExpensesControllerListView>('TODO');
  const [masterLeaseId, setMasterLeaseId] = useState<string>();
  const [apartmentId, setApartmentId] = useState<string>();
  const { page, pageSize, setPage, pagination } = usePagination();
  const [generateOpen, setGenerateOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Expense | null>(null);
  const [utilityBillTarget, setUtilityBillTarget] = useState<Expense | null>(
    null,
  );
  const [detailTargetId, setDetailTargetId] = useState<string | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<Expense | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Expense | null>(null);
  // 拿房合同详情「去应付」深链（?masterLeaseId=xx）：进入本页即按合同过滤
  const [failuresAutoOpen, setFailuresAutoOpen] = useState(false);

  useEffect(() => {
    const mlParam = searchParams.get('masterLeaseId');
    if (mlParam) {
      setMasterLeaseId(mlParam);
      message.info('已按拿房合同筛选应付记录');
    }
    if (searchParams.get('failures') === '1') {
      setFailuresAutoOpen(true);
    }
    if (searchParams.toString()) {
      setSearchParams(new URLSearchParams(), { replace: true });
    }
    // 仅在首次挂载时消费 URL 参数（react-hooks 插件未启用，无需禁用注释）
  }, []);

  const params = useMemo(
    () => ({
      view,
      ...(masterLeaseId ? { masterLeaseId } : {}),
      ...(apartmentId ? { apartmentId } : {}),
      page,
      pageSize,
    }),
    [view, masterLeaseId, apartmentId, page, pageSize],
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

  const columns: ResizableColumnType<Expense>[] = [
    {
      title: '账期期间',
      key: 'period',
      width: 200,
      minWidth: 160,
      render: (_, record) => expensePeriodText(record),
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
      title: '操作',
      key: 'actions',
      width: 260,
      minWidth: 200,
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
        // 抄表结算的待抄表应付，录入总表读数补齐水电
        const canBackfillUtility =
          record.status === 'PENDING' &&
          !!record.masterLease &&
          record.masterLease.utilityBillingMode !== 'LANDLORD_BILL';
        // 手工支出走带版本与原因的调整流程，不走普通覆盖
        const canAdjust =
          record.source === 'MANUAL' && record.status !== 'VOID';
        return (
          <Space size={4}>
            <Button
              type="link"
              size="small"
              onClick={() => setDetailTargetId(record.id)}
            >
              详情
            </Button>
            {canRecordUtilityBill && (
              <Button
                type="link"
                size="small"
                onClick={() => setUtilityBillTarget(record)}
              >
                录入水电账单
              </Button>
            )}
            {canBackfillUtility && (
              <Button
                type="link"
                size="small"
                onClick={() => {
                  void navigate(
                    `/meter-readings?tab=master&masterLeaseId=${record.masterLeaseId}`,
                  );
                }}
              >
                去抄表补录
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
        sub="按拿房合同自动生成应付账单，支持生成、付款、作废与水电补齐（房东直缴录账单金额 / 抄表结算录总表读数）；清退、维修等手工经营支出一并登记。"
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
          <SegmentedFilter
            items={EXPENSE_VIEW_ITEMS}
            value={view}
            onChange={(key) => {
              setView(key as ExpensesControllerListView);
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
              view !== 'TODO' || masterLeaseId || apartmentId ? (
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

      <GenerateExpenseModal
        open={generateOpen}
        masterLeaseOptions={masterLeaseOptions}
        onClose={() => setGenerateOpen(false)}
        onGenerated={() => {
          void refetch();
        }}
      />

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
        summary={
          payTarget && (
            <ExpensePaySummary
              expense={payTarget}
              masterLeaseLabel={
                payTarget.masterLeaseId
                  ? masterLeaseMap.get(payTarget.masterLeaseId)
                  : undefined
              }
            />
          )
        }
        onCancel={() => setPayTarget(null)}
        onSubmit={(values) => {
          if (!payTarget) return;
          payMutation.mutate({
            id: payTarget.id,
            data: {
              requestId: values.requestId,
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

      <UtilityBillModal
        expense={utilityBillTarget}
        onClose={() => setUtilityBillTarget(null)}
        onRecorded={() => {
          void refetch();
        }}
      />

      <BillingFailuresBanner side="PAYABLE" autoOpen={failuresAutoOpen} />

      <ExpenseDetailDrawer
        expenseId={detailTargetId}
        onClose={() => setDetailTargetId(null)}
      />
    </>
  );
}
