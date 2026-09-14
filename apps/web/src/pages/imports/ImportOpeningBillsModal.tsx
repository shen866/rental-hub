import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  InputNumber,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQueryClient } from '@tanstack/react-query';
import {
  getImportsControllerHandoversQueryKey,
  getImportsControllerOpeningBillsQueryKey,
  useImportsControllerOpeningBills,
  useImportsControllerVerifyOpeningBills,
} from '@rental-hub/api-client';
import type {
  ImportHandoverItemDto,
  OpeningBillItemDto,
  OpeningBillVerifyResultDto,
  VerifyOpeningBillsItemDto,
} from '@rental-hub/api-client';
import {
  EmptyState,
  RoomTenantCell,
  SearchInput,
  StatCard,
} from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 单次批量核实的账单数上限，与后端 DTO 的 @ArrayMaxSize 一致 */
const MAX_VERIFY_ITEMS = 200;

const describeBill = (bill: OpeningBillItemDto) =>
  `${bill.apartmentName} ${bill.roomNo} · ${bill.billRef ?? '无来源编号'}`;

/** 跨租约批量核实期初已收：只提交填写了金额的账单，失败项可原地重试。 */
export function ImportOpeningBillsModal({
  leases,
  batchId,
  onClose,
}: {
  /** 当前任务内的导入租约，用于来源台账与租约筛选 */
  leases: ImportHandoverItemDto[];
  batchId?: string;
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<Record<string, number | null>>();
  const [sourceName, setSourceName] = useState<string>();
  const [leaseId, setLeaseId] = useState<string>();
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState<OpeningBillVerifyResultDto[]>([]);
  const [submitted, setSubmitted] = useState<VerifyOpeningBillsItemDto[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  /** 本次提交的账单：失败重试与结果标注都只针对它们 */
  const submittedRef = useRef<VerifyOpeningBillsItemDto[]>([]);
  const { page, pageSize, pagination } = usePagination({
    resetDeps: [sourceName, leaseId, keyword],
  });

  const { data, isLoading, isError, refetch } =
    useImportsControllerOpeningBills({
      page,
      pageSize,
      batchId,
      sourceName,
      leaseId,
      keyword: keyword.trim() || undefined,
    });
  const bills = data?.data.items ?? [];
  const summary = data?.data.summary;
  const total = data?.data.total ?? 0;

  const sourceOptions = useMemo(
    () =>
      [
        ...new Set(
          leases
            .map((item) => item.lease.importHandover?.sourceName)
            .filter((name): name is string => !!name),
        ),
      ].map((name) => ({ value: name, label: name })),
    [leases],
  );
  const leaseOptions = leases
    .filter(
      (item) =>
        !sourceName || item.lease.importHandover?.sourceName === sourceName,
    )
    .map((item) => ({
      value: item.lease.id,
      label: `${item.lease.room?.apartment?.name ?? ''} ${item.lease.room?.roomNo ?? ''} · ${item.lease.tenant?.name ?? '待补录租客'}`,
    }));

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: getImportsControllerOpeningBillsQueryKey(),
    });
    void queryClient.invalidateQueries({
      queryKey: getImportsControllerHandoversQueryKey(),
    });
    void queryClient.invalidateQueries({
      queryKey: ['/api/v1/staff/bills'],
    });
  };

  const mutation = useImportsControllerVerifyOpeningBills({
    mutation: {
      onSuccess: (response) => {
        const outcomes = response.data;
        setResults(outcomes);
        setSubmitted(submittedRef.current);
        setLabels((previous) => ({
          ...previous,
          ...Object.fromEntries(
            bills.map((bill) => [bill.billId, describeBill(bill)]),
          ),
        }));
        form.resetFields();
        refresh();
        const failed = outcomes.filter((outcome) => !outcome.success).length;
        message.success(
          `成功 ${outcomes.length - failed} 张，失败 ${failed} 张`,
        );
      },
      onError: showError,
    },
  });

  /** 只核实本次明确填写金额的账单；未填写的保持待核实，不补零。 */
  const verify = (items: VerifyOpeningBillsItemDto[]) => {
    if (!items.length) {
      message.warning('请先填写需要核实的累计已收');
      return;
    }
    if (items.length > MAX_VERIFY_ITEMS) {
      message.warning(
        `单次最多核实 ${MAX_VERIFY_ITEMS} 张账单，请分批保存已填写的金额`,
      );
      return;
    }
    submittedRef.current = items;
    mutation.mutate({ data: { items } });
  };

  const saveEntered = async () => {
    try {
      await form.validateFields();
    } catch {
      return;
    }
    verify(
      Object.entries(form.getFieldsValue())
        .filter(([, value]) => typeof value === 'number')
        .map(([billId, paidAmount]) => ({
          billId,
          paidAmount: paidAmount,
        })),
    );
  };

  const failedItems = results
    .filter((outcome) => !outcome.success)
    .map((outcome) => submitted.find((item) => item.billId === outcome.billId))
    .filter((item): item is VerifyOpeningBillsItemDto => !!item);

  const columns: ColumnsType<OpeningBillItemDto> = [
    {
      title: '公寓 · 房间',
      key: 'room',
      render: (_, bill) => (
        <RoomTenantCell
          title={bill.roomNo}
          tenant={bill.tenantName ?? '待补录租客'}
          sub={bill.apartmentName}
        />
      ),
    },
    {
      title: '来源租约编号',
      key: 'leaseRef',
      render: (_, bill) => bill.leaseRef ?? '-',
    },
    {
      title: '账单编号',
      key: 'billRef',
      render: (_, bill) => bill.billRef ?? '-',
    },
    {
      title: '费用期间',
      key: 'period',
      render: (_, bill) =>
        bill.periodStart
          ? `${formatDate(bill.periodStart)} ~ ${formatDate(bill.periodEnd)}`
          : '-',
    },
    {
      title: '应付日期',
      key: 'dueDate',
      render: (_, bill) => formatDate(bill.dueDate),
    },
    {
      title: '原应收',
      key: 'totalAmount',
      align: 'right',
      render: (_, bill) => (
        <Space orientation="vertical" size={0}>
          <Typography.Text>{formatAmount(bill.totalAmount)}</Typography.Text>
          {bill.reductionAmount > 0 && (
            <Typography.Text type="secondary">
              减免 {formatAmount(bill.reductionAmount)}
            </Typography.Text>
          )}
        </Space>
      ),
    },
    {
      title: '累计已收（截至数据截止日前一日）',
      key: 'paidAmount',
      width: 250,
      render: (_, bill) => (
        <Form.Item
          name={bill.billId}
          rules={[
            {
              type: 'number',
              max: bill.totalAmount,
              message: '不能超过原应收',
            },
          ]}
          style={{ marginBottom: 0 }}
        >
          <InputNumber
            aria-label={`${bill.billRef ?? bill.billId}累计已收`}
            min={0}
            precision={2}
            prefix="￥"
            placeholder="留空则不提交"
            style={{ width: '100%' }}
          />
        </Form.Item>
      ),
    },
  ];

  return (
    <Drawer
      title="批量核实期初已收"
      size={1080}
      open
      onClose={onClose}
      footer={
        <Space wrap>
          <Button
            type="primary"
            loading={mutation.isPending}
            disabled={isLoading || isError}
            onClick={() => void saveEntered()}
          >
            保存已填项
          </Button>
          {failedItems.length > 0 && (
            <Button
              disabled={mutation.isPending}
              onClick={() => verify(failedItems)}
            >
              重试失败项（{failedItems.length}）
            </Button>
          )}
          <Button disabled={mutation.isPending} onClick={onClose}>
            关闭
          </Button>
          <Typography.Text type="secondary">
            只核实本次填写金额的账单；未填写的保持待核实，不会补零。金额不得超过原应收。
          </Typography.Text>
        </Space>
      }
    >
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <div className="ux-kpi-grid">
          <StatCard
            title="待核实账单"
            value={summary?.billCount ?? 0}
            sub="筛选范围内"
          />
          <StatCard
            title="涉及租约"
            value={summary?.leaseCount ?? 0}
            sub="筛选范围内"
          />
          <StatCard
            title="应收合计"
            value={summary?.amountTotal ?? 0}
            amount
            sub="按减免后应收合计"
          />
        </div>
        <Space wrap>
          <Select
            allowClear
            showSearch
            style={{ width: 220 }}
            placeholder="全部来源台账"
            aria-label="来源台账"
            value={sourceName}
            options={sourceOptions}
            onChange={(value) => {
              setSourceName(value);
              setLeaseId(undefined);
            }}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: 260 }}
            placeholder="全部租约"
            aria-label="租约"
            value={leaseId}
            options={leaseOptions}
            onChange={setLeaseId}
          />
          <SearchInput
            width={260}
            placeholder="搜索房间号、租客姓名或来源账单编号"
            value={keyword}
            onChange={setKeyword}
          />
        </Space>
        {isError && (
          <Alert
            type="error"
            showIcon
            title="待核实账单加载失败"
            action={<Button onClick={() => void refetch()}>重试</Button>}
          />
        )}
        {results.length > 0 && (
          <Alert
            type={failedItems.length ? 'warning' : 'success'}
            showIcon
            title={`本次成功 ${results.length - failedItems.length} 张，失败 ${failedItems.length} 张`}
            description={
              failedItems.length
                ? '失败账单保持待核实，可修改金额后重试。'
                : '已填写的账单均已核实，列表与待启用检查已刷新。'
            }
          />
        )}
        {results.length > 0 && (
          <Table<OpeningBillVerifyResultDto>
            size="small"
            rowKey="billId"
            dataSource={results}
            pagination={false}
            columns={[
              {
                title: '账单',
                key: 'bill',
                render: (_, outcome) =>
                  labels[outcome.billId] ??
                  bills.find((bill) => bill.billId === outcome.billId)
                    ?.roomNo ??
                  outcome.billId,
              },
              {
                title: '结果',
                key: 'status',
                width: 100,
                render: (_, outcome) => (
                  <Tag color={outcome.success ? 'green' : 'red'}>
                    {outcome.success ? '成功' : '失败'}
                  </Tag>
                ),
              },
              {
                title: '原因',
                key: 'error',
                render: (_, outcome) => outcome.error ?? '-',
              },
              {
                title: '操作',
                key: 'action',
                width: 100,
                render: (_, outcome) => {
                  const item = submitted.find(
                    (value) => value.billId === outcome.billId,
                  );
                  return outcome.success || !item ? null : (
                    <Button
                      size="small"
                      disabled={mutation.isPending}
                      onClick={() => verify([item])}
                    >
                      重试
                    </Button>
                  );
                },
              },
            ]}
          />
        )}
        <Form form={form}>
          <Table<OpeningBillItemDto>
            rowKey="billId"
            columns={columns}
            dataSource={bills}
            loading={isLoading}
            scroll={{ x: 'max-content' }}
            locale={{
              emptyText: (
                <EmptyState text="暂无待核实账单，全部期初已收均已核实" />
              ),
            }}
            pagination={{ ...pagination, total }}
          />
        </Form>
      </Space>
    </Drawer>
  );
}
