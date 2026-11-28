import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Empty,
  Form,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Switch,
  Tabs,
  Typography,
} from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import dayjs, { type Dayjs } from 'dayjs';
import {
  billClassification,
  billBillingPeriodName,
  billBillingMonth,
  billName,
  billSourceLabels,
  getLeasesControllerListQueryKey,
  useBillsControllerList,
  useLeasesControllerGetById,
  useLeasesControllerRenew,
  useLeasesControllerUpdate,
  type Bill,
  type Deposit,
  type LeaseFee,
  type RenewLeaseDto,
  type UpdateLeaseDto,
} from '@rental-hub/api-client';
import {
  DetailHeader,
  EnumStatusTag,
  ResizableTable,
  StatusTag,
} from '../../components';
import { TenantFormModal } from '../../components/TenantFormModal';
import { useAuth } from '../../auth/AuthContext';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { useErrorMessage } from '../../lib/http';
import { formatAmount, formatDate } from '../../lib/format';
import {
  BILL_STATUS,
  DEPOSIT_STATUS,
  DEPOSIT_TYPE,
  enumLabel,
  enumOptions,
  LEASE_STATUS,
  RENT_CYCLE,
} from '../../constants/enums';
import LeaseCheckoutPlanActions from './LeaseCheckoutPlanActions';
import LeaseKeysCard from './LeaseKeysCard';
import LeaseChargesCard from './LeaseChargesCard';
import TerminateLeaseButton from './TerminateLeaseButton';
import TransferLeaseButton from './TransferLeaseButton';
import LeaseMeterReadingsTab from './LeaseMeterReadingsTab';
import LeaseContractsTab from './LeaseContractsTab';
import { LeaseFeeFields } from './LeaseFeeFields';

type ActionModal = 'update' | 'renew' | null;

interface UpdateForm {
  rentAmount: number;
  paymentDay: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  endDate?: Dayjs;
  fees?: { name?: string; amount?: number }[];
}

interface RenewForm {
  fees?: { name?: string; amount?: number }[];
  endDate: Dayjs;
  rentCycle?: string;
  rentAmount?: number;
  paymentDay?: number;
  waterUnitPrice?: number;
  powerUnitPrice?: number;
}

/** 租期展示文本：无结束日（自动续租的不定期租约）显示「不定期」 */
function periodText(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  return `${formatDate(start)} ~ ${end ? formatDate(end) : '不定期'}`;
}

