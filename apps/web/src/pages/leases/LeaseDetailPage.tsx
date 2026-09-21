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
  Popconfirm,
  Select,
  Space,
  Spin,
  Switch,
  Tabs,
  Tooltip,
  Typography,
} from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import dayjs, { type Dayjs } from 'dayjs';
import {
  BillItemCategory,
  getLeasesControllerListQueryKey,
  useBillsControllerList,
  useFeeTypesControllerList,
  useLeasesControllerActivate,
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
import TerminateLeaseButton from './TerminateLeaseButton';
import LeaseMeterReadingsTab from './LeaseMeterReadingsTab';
import LeaseContractsTab from './LeaseContractsTab';
import { useAuth } from '../../auth/AuthContext';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { useErrorMessage } from '../../lib/http';
import { formatAmount, formatDate } from '../../lib/format';
import { depositBillName } from '../../lib/bill';
import {
  BILL_CATEGORY,
  BILL_SOURCE,
  BILL_STATUS,
  DEPOSIT_STATUS,
  DEPOSIT_TYPE,
  enumLabel,
  enumOptions,
  LEASE_STATUS,
  RENT_CYCLE,
} from '../../constants/enums';

type ActionModal = 'update' | 'renew' | null;

interface UpdateForm {
  rentAmount: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  /** 可选：补定/延长结束日（自动续租中的不定期租约可在此转回固定期限） */
  endDate?: Dayjs;
  fees?: { feeTypeId?: string; amount: number }[];
}

interface RenewForm {
  endDate: Dayjs;
  rentCycle?: string;
  rentAmount?: number;
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  roomDepositAmount?: number;
  keyDepositAmount?: number;
}

/** 租期展示文本：无结束日（自动续租的不定期租约）显示「不定期」 */
function periodText(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  return `${formatDate(start)} ~ ${end ? formatDate(end) : '不定期'}`;
}

export default function LeaseDetailPage() {
  const tableSticky = useStickyTable();
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ActionModal>(null);
  const [updateForm] = Form.useForm<UpdateForm>();
  const [renewForm] = Form.useForm<RenewForm>();

  const { data, isLoading, refetch } = useLeasesControllerGetById(id);
  const lease = data?.data;

  const { user } = useAuth();
  const permissions = user?.role?.permissions ?? [];
  const canManageLease =
    permissions.includes('*') || permissions.includes('lease:manage');

  const feeTypesQuery = useFeeTypesControllerList();
  const feeTypes = feeTypesQuery.data?.data ?? [];
  const feeTypeOptions = feeTypes.map((feeType) => ({
    label: feeType.name,
    value: feeType.id,
  }));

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
  const bills = billsQuery.data?.data?.items ?? [];
  const billsTotal = billsQuery.data?.data?.total ?? 0;

  const onSuccess = (text: string) => () => {
    message.success(text);
    setActiveModal(null);
    void refetch();
    void billsQuery.refetch();
    void queryClient.invalidateQueries({
      queryKey: getLeasesControllerListQueryKey(),
    });
  };

  const activateMutation = useLeasesControllerActivate({
    mutation: { onSuccess: onSuccess('租约已激活'), onError: showError },
  });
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
      onSuccess: onSuccess('续租成功，已生成新租约并结转押金'),
      onError: showError,
    },
  });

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
  const canActivate = status === 'DRAFT';
  const canUpdate = status === 'ACTIVE';
  const canRenewOrTerminate = status === 'ACTIVE' || status === 'EXPIRED';
  // 自动续租中的「不定期」租约：无固定结束日，退租不构成违约
  const isOpenEnded = lease.endDate === null || lease.endDate === undefined;
  const autoRenewText = lease.autoRenew
    ? '开启（到期未退自动转不定期）'
    : '关闭（到期转为已过期）';

  const openUpdate = () => {
    updateForm.setFieldsValue({
      rentAmount: lease.rentAmount,
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
      ...(lease.endDate ? { endDate: dayjs(lease.endDate) } : {}),
      fees: lease.fees.map((f) => ({
        feeTypeId:
          f.feeTypeId ??
          feeTypes.find((feeType) => feeType.name === f.name)?.id,
        amount: f.amount,
      })),
    });
    setActiveModal('update');
  };

  const openRenew = () => {
    renewForm.setFieldsValue({
      rentCycle: lease.rentCycle,
      rentAmount: lease.rentAmount,
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
      roomDepositAmount: lease.depositAmount,
      keyDepositAmount: lease.keyDepositAmount,
    });
    setActiveModal('renew');
  };

  const onUpdate = (values: UpdateForm) => {
    const dto: UpdateLeaseDto = {
      rentAmount: values.rentAmount,
      waterUnitPrice: values.waterUnitPrice,
      powerUnitPrice: values.powerUnitPrice,
      ...(values.endDate
        ? { endDate: values.endDate.format('YYYY-MM-DD') }
        : {}),
      fees: (values.fees ?? [])
        .filter((f) => f.feeTypeId)
        .map((f) => ({
          feeTypeId: f.feeTypeId,
          amount: f.amount,
        })),
    };
    updateMutation.mutate({ id, data: dto });
  };

  const onRenew = (values: RenewForm) => {
    const dto: RenewLeaseDto = {
      endDate: values.endDate.format('YYYY-MM-DD'),
      ...(values.rentCycle
        ? { rentCycle: values.rentCycle as RenewLeaseDto['rentCycle'] }
        : {}),
      ...(values.rentAmount !== undefined && values.rentAmount !== null
        ? { rentAmount: values.rentAmount }
        : {}),
      ...(values.waterUnitPrice !== undefined && values.waterUnitPrice !== null
        ? { waterUnitPrice: values.waterUnitPrice }
        : {}),
      ...(values.powerUnitPrice !== undefined && values.powerUnitPrice !== null
        ? { powerUnitPrice: values.powerUnitPrice }
        : {}),
      ...(values.roomDepositAmount !== undefined &&
      values.roomDepositAmount !== null
        ? { roomDepositAmount: values.roomDepositAmount }
        : {}),
      ...(values.keyDepositAmount !== undefined &&
      values.keyDepositAmount !== null
        ? { keyDepositAmount: values.keyDepositAmount }
        : {}),
    };
    renewMutation.mutate({ id, data: dto });
  };

  const feesFormList = (
    <Form.List name="fees">
      {(fields, { add, remove }) => (
        <>
          {fields.map((field) => (
            <Space
              key={field.key}
              align="baseline"
              wrap
              style={{ display: 'flex', marginBottom: 8 }}
            >
              <Form.Item
                name={[field.name, 'feeTypeId']}
                label={field.name === 0 ? '类型' : ''}
                rules={[{ required: true, message: '类型' }]}
              >
                <Select
                  style={{ width: 180 }}
                  options={feeTypeOptions}
                  placeholder="请选择类型"
                />
              </Form.Item>
              <Form.Item
                name={[field.name, 'amount']}
                label={field.name === 0 ? '每期金额' : ''}
                rules={[{ required: true, message: '金额' }]}
              >
                <InputNumber min={1} precision={2} style={{ width: 130 }} />
              </Form.Item>
              <Tooltip title="删除此行">
                <MinusCircleOutlined onClick={() => remove(field.name)} />
              </Tooltip>
            </Space>
          ))}
          <Form.Item>
            <Button type="dashed" onClick={() => add()} icon={<PlusOutlined />}>
              添加附加费
            </Button>
          </Form.Item>
        </>
      )}
    </Form.List>
  );

  return (
    <div>
      <DetailHeader
        avatarText={lease.tenant?.name?.[0] ?? '租'}
        title={`${lease.tenant?.name ?? '未知租客'} · ${lease.room?.apartment?.name ?? ''}-${lease.room?.roomNo ?? ''}`}
        tags={
          <>
            <EnumStatusTag map={LEASE_STATUS} value={lease.status} />
            {lease.hasExpired && <StatusTag tone="red">已过期</StatusTag>}
            {isOpenEnded && <StatusTag tone="blue">自动续租中</StatusTag>}
          </>
        }
        sub={
          <>
            {periodText(lease.startDate, lease.endDate)} · 账期{' '}
            {enumLabel(RENT_CYCLE, lease.rentCycle)} · 每期租金{' '}
            {formatAmount(lease.rentAmount)}
          </>
        }
        actions={
          <Space wrap>
            {canActivate && (
              <Popconfirm
                title="确认激活该租约？"
                description="激活后房间将被占用"
                onConfirm={() => activateMutation.mutate({ id })}
              >
                <Button type="primary" loading={activateMutation.isPending}>
                  激活
                </Button>
              </Popconfirm>
            )}
            {status === 'TERMINATING' && (
              <Button
                type="primary"
                onClick={() => void navigate('/checkouts?status=INSPECTED')}
              >
                退租结算中 · 去办理结算 →
              </Button>
            )}
            {lease.tenant?.isPlaceholder && (
              <Button onClick={() => setTenantModalOpen(true)}>
                补录租客信息
              </Button>
            )}
            {canUpdate && <Button onClick={openUpdate}>变更</Button>}
            {canRenewOrTerminate &&
              (isOpenEnded ? (
                <Tooltip title="自动续租中的不定期租约无结束日，请先在「变更」中补定结束日后再续租">
                  <Button disabled>续租</Button>
                </Tooltip>
              ) : (
                <Button onClick={openRenew}>续租</Button>
              ))}
            {canRenewOrTerminate && (
              <TerminateLeaseButton
                leaseId={id}
                onSuccess={() => {
                  void refetch();
                  void billsQuery.refetch();
                }}
              />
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
                <Descriptions.Item label="起止日期">
                  {periodText(lease.startDate, lease.endDate)}
                </Descriptions.Item>
                <Descriptions.Item label="到期自动续租">
                  {isOpenEnded ? (
                    <span style={{ color: 'var(--primary)' }}>
                      自动续租中（不定期）
                      {lease.originalEndDate &&
                        ` · 原结束日 ${formatDate(lease.originalEndDate)}`}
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
                <Descriptions.Item label="账期">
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
                <Descriptions.Item label="钥匙押金">
                  {formatAmount(lease.keyDepositAmount)}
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
                      `${formatDate(record.billingDate)} ~ ${formatDate(record.dueDate)}`,
                  },
                  {
                    title: '类别',
                    key: 'category',
                    width: 180,
                    minWidth: 140,
                    render: (_, record) => {
                      const categories = Array.from(
                        new Set(
                          (record.items ?? []).map((item) => item.category),
                        ),
                      );
                      if (categories.length === 0) {
                        return enumLabel(BILL_SOURCE, record.source);
                      }
                      return categories
                        .map((c) =>
                          c === BillItemCategory.DEPOSIT
                            ? (depositBillName(record) ??
                              enumLabel(BILL_CATEGORY, c))
                            : enumLabel(BILL_CATEGORY, c),
                        )
                        .join('、');
                    },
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
              name="waterUnitPrice"
              label="水费单价（元/吨）"
              rules={[{ required: true, message: '请输入水费单价' }]}
            >
              <InputNumber min={1} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item
              name="powerUnitPrice"
              label="电费单价（元/度）"
              rules={[{ required: true, message: '请输入电费单价' }]}
            >
              <InputNumber min={1} precision={2} style={{ width: 140 }} />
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
          <Typography.Text type="secondary">
            附加费将整体替换为以下内容：
          </Typography.Text>
          <div style={{ marginTop: 8 }}>{feesFormList}</div>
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
          续租将生成一条 RENEWED
          关联的新租约，原租约押金自动结转到新租约；新租约沿用当前「到期自动续租」设置，生成后可在新租约详情中调整。
        </Typography.Paragraph>
        <Form<RenewForm>
          form={renewForm}
          layout="vertical"
          preserve={false}
          onFinish={onRenew}
        >
          <Form.Item
            name="endDate"
            label="新租约结束日期"
            rules={[{ required: true, message: '请选择结束日期' }]}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="rentCycle" label="付款周期（可选，缺省沿用旧租约）">
            <Select allowClear options={enumOptions(RENT_CYCLE)} />
          </Form.Item>
          <Space size={16} wrap>
            <Form.Item name="rentAmount" label="每期租金（元，可选）">
              <InputNumber min={0} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item name="waterUnitPrice" label="水费单价（可选）">
              <InputNumber min={0} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item name="powerUnitPrice" label="电费单价（可选）">
              <InputNumber min={0} precision={2} style={{ width: 140 }} />
            </Form.Item>
          </Space>
          <Space size={16} wrap>
            <Form.Item name="roomDepositAmount" label="房租押金（元，可选）">
              <InputNumber min={0} precision={2} style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="keyDepositAmount" label="钥匙押金（元，可选）">
              <InputNumber min={0} precision={2} style={{ width: 160 }} />
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </div>
  );
}
