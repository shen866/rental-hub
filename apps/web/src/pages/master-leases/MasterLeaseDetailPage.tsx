import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Descriptions,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Typography,
} from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import {
  ApiError,
  getExpensesControllerListQueryKey,
  useExpensesControllerList,
  useExpensesControllerRecordUtilityBill,
  useMasterLeasesControllerActivate,
  useMasterLeasesControllerForceTerminate,
  useMasterLeasesControllerGetById,
  useMasterLeasesControllerGetDeposit,
  useMasterLeasesControllerPayDeposit,
  useMasterLeasesControllerRenew,
  useMasterLeasesControllerSettleDeposit,
  useMasterLeasesControllerTerminate,
  useMasterMeterReadingsControllerRecord,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type {
  EscalationStepDto,
  Expense,
  ForceTerminateMasterLeaseDto,
  LandlordDepositDetailDto,
  LandlordDepositTransaction,
  MasterLeaseEscalation,
  MasterLeaseUtilityBillingMode,
  RenewMasterLeaseDtoRentCycle,
  TerminateMasterLeaseDto,
} from '@rental-hub/api-client';
import { DetailHeader, EnumStatusTag, PageCard } from '../../components';
import {
  enumLabel,
  enumOptions,
  DEPOSIT_STATUS,
  EXPENSE_CATEGORY,
  EXPENSE_STATUS,
  LEASE_STATUS,
  PAYMENT_METHOD,
  RENT_CYCLE,
  UTILITY_BILLING_MODE,
} from '../../constants/enums';
import { formatAmount, formatDate, formatPercent } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { EscalationFields } from './EscalationFields';

/** 押金流水类型（房东押金只有 PAY/DEDUCT/RECOVER 三种） */
const DEPOSIT_TXN_TYPE: Record<string, string> = {
  PAY: '支付',
  DEDUCT: '扣减',
  RECOVER: '回收',
};

/** 递增档位展示：第 3 期起 +5%；第 6 期起 +100.00 元 */
function formatEscalations(tiers: MasterLeaseEscalation[] | undefined): string {
  if (!tiers?.length) {
    return '-';
  }
  return [...tiers]
    .sort((a, b) => a.startCycle - b.startCycle)
    .map((tier) =>
      tier.type === 'AMOUNT'
        ? `第 ${tier.startCycle} 期起 +${formatAmount(tier.value)} 元`
        : `第 ${tier.startCycle} 期起 +${formatPercent(tier.value)}`,
    )
    .join('；');
}

/** 终止被阻塞时后端 409 body 里的待清租约 */
interface BlockedLease {
  leaseId: string;
  roomId: string;
  roomNo?: string;
  status: string;
  endDate: string;
}

function extractBlockedLeases(error: unknown): BlockedLease[] | null {
  if (!(error instanceof ApiError)) {
    return null;
  }
  const body = error.body as {
    blockedLeases?: BlockedLease[];
    extra?: { blockedLeases?: BlockedLease[] };
  } | null;
  const list = body?.blockedLeases ?? body?.extra?.blockedLeases;
  return Array.isArray(list) && list.length > 0 ? list : null;
}

interface RenewFormValues {
  endDate: Dayjs;
  rentAmount: number;
  rentCycle?: RenewMasterLeaseDtoRentCycle;
  depositAmount?: number;
  utilityBillingMode: MasterLeaseUtilityBillingMode;
  /** METERED 时必填，LANDLORD_BILL 不提交 */
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  freeRentDays?: number;
  escalations?: EscalationStepDto[];
}

interface TerminateFormValues {
  inspectionNote?: string;
  damageDeduction?: number;
  paymentAmount?: number;
  paymentMethod?: string;
  recoverMethod?: string;
  evictionLoss?: number;
  evictionLossNote?: string;
}

interface PayDepositFormValues {
  amount: number;
  method: string;
  paidAt?: Dayjs;
  note?: string;
}

interface SettleDepositFormValues {
  deductAmount?: number;
  recoverAmount?: number;
  recoverMethod?: string;
  note?: string;
}

interface MeterReadingFormValues {
  readingDate: Dayjs;
  waterValue: number;
  powerValue: number;
  note?: string;
}

/** 房东直缴水电账单录入表单 */
interface UtilityBillFormValues {
  waterAmount: number;
  powerAmount: number;
  note?: string;
}

/** 总表抄表记录行（同一天的水/电读数合并） */
interface MeterReadingRow {
  readingDate: string;
  waterValue?: number;
  powerValue?: number;
  note?: string;
}

function toTerminateDto(values: TerminateFormValues): TerminateMasterLeaseDto {
  return {
    inspectionNote: values.inspectionNote,
    damageDeduction: values.damageDeduction,
    paymentAmount: values.paymentAmount,
    paymentMethod:
      values.paymentMethod as TerminateMasterLeaseDto['paymentMethod'],
    recoverMethod:
      values.recoverMethod as TerminateMasterLeaseDto['recoverMethod'],
  };
}

export default function MasterLeaseDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const detailQuery = useMasterLeasesControllerGetById(id);
  const lease = detailQuery.data?.data;

  const expensesQuery = useExpensesControllerList({ masterLeaseId: id });
  const expenses = expensesQuery.data?.data ?? [];

  const depositQuery = useMasterLeasesControllerGetDeposit(id);
  const deposit = (depositQuery.data?.data ??
    null) as LandlordDepositDetailDto | null;

  const unpaidExpensesTotal = expenses
    .filter((e) => e.status === 'UNPAID' || e.status === 'PENDING')
    .reduce((sum, e) => sum + (e.totalAmount - e.paidAmount), 0);

  const depositAvailable = deposit
    ? deposit.paidAmount - deposit.deductedAmount - deposit.refundedAmount
    : 0;

  const [renewOpen, setRenewOpen] = useState(false);
  const [terminateOpen, setTerminateOpen] = useState(false);
  const [forceTerminateOpen, setForceTerminateOpen] = useState(false);
  const [renewForm] = Form.useForm<RenewFormValues>();
  const [terminateForm] = Form.useForm<TerminateFormValues>();
  const [forceTerminateForm] = Form.useForm<TerminateFormValues>();

  const refetchDetail = () => {
    void detailQuery.refetch();
  };

  const activateMutation = useMasterLeasesControllerActivate({
    mutation: {
      onSuccess: () => {
        message.success('合同已激活');
        refetchDetail();
      },
      onError: showError,
    },
  });

  const renewMutation = useMasterLeasesControllerRenew({
    mutation: {
      onSuccess: (res) => {
        message.success('续租成功，已生成接替合同');
        setRenewOpen(false);
        refetchDetail();
        void res;
      },
      onError: showError,
    },
  });

  const showBlockedLeases = (error: unknown): boolean => {
    const blocked = extractBlockedLeases(error);
    if (!blocked) {
      return false;
    }
    modal.warning({
      title: '无法终止：公寓内存在生效中的租约',
      content: (
        <div>
          <p>请先退租或等待以下租约结束，或使用「强制清退」：</p>
          <ul>
            {blocked.map((b) => (
              <li key={b.leaseId}>
                房间 {b.roomNo ?? b.roomId}，状态{' '}
                {enumLabel(LEASE_STATUS, b.status)}，到期日{' '}
                {formatDate(b.endDate)}
              </li>
            ))}
          </ul>
        </div>
      ),
    });
    return true;
  };

  const terminateMutation = useMasterLeasesControllerTerminate({
    mutation: {
      onSuccess: () => {
        message.success('退房完成，合同已终止');
        setTerminateOpen(false);
        refetchDetail();
      },
      onError: (err) => {
        if (!showBlockedLeases(err)) {
          showError(err);
        }
      },
    },
  });

  const forceTerminateMutation = useMasterLeasesControllerForceTerminate({
    mutation: {
      onSuccess: () => {
        message.success('强制清退完成，合同已终止');
        setForceTerminateOpen(false);
        refetchDetail();
      },
      onError: showError,
    },
  });

  if (detailQuery.isLoading) {
    return <Spin style={{ display: 'block', margin: '120px auto' }} />;
  }
  if (!lease) {
    return (
      <div className="ux-card" style={{ padding: 40, textAlign: 'center' }}>
        <Empty description="拿房合同不存在或已被删除" />
      </div>
    );
  }

  const isDraft = lease.status === 'DRAFT';
  const isActive = lease.status === 'ACTIVE';
  // 旧数据可能无该字段，缺省视为抄表结算
  const isMetered = lease.utilityBillingMode !== 'LANDLORD_BILL';

  const onRenew = async () => {
    const values = await renewForm.validateFields();
    // 房东直缴无需单价，提交时不带单价字段
    const isMetered = values.utilityBillingMode === 'METERED';
    renewMutation.mutate({
      id,
      data: {
        endDate: values.endDate.format('YYYY-MM-DD'),
        rentAmount: values.rentAmount,
        rentCycle: values.rentCycle,
        depositAmount: values.depositAmount,
        utilityBillingMode: values.utilityBillingMode,
        ...(isMetered
          ? {
              waterUnitPrice: values.waterUnitPrice,
              powerUnitPrice: values.powerUnitPrice,
            }
          : {}),
        freeRentDays: values.freeRentDays,
        escalations: values.escalations,
      },
    });
  };

  const onTerminate = async () => {
    const values = await terminateForm.validateFields();
    terminateMutation.mutate({ id, data: toTerminateDto(values) });
  };

  const onForceTerminate = async () => {
    const values = await forceTerminateForm.validateFields();
    const data: ForceTerminateMasterLeaseDto = {
      inspectionNote: values.inspectionNote,
      damageDeduction: values.damageDeduction,
      paymentAmount: values.paymentAmount,
      paymentMethod:
        values.paymentMethod as ForceTerminateMasterLeaseDto['paymentMethod'],
      recoverMethod:
        values.recoverMethod as ForceTerminateMasterLeaseDto['recoverMethod'],
      evictionLoss: values.evictionLoss,
      evictionLossNote: values.evictionLossNote,
    };
    forceTerminateMutation.mutate({ id, data });
  };

  const terminateFormItems = (form: 'terminate' | 'force') => (
    <>
      <Form.Item name="inspectionNote" label="验收说明">
        <Input.TextArea rows={2} />
      </Form.Item>
      <Form.Item name="damageDeduction" label="损坏扣款（从押金中扣减）">
        <InputNumber min={0} precision={2} style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item name="paymentAmount" label="现场结清应付金额">
        <InputNumber min={0} precision={2} style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item
        name="paymentMethod"
        label="付款方式"
        rules={[
          ({ getFieldValue }) => ({
            validator: (_, value) =>
              getFieldValue('paymentAmount') && !value
                ? Promise.reject(new Error('结清应付时必须指定付款方式'))
                : Promise.resolve(),
          }),
        ]}
      >
        <Select allowClear options={enumOptions(PAYMENT_METHOD)} />
      </Form.Item>
      <Form.Item name="recoverMethod" label="押金回收方式">
        <Select allowClear options={enumOptions(PAYMENT_METHOD)} />
      </Form.Item>
      {form === 'force' && (
        <>
          <Form.Item name="evictionLoss" label="清退损失金额">
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="evictionLossNote" label="清退损失说明">
            <Input.TextArea rows={2} />
          </Form.Item>
        </>
      )}
    </>
  );

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <DetailHeader
        avatarText={lease.apartment?.name?.[0] ?? '房'}
        title={`${lease.apartment?.name ?? '未命名公寓'} · 房东 ${lease.landlord?.name ?? '-'}`}
        tags={<EnumStatusTag map={LEASE_STATUS} value={lease.status} />}
        sub={
          <>
            {formatDate(lease.startDate)} ~ {formatDate(lease.endDate)} · 账期{' '}
            {enumLabel(RENT_CYCLE, lease.rentCycle)} · 整租租金{' '}
            {formatAmount(lease.rentAmount)}
          </>
        }
        actions={
          <Space>
            <Popconfirm
              title="确认激活该拿房合同？"
              onConfirm={() => activateMutation.mutate({ id })}
            >
              <Button
                type="primary"
                disabled={!isDraft}
                loading={activateMutation.isPending}
              >
                激活
              </Button>
            </Popconfirm>
            <Button disabled={!isActive} onClick={() => setRenewOpen(true)}>
              续租
            </Button>
            <Popconfirm
              title="确认终止该合同？"
              onConfirm={() => setTerminateOpen(true)}
            >
              <Button danger disabled={!isActive}>
                终止
              </Button>
            </Popconfirm>
            <Popconfirm
              title="确认强制清退？该操作不可撤销"
              onConfirm={() => setForceTerminateOpen(true)}
            >
              <Button danger disabled={!isActive}>
                强制清退
              </Button>
            </Popconfirm>
          </Space>
        }
        onBack={() => void navigate(-1)}
      />

      <PageCard>
        <Tabs
          items={[
            {
              key: 'overview',
              label: '概览',
              children: (
                <Descriptions column={3} bordered size="small">
                  <Descriptions.Item label="公寓">
                    {lease.apartment?.name ?? '-'}
                  </Descriptions.Item>
                  <Descriptions.Item label="房东">
                    {lease.landlord?.name ?? '-'}
                  </Descriptions.Item>
                  <Descriptions.Item label="状态">
                    <EnumStatusTag map={LEASE_STATUS} value={lease.status} />
                  </Descriptions.Item>
                  <Descriptions.Item label="起止日期">
                    {formatDate(lease.startDate)} ~ {formatDate(lease.endDate)}
                  </Descriptions.Item>
                  <Descriptions.Item label="账期">
                    {enumLabel(RENT_CYCLE, lease.rentCycle)}
                  </Descriptions.Item>
                  <Descriptions.Item label="整租租金">
                    {formatAmount(lease.rentAmount)}
                  </Descriptions.Item>
                  <Descriptions.Item label="付房东押金">
                    {formatAmount(lease.depositAmount)}
                  </Descriptions.Item>
                  <Descriptions.Item label="水电结算方式">
                    {enumLabel(UTILITY_BILLING_MODE, lease.utilityBillingMode)}
                  </Descriptions.Item>
                  {isMetered && (
                    <>
                      <Descriptions.Item label="水费单价">
                        {formatAmount(lease.waterUnitPrice)}
                      </Descriptions.Item>
                      <Descriptions.Item label="电费单价">
                        {formatAmount(lease.powerUnitPrice)}
                      </Descriptions.Item>
                    </>
                  )}
                  <Descriptions.Item label="免租天数">
                    {lease.freeRentDays ?? 0} 天
                  </Descriptions.Item>
                  <Descriptions.Item label="起收租日期（计费起点）">
                    {formatDate(lease.rentStartDate)}
                  </Descriptions.Item>
                  <Descriptions.Item label="递增档位">
                    {formatEscalations(lease.escalations)}
                  </Descriptions.Item>
                  <Descriptions.Item label="退房时间">
                    {formatDate(lease.terminatedAt)}
                  </Descriptions.Item>
                  <Descriptions.Item label="创建时间">
                    {formatDate(lease.createdAt)}
                  </Descriptions.Item>
                  <Descriptions.Item label="更新时间">
                    {formatDate(lease.updatedAt)}
                  </Descriptions.Item>
                </Descriptions>
              ),
            },
            {
              key: 'deposit',
              label: '押金',
              children: <DepositTab masterLeaseId={id} />,
            },
            {
              key: 'meter',
              label: '总表抄表',
              children: isMetered ? (
                <MeterReadingTab
                  masterLeaseId={id}
                  onRecorded={() => {
                    void queryClient.invalidateQueries({
                      queryKey: getExpensesControllerListQueryKey({
                        masterLeaseId: id,
                      }),
                    });
                  }}
                />
              ) : (
                <Empty description="该合同为房东直缴，无需抄表；水电在「应付记录」中按房东账单录入" />
              ),
            },
            {
              key: 'expenses',
              label: '应付记录',
              children: (
                <ExpensesTab
                  masterLeaseId={id}
                  utilityBillingMode={lease.utilityBillingMode}
                />
              ),
            },
          ]}
        />
      </PageCard>

      <Modal
        title="续租"
        open={renewOpen}
        onOk={() => void onRenew()}
        confirmLoading={renewMutation.isPending}
        onCancel={() => setRenewOpen(false)}
        destroyOnHidden
        width={640}
      >
        <Form
          form={renewForm}
          layout="vertical"
          preserve={false}
          initialValues={{
            rentAmount: lease.rentAmount,
            rentCycle: lease.rentCycle,
            depositAmount: lease.depositAmount,
            utilityBillingMode: lease.utilityBillingMode ?? 'METERED',
            waterUnitPrice: lease.waterUnitPrice,
            powerUnitPrice: lease.powerUnitPrice,
            freeRentDays: lease.freeRentDays,
            escalations: lease.escalations,
          }}
        >
          <Form.Item
            name="endDate"
            label="新合同结束日期"
            rules={[{ required: true, message: '请选择结束日期' }]}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label="整租租金"
            rules={[{ required: true, message: '请输入租金' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="rentCycle" label="账期">
            <Select allowClear options={enumOptions(RENT_CYCLE)} />
          </Form.Item>
          <Form.Item name="depositAmount" label="付房东押金">
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="utilityBillingMode"
            label="水电结算方式"
            rules={[{ required: true, message: '请选择水电结算方式' }]}
          >
            <Select options={enumOptions(UTILITY_BILLING_MODE)} />
          </Form.Item>
          {/* 单价仅抄表结算时需要 */}
          <Form.Item noStyle shouldUpdate>
            {({ getFieldValue }) =>
              getFieldValue('utilityBillingMode') === 'METERED' && (
                <Space.Compact block>
                  <Form.Item
                    name="waterUnitPrice"
                    label="水费单价"
                    style={{ width: '50%' }}
                    rules={[{ required: true, message: '请输入水费单价' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                  <Form.Item
                    name="powerUnitPrice"
                    label="电费单价"
                    style={{ width: '50%' }}
                    rules={[{ required: true, message: '请输入电费单价' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                </Space.Compact>
              )
            }
          </Form.Item>
          <Form.Item name="freeRentDays" label="免租天数">
            <InputNumber min={0} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <EscalationFields />
        </Form>
      </Modal>

      <Modal
        title="终止合同（退房）"
        open={terminateOpen}
        onOk={() => void onTerminate()}
        confirmLoading={terminateMutation.isPending}
        onCancel={() => setTerminateOpen(false)}
        destroyOnHidden
        width={640}
      >
        <Typography.Paragraph type="secondary">
          未结应付合计：{formatAmount(unpaidExpensesTotal)} 元；房东押金可用额：
          {formatAmount(depositAvailable)}{' '}
          元。退房将结清未结应付，押金按房东验收结果扣减/回收。
        </Typography.Paragraph>
        <Form form={terminateForm} layout="vertical" preserve={false}>
          {terminateFormItems('terminate')}
        </Form>
      </Modal>

      <Modal
        title="强制清退"
        open={forceTerminateOpen}
        onOk={() => void onForceTerminate()}
        confirmLoading={forceTerminateMutation.isPending}
        onCancel={() => setForceTerminateOpen(false)}
        destroyOnHidden
        width={640}
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="强制清退将无视在住租约直接终止合同，清退损失会记入该公寓应付。"
        />
        <Typography.Paragraph type="secondary">
          未结应付合计：{formatAmount(unpaidExpensesTotal)} 元；房东押金可用额：
          {formatAmount(depositAvailable)}{' '}
          元。将结清未结应付，押金按房东验收结果扣减/回收。
        </Typography.Paragraph>
        <Form form={forceTerminateForm} layout="vertical" preserve={false}>
          {terminateFormItems('force')}
        </Form>
      </Modal>
    </Space>
  );
}

/** 押金 Tab：付房东押金详情 + 流水 + 支付/清算 */
function DepositTab({ masterLeaseId }: { masterLeaseId: string }) {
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
  const [settleOpen, setSettleOpen] = useState(false);
  const [payForm] = Form.useForm<PayDepositFormValues>();
  const [settleForm] = Form.useForm<SettleDepositFormValues>();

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

  const settleMutation = useMasterLeasesControllerSettleDeposit({
    mutation: {
      onSuccess: () => {
        message.success('押金清算完成');
        setSettleOpen(false);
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

  const onSettle = async () => {
    const values = await settleForm.validateFields();
    settleMutation.mutate({
      id: masterLeaseId,
      data: {
        deductAmount: values.deductAmount,
        recoverAmount: values.recoverAmount,
        recoverMethod: values.recoverMethod as never,
        note: values.note,
      },
    });
  };

  const txnColumns: ColumnsType<LandlordDepositTransaction> = [
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      render: (v: string) => DEPOSIT_TXN_TYPE[v] ?? v,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      render: (v: number) => formatAmount(v),
    },
    {
      title: '方式',
      dataIndex: 'method',
      key: 'method',
      render: (v: string | null) => enumLabel(PAYMENT_METHOD, v),
    },
    {
      title: '时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      render: (v: string) => formatDate(v),
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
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
        <Button onClick={() => setSettleOpen(true)}>押金清算</Button>
      </Space>
      <Table
        rowKey="id"
        size="small"
        columns={txnColumns}
        dataSource={deposit?.transactions ?? []}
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

      <Modal
        title="押金清算"
        open={settleOpen}
        onOk={() => void onSettle()}
        confirmLoading={settleMutation.isPending}
        onCancel={() => setSettleOpen(false)}
        destroyOnHidden
      >
        <Form form={settleForm} layout="vertical" preserve={false}>
          <Form.Item name="deductAmount" label="被房东扣减金额（欠费/损坏）">
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="recoverAmount" label="从房东处回收金额">
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="recoverMethod" label="回收方式">
            <Select allowClear options={enumOptions(PAYMENT_METHOD)} />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}

/** 总表抄表 Tab：抄表记录 + 录入读数（回写应付水电） */
function MeterReadingTab({
  masterLeaseId,
  onRecorded,
}: {
  masterLeaseId: string;
  onRecorded: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [recordOpen, setRecordOpen] = useState(false);
  const [form] = Form.useForm<MeterReadingFormValues>();

  // 列表接口的 apartmentId 过滤只匹配分表（meter.room.apartmentId），
  // 总表读数挂在公寓级表计上，只能全量拉取后按 masterLeaseId 过滤
  const readingsQuery = useMeterReadingsControllerList();
  const masterReadings = (readingsQuery.data?.data ?? []).filter(
    (reading) =>
      reading.masterLeaseId === masterLeaseId &&
      reading.meter?.scope === 'APARTMENT',
  );

  /** 按抄表日期分组的记录行（同一天的水/电读数合并为一行） */
  const readingRows = (() => {
    const byDate = new Map<string, MeterReadingRow>();
    for (const reading of masterReadings) {
      const row = byDate.get(reading.readingDate) ?? {
        readingDate: reading.readingDate,
      };
      if (reading.meter.type === 'WATER') {
        row.waterValue = reading.value;
      } else if (reading.meter.type === 'POWER') {
        row.powerValue = reading.value;
      }
      if (reading.note) {
        row.note = row.note ? `${row.note}；${reading.note}` : reading.note;
      }
      byDate.set(reading.readingDate, row);
    }
    return [...byDate.values()].sort((a, b) =>
      b.readingDate.localeCompare(a.readingDate),
    );
  })();

  const lastReadings = (() => {
    const latest = new Map<string, { date: string; value: number }>();
    for (const reading of masterReadings) {
      const existing = latest.get(reading.meter.type);
      if (!existing || reading.readingDate > existing.date) {
        latest.set(reading.meter.type, {
          date: reading.readingDate,
          value: reading.value,
        });
      }
    }
    return {
      water: latest.get('WATER')?.value,
      power: latest.get('POWER')?.value,
    };
  })();

  const recordMutation = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess: () => {
        message.success('抄表已录入，应付水电已回写');
        setRecordOpen(false);
        void readingsQuery.refetch();
        onRecorded();
      },
      onError: showError,
    },
  });

  const openRecordModal = () => {
    form.setFieldsValue({
      waterValue: lastReadings.water,
      powerValue: lastReadings.power,
    });
    setRecordOpen(true);
  };

  const onSubmit = async () => {
    const values = await form.validateFields();
    recordMutation.mutate({
      id: masterLeaseId,
      data: {
        readingDate: values.readingDate.format('YYYY-MM-DD'),
        waterValue: values.waterValue,
        powerValue: values.powerValue,
        note: values.note,
      },
    });
  };

  const columns: ColumnsType<MeterReadingRow> = [
    {
      title: '抄表日期',
      dataIndex: 'readingDate',
      key: 'readingDate',
      render: (v: string) => formatDate(v),
    },
    {
      title: '水表读数',
      dataIndex: 'waterValue',
      key: 'waterValue',
      align: 'right',
      render: (v: number | undefined) => v ?? '-',
    },
    {
      title: '电表读数',
      dataIndex: 'powerValue',
      key: 'powerValue',
      align: 'right',
      render: (v: number | undefined) => v ?? '-',
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      render: (v: string | undefined) => v ?? '-',
    },
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Space>
        <Button type="primary" onClick={openRecordModal}>
          录入抄表
        </Button>
        <Typography.Text type="secondary">
          录入总表读数后，系统会按总表用量与水电单价自动回写该拿房合同的应付水电。
        </Typography.Text>
      </Space>
      <Table
        rowKey="readingDate"
        size="small"
        loading={readingsQuery.isLoading}
        columns={columns}
        dataSource={readingRows}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="录入抄表"
        open={recordOpen}
        onOk={() => void onSubmit()}
        confirmLoading={recordMutation.isPending}
        onCancel={() => setRecordOpen(false)}
        destroyOnHidden
      >
        {(lastReadings.water !== undefined ||
          lastReadings.power !== undefined) && (
          <Alert
            type="info"
            style={{ marginBottom: 16 }}
            message={`上次总表读数：水表 ${lastReadings.water ?? '-'} / 电表 ${
              lastReadings.power ?? '-'
            }`}
          />
        )}
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item
            name="readingDate"
            label="抄表日期"
            rules={[{ required: true, message: '请选择抄表日期' }]}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="waterValue"
            label="水表读数"
            rules={[{ required: true, message: '请输入水表读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="powerValue"
            label="电表读数"
            rules={[{ required: true, message: '请输入电表读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}

/** 应付记录 Tab：该拿房合同下的应付列表（房东直缴时可录入水电账单） */
function ExpensesTab({
  masterLeaseId,
  utilityBillingMode,
}: {
  masterLeaseId: string;
  utilityBillingMode?: MasterLeaseUtilityBillingMode;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const expensesQuery = useExpensesControllerList({ masterLeaseId });

  const [utilityBillTarget, setUtilityBillTarget] = useState<Expense | null>(
    null,
  );
  const [utilityBillForm] = Form.useForm<UtilityBillFormValues>();

  const recordUtilityBillMutation = useExpensesControllerRecordUtilityBill({
    mutation: {
      onSuccess: () => {
        message.success('水电账单已录入');
        setUtilityBillTarget(null);
        void expensesQuery.refetch();
      },
      onError: showError,
    },
  });

  const onRecordUtilityBill = async () => {
    if (!utilityBillTarget) {
      return;
    }
    const values = await utilityBillForm.validateFields();
    recordUtilityBillMutation.mutate({
      id: utilityBillTarget.id,
      data: {
        waterAmount: values.waterAmount,
        powerAmount: values.powerAmount,
        note: values.note,
      },
    });
  };

  const columns: ColumnsType<Expense> = [
    {
      title: '账期',
      dataIndex: 'billingDate',
      key: 'billingDate',
      render: (v: string) => formatDate(v),
    },
    {
      title: '类别',
      key: 'category',
      render: (_, r) => {
        const categories = [
          ...new Set((r.items ?? []).map((item) => item.category)),
        ];
        return categories.length > 0
          ? categories.map((c) => enumLabel(EXPENSE_CATEGORY, c)).join('、')
          : '-';
      },
    },
    {
      title: '金额',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      align: 'right',
      render: (v: number) => formatAmount(v),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (v: string) => <EnumStatusTag map={EXPENSE_STATUS} value={v} />,
    },
    {
      title: '应付日期',
      dataIndex: 'dueDate',
      key: 'dueDate',
      render: (v: string) => formatDate(v),
    },
    {
      title: '操作',
      key: 'action',
      render: (_, r) =>
        // 房东直缴的待录账应付，按房东账单录入水电金额
        r.status === 'PENDING' && utilityBillingMode === 'LANDLORD_BILL' ? (
          <Button
            type="link"
            size="small"
            onClick={() => setUtilityBillTarget(r)}
          >
            录入水电账单
          </Button>
        ) : (
          '-'
        ),
    },
  ];

  return (
    <>
      <Table
        rowKey="id"
        loading={expensesQuery.isLoading}
        columns={columns}
        dataSource={expensesQuery.data?.data ?? []}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="录入水电账单"
        open={utilityBillTarget !== null}
        onOk={() => void onRecordUtilityBill()}
        confirmLoading={recordUtilityBillMutation.isPending}
        onCancel={() => setUtilityBillTarget(null)}
        destroyOnHidden
        width={480}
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
            <Input.TextArea rows={2} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