/** 查看租约与费用，按当前权限办理续租、变更和退租。 */
export default function LeaseDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [updateForm] = Form.useForm<UpdateForm>();
  const [renewForm] = Form.useForm<RenewForm>();

  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ActionModal>(null);

  const tableSticky = useStickyTable();

  const { data, isLoading, refetch } = useLeasesControllerGetById(id);

  // 账单按租约服务端分页（逾期在前、截止日升序）
  const {
    page: billsPage,
    pageSize: billsPageSize,
    pagination: billsPagination,
  } = usePagination();

  const billsQuery = useBillsControllerList({
    leaseId: id,
    page: billsPage,
    pageSize: billsPageSize,
  });

  const onSuccess = (text: string) => () => {
    message.success(text);
    setActiveModal(null);
    void refetch();
    void billsQuery.refetch();
    void queryClient.invalidateQueries({
      queryKey: getLeasesControllerListQueryKey(),
    });
  };

  const updateMutation = useLeasesControllerUpdate({
    mutation: { onSuccess: onSuccess('租约已变更'), onError: showError },
  });
  // 独立的到期自动续租开关：仅传 autoRenew 单字段（后端 update 支持部分更新）
  const autoRenewMutation = useLeasesControllerUpdate({
    mutation: {
      onSuccess: (_data, variables) => {
        message.success(
          variables.data.autoRenew
            ? '已开启到期自动续租'
            : '已关闭到期自动续租',
        );
        void refetch();
        void queryClient.invalidateQueries({
          queryKey: getLeasesControllerListQueryKey(),
        });
      },
      onError: showError,
    },
  });
  const renewMutation = useLeasesControllerRenew({
    mutation: {
      onSuccess: onSuccess('原合同续约成功'),
      onError: showError,
    },
  });

  const lease = data?.data;
  const permissions = user?.role?.permissions ?? [];
  const canManageLease =
    permissions.includes('*') || permissions.includes('lease:manage');
  const bills = billsQuery.data?.data?.items ?? [];
  const billsTotal = billsQuery.data?.data?.total ?? 0;

  if (isLoading) {
    return (
      <Card style={{ textAlign: 'center' }}>
        <Spin />
      </Card>
    );
  }
  if (!lease) {
    return (
      <Card>
        <Empty description="租约不存在" />
      </Card>
    );
  }

  const { status } = lease;
  const canUpdate =
    (permissions.includes('*') || permissions.includes('lease:correct')) &&
    (status === 'ACTIVE' || status === 'RENEWING');
  const canRenewOrTerminate = [
    'ACTIVE',
    'PENDING_CHECKOUT',
    'RENEWING',
  ].includes(status);
  // 自动续租中的「不定期」租约：无固定结束日，退租不构成违约
  const isOpenEnded = lease.endDate === null || lease.endDate === undefined;
  const autoRenewText = lease.autoRenew
    ? '开启（到期未退自动转不定期）'
    : '关闭（到期后显示到期未退房）';

  /** 以当前合同值初始化变更表单。 */
  const openUpdate = () => {
    updateForm.setFieldsValue({
      rentAmount: lease.rentAmount,
      paymentDay: lease.paymentDay,
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
      fees: (lease.fees ?? []).map((fee) => ({
        name: fee.name,
        amount: fee.amount,
      })),
      ...(lease.endDate ? { endDate: dayjs(lease.endDate) } : {}),
    });
    setActiveModal('update');
  };

  /** 以当前合同条款初始化续租表单。 */
  const openRenew = () => {
    renewForm.setFieldsValue({
      rentCycle: lease.rentCycle,
      fees: lease.fees.map(({ name, amount }) => ({ name, amount })),
      rentAmount: lease.rentAmount,
      paymentDay: lease.paymentDay,
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
    });
    setActiveModal('renew');
  };

  /** 按变更表单提交当前租约。 */
  const onUpdate = (values: UpdateForm) => {
    const dto: UpdateLeaseDto = {
      rentAmount: values.rentAmount,
      paymentDay: values.paymentDay,
      waterUnitPrice: values.waterUnitPrice,
      powerUnitPrice: values.powerUnitPrice,
      ...(values.endDate
        ? { endDate: values.endDate.format('YYYY-MM-DD') }
        : {}),
      fees: (values.fees ?? [])
        .filter((fee) => fee.name?.trim() && fee.amount != null)
        .map((fee) => ({ name: fee.name.trim(), amount: fee.amount })),
    };
    updateMutation.mutate({ id, data: dto });
  };

  /** 按续租表单提交当前租约。 */
  const onRenew = (values: RenewForm) => {
    const dto: RenewLeaseDto = {
      endDate: values.endDate.format('YYYY-MM-DD'),
      ...(values.rentCycle
        ? { rentCycle: values.rentCycle as RenewLeaseDto['rentCycle'] }
        : {}),
      ...(values.rentAmount !== undefined && values.rentAmount !== null
        ? { rentAmount: values.rentAmount }
        : {}),
      ...(values.paymentDay !== undefined && values.paymentDay !== null
        ? { paymentDay: values.paymentDay }
        : {}),
      fees: (values.fees ?? [])
        .filter((fee) => fee.name?.trim() && fee.amount != null)
        .map((fee) => ({ name: fee.name.trim(), amount: fee.amount })),
      waterUnitPrice: values.waterUnitPrice ?? lease.waterUnitPrice,
      powerUnitPrice: values.powerUnitPrice ?? lease.powerUnitPrice,
    };
    renewMutation.mutate({ id, data: dto });
  };

  const refreshLeaseAndBills = () => {
    void refetch();
    void billsQuery.refetch();
    void queryClient.invalidateQueries({
      queryKey: getLeasesControllerListQueryKey(),
    });
  };

  const refreshLease = () => {
    void refetch();
    void queryClient.invalidateQueries({
      queryKey: getLeasesControllerListQueryKey(),
    });
  };

  return (
    <div>
      <DetailHeader
        avatarText={lease.tenant?.name?.[0] ?? '租'}
        title={`${lease.tenant?.name || '未填写姓名'} · ${lease.room?.apartment?.name ?? ''}-${lease.room?.roomNo ?? ''}`}
        tags={
          <>
            <EnumStatusTag map={LEASE_STATUS} value={lease.status} />
            {lease.hasExpired && <StatusTag tone="red">到期未退房</StatusTag>}
            {isOpenEnded && <StatusTag tone="blue">不定期</StatusTag>}
            {lease.checkoutPlan && (
              <StatusTag tone="blue">
                约定退租日 {lease.checkoutPlan.terminateDate}
              </StatusTag>
            )}
          </>
        }
        sub={
          <>
            {periodText(lease.startDate, lease.endDate)} · 支付周期{' '}
            {enumLabel(RENT_CYCLE, lease.rentCycle)} · 每期租金{' '}
            {formatAmount(lease.rentAmount)}
          </>
        }
        actions={
          <Space wrap>
            {lease.checkoutPlan && canManageLease && (
              <LeaseCheckoutPlanActions
                lease={lease}
                terminateDate={lease.checkoutPlan.terminateDate}
              />
            )}
            {lease.tenant?.profileStatus === 'PENDING' && (
              <Button onClick={() => setTenantModalOpen(true)}>
                补录租客信息
              </Button>
            )}
            {canUpdate && <Button onClick={openUpdate}>变更</Button>}
            {canRenewOrTerminate && (
              <Button onClick={openRenew}>原合同续约</Button>
            )}
            {canRenewOrTerminate && !lease.checkoutPlan && (
              <TransferLeaseButton
                lease={lease}
                onSuccess={refreshLeaseAndBills}
              />
            )}
            {canRenewOrTerminate && !lease.checkoutPlan && canManageLease && (
              <TerminateLeaseButton lease={lease} onSuccess={refreshLease} />
            )}
          </Space>
        }
        onBack={() => void navigate('/leases')}
      />

      {tenantModalOpen && lease.tenant && (
        <TenantFormModal
          tenant={lease.tenant}
          onClose={() => setTenantModalOpen(false)}
          onSaved={() => {
            void refetch();
          }}
        />
      )}
      <Tabs
        items={[
          ...(permissions.includes('*') || permissions.includes('bill:view')
            ? [
                {
                  key: 'charges',
                  label: '关联费用与钥匙',
                  children: (
                    <>
                      <LeaseChargesCard
                        leaseId={lease.id}
                        startDate={lease.startDate}
                        active={
                          !['TERMINATED', 'HANDED_OVER'].includes(lease.status)
                        }
                        canManageBills={
                          permissions.includes('*') ||
                          permissions.includes('bill:manage')
                        }
                      />
                      <LeaseKeysCard
                        leaseId={lease.id}
                        active={
                          !['TERMINATED', 'HANDED_OVER'].includes(lease.status)
                        }
                        canManage={
                          canManageLease &&
                          (permissions.includes('*') ||
                            permissions.includes('bill:manage'))
                        }
                      />
                    </>
                  ),
                },
              ]
            : []),
          {
            key: 'overview',
            label: '概览',
            children: (
              <Descriptions
                bordered
                size="small"
                column={{ xs: 1, sm: 2, md: 3 }}
              >
                <Descriptions.Item label="房间">
                  {lease.room?.apartment?.name ?? ''}-{lease.room?.roomNo ?? ''}
                </Descriptions.Item>
                <Descriptions.Item label="租客">
                  {lease.tenant?.name}（{lease.tenant?.phone}）
                </Descriptions.Item>
                <Descriptions.Item label="原始签约到期日">
                  {formatDate(lease.signedEndDate)}
                </Descriptions.Item>
                <Descriptions.Item label="起止日期">
                  {periodText(lease.startDate, lease.endDate)}
                </Descriptions.Item>
                <Descriptions.Item label="到期自动续租">
                  {isOpenEnded ? (
                    <span style={{ color: 'var(--primary)' }}>
                      自动续约中（不定期）
                      {lease.originalEndDate &&
                        ` · 上次固定期到期日 ${formatDate(lease.originalEndDate)}`}
                    </span>
                  ) : (
                    <Space>
                      <Switch
                        checked={lease.autoRenew ?? false}
                        disabled={!canUpdate}
                        loading={autoRenewMutation.isPending}
                        onChange={(checked) =>
                          autoRenewMutation.mutate({
                            id,
                            data: { autoRenew: checked },
                          })
                        }
                      />
                      <span>{autoRenewText}</span>
                    </Space>
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="支付周期">
                  {enumLabel(RENT_CYCLE, lease.rentCycle)}
                </Descriptions.Item>
                <Descriptions.Item label="每期租金">
                  {formatAmount(lease.rentAmount)}
                </Descriptions.Item>
                <Descriptions.Item label="水费单价">
                  {formatAmount(lease.waterUnitPrice)} 元/吨
                </Descriptions.Item>
                <Descriptions.Item label="电费单价">
                  {formatAmount(lease.powerUnitPrice)} 元/度
                </Descriptions.Item>
                <Descriptions.Item label="房租押金">
                  {formatAmount(lease.depositAmount)}
                </Descriptions.Item>
                {lease.terminatedAt && (
                  <Descriptions.Item label="退租时间">
                    {formatDate(lease.terminatedAt)}
                  </Descriptions.Item>
                )}
                <Descriptions.Item label="备注">
                  {lease.note ?? '—'}
                </Descriptions.Item>
              </Descriptions>
            ),
          },
          {
            key: 'fees',
            label: '附加费',
            children: (
              <ResizableTable<LeaseFee>
                rowKey="id"
                sticky={tableSticky}
                dataSource={lease.fees}
                scroll={{ x: 'max-content' }}
                pagination={{ pageSize: 20 }}
                columns={[
                  {
                    title: '类型',
                    dataIndex: 'name',
                    width: 120,
                    minWidth: 90,
                  },
                  {
                    title: '每期金额',
                    dataIndex: 'amount',
                    width: 110,
                    minWidth: 100,
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                ]}
              />
            ),
          },
          {
            key: 'deposits',
            label: '押金',
            children: (
              <ResizableTable<Deposit>
                rowKey="id"
                sticky={tableSticky}
                dataSource={lease.deposits}
                scroll={{ x: 'max-content' }}
                pagination={{ pageSize: 20 }}
                columns={[
                  {
                    title: '类型',
                    dataIndex: 'type',
                    width: 100,
                    minWidth: 90,
                    render: (v: string) => enumLabel(DEPOSIT_TYPE, v),
                  },
                  {
                    title: '金额',
                    dataIndex: 'amount',
                    width: 110,
                    minWidth: 100,
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                  {
                    title: '已收',
                    dataIndex: 'paidAmount',
                    width: 110,
                    minWidth: 100,
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                  {
                    title: '已退/已抵',
                    key: 'refunded',
                    width: 140,
                    minWidth: 110,
                    align: 'right',
                    render: (_, record) =>
                      `${formatAmount(record.refundedAmount)} / ${formatAmount(record.deductedAmount)}`,
                  },
                  {
                    title: '状态',
                    dataIndex: 'status',
                    width: 100,
                    minWidth: 80,
                    render: (v: string) => (
                      <EnumStatusTag map={DEPOSIT_STATUS} value={v} />
                    ),
                  },
                ]}
              />
            ),
          },
          {
            key: 'contracts',
            label: '租约合同',
            children: (
              <LeaseContractsTab
                leaseId={id}
                contracts={lease.contracts ?? []}
                canManage={canManageLease}
                onChanged={() => void refetch()}
              />
            ),
          },
          {
            key: 'meter-readings',
            label: '抄表记录',
            children: (
              <LeaseMeterReadingsTab
                leaseId={id}
                roomId={lease.room.id}
                roomLabel={`${lease.room?.apartment?.name ?? ''}-${lease.room?.roomNo ?? ''}`}
              />
            ),
          },
          {
            key: 'bills',
            label: '账单',
            children: (
              <ResizableTable<Bill>
                rowKey="id"
                sticky={tableSticky}
                loading={billsQuery.isFetching}
                dataSource={bills}
                scroll={{ x: 'max-content' }}
                pagination={{ ...billsPagination, total: billsTotal }}
                onRow={() => ({
                  style: { cursor: 'pointer' },
                  onClick: () => {
                    void navigate(`/bills?leaseId=${id}`);
                  },
                })}
                columns={[
                  {
                    title: '账期',
                    key: 'period',
                    width: 210,
                    minWidth: 180,
                    render: (_, record) =>
                      `${billBillingMonth(record).slice(0, 4)}年 · ${billBillingPeriodName(record)}`,
                  },
                  {
                    title: '账单名称',
                    key: 'name',
                    width: 180,
                    minWidth: 140,
                    render: (_, record) => billName(record),
                  },
                  {
                    title: '账单分类',
                    key: 'category',
                    width: 140,
                    minWidth: 100,
                    render: (_, record) => billClassification(record),
                  },
                  {
                    title: '账单来源',
                    key: 'source',
                    width: 120,
                    minWidth: 100,
                    render: (_, record) => billSourceLabels[record.source],
                  },
                  {
                    title: '金额',
                    dataIndex: 'totalAmount',
                    width: 110,
                    minWidth: 100,
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                  {
                    title: '已收',
                    dataIndex: 'paidAmount',
                    width: 110,
                    minWidth: 100,
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                  {
                    title: '状态',
                    dataIndex: 'status',
                    width: 100,
                    minWidth: 80,
                    render: (v: string) => (
                      <EnumStatusTag map={BILL_STATUS} value={v} />
                    ),
                  },
                ]}
              />
            ),
          },
        ]}
      />

      <Modal
        title="变更租约"
        open={activeModal === 'update'}
        onCancel={() => setActiveModal(null)}
        onOk={() => updateForm.submit()}
        confirmLoading={updateMutation.isPending}
        destroyOnHidden
        width={640}
      >
        <Form<UpdateForm>
          form={updateForm}
          layout="vertical"
          preserve={false}
          onFinish={onUpdate}
        >
          <Space size={16} wrap>
            <Form.Item
              name="rentAmount"
              label="每期租金（元）"
              rules={[{ required: true, message: '请输入租金' }]}
            >
              <InputNumber min={1} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item
              name="paymentDay"
              label="每期付款日"
              rules={[{ required: true, message: '请输入付款日' }]}
            >
              <InputNumber
                min={1}
                max={31}
                precision={0}
                style={{ width: 140 }}
              />
            </Form.Item>
            <Form.Item
              name="waterUnitPrice"
              label="水费单价（元/吨）"
              rules={[{ required: true, message: '请输入水费单价' }]}
            >
              <InputNumber min={0.01} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item
              name="powerUnitPrice"
              label="电费单价（元/度）"
              rules={[{ required: true, message: '请输入电费单价' }]}
            >
              <InputNumber min={0.01} precision={2} style={{ width: 140 }} />
            </Form.Item>
          </Space>
          {isOpenEnded && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message="当前为自动续租中的不定期租约"
              description="填写「结束日期」可将不定期租约转回固定期限（如谈妥退房日或准备续租）。"
            />
          )}
          <Form.Item
            name="endDate"
            label="结束日期（可选，补定/延长）"
            extra="不填则维持现状；自动续租中的不定期租约填写后转回固定期限"
          >
            <DatePicker
              style={{ width: 220 }}
              disabledDate={(d) => d.isBefore(dayjs().startOf('day'))}
            />
          </Form.Item>
          <Form.Item label="附加费（可选）">
            <LeaseFeeFields />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="续租"
        open={activeModal === 'renew'}
        onCancel={() => setActiveModal(null)}
        onOk={() => renewForm.submit()}
        confirmLoading={renewMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          续约沿用原合同编号、押金和历史账单。到期未提出退房时，自动进入不定期续约。
        </Typography.Paragraph>
        <Form<RenewForm>
          form={renewForm}
          layout="vertical"
          preserve={false}
          onFinish={onRenew}
        >
          <Form.Item
            name="endDate"
            label="续约后约定到期日"
            rules={[{ required: true, message: '请选择结束日期' }]}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="rentCycle" label="付款周期（可选，缺省沿用旧租约）">
            <Select
              allowClear
              options={enumOptions(RENT_CYCLE).filter(
                (option) => option.value === 'MONTHLY',
              )}
            />
          </Form.Item>
          <Space size={16} wrap>
            <Form.Item name="rentAmount" label="每期租金（元，可选）">
              <InputNumber min={0} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item name="paymentDay" label="每期付款日（可选）">
              <InputNumber
                min={1}
                max={31}
                precision={0}
                style={{ width: 140 }}
              />
            </Form.Item>
            <Form.Item
              name="waterUnitPrice"
              label="水费单价（元/吨）"
              rules={[{ required: true, message: '请输入水费单价' }]}
            >
              <InputNumber min={0.01} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item
              name="powerUnitPrice"
              label="电费单价（元/度）"
              rules={[{ required: true, message: '请输入电费单价' }]}
            >
              <InputNumber min={0.01} precision={2} style={{ width: 140 }} />
            </Form.Item>
          </Space>
          <Form.Item label="附加费">
            <LeaseFeeFields />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
