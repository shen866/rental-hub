import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Typography,
} from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useBillsControllerList,
  useLeasePaymentsControllerRecordLeasePayment,
  useLeasesControllerActivate,
  useLeasesControllerGetById,
  useLeasesControllerRenew,
  useLeasesControllerSettleDeposit,
  useLeasesControllerTerminate,
  useLeasesControllerUpdate,
  type Bill,
  type Deposit,
  type LeaseFee,
  type RecordPaymentDto,
  type RenewLeaseDto,
  type SettleDepositDto,
  type TerminateLeaseDto,
  type TerminateLeaseResultDto,
  type UpdateLeaseDto,
} from '@rental-hub/api-client';
import { DetailHeader, EnumStatusTag, StatusTag } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { formatAmount, formatDate } from '../../lib/format';
import {
  BILL_CATEGORY,
  BILL_SOURCE,
  BILL_STATUS,
  DEPOSIT_STATUS,
  DEPOSIT_TYPE,
  enumLabel,
  enumOptions,
  FEE_TYPE,
  LEASE_STATUS,
  PAYMENT_METHOD,
  RENT_CYCLE,
} from '../../constants/enums';

type ActionModal =
  'update' | 'renew' | 'terminate' | 'settle' | 'payment' | null;

interface UpdateForm {
  rentAmount: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  fees?: { type: string; name: string; amount: number }[];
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

interface TerminateForm {
  inspectionNote?: string;
  damageDeduction?: number;
  terminateDate?: Dayjs;
  finalWaterReading?: number;
  finalPowerReading?: number;
  refundMethod?: string;
  unfinishedBillHandling?: string;
}

interface SettleForm {
  refundMethod?: string;
  note?: string;
}

interface PaymentForm {
  amount: number;
  waiverAmount?: number;
  method: string;
  note?: string;
  paidAt?: Dayjs;
}

export default function LeaseDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [activeModal, setActiveModal] = useState<ActionModal>(null);
  const [updateForm] = Form.useForm<UpdateForm>();
  const [renewForm] = Form.useForm<RenewForm>();
  const [terminateForm] = Form.useForm<TerminateForm>();
  const [settleForm] = Form.useForm<SettleForm>();
  const [paymentForm] = Form.useForm<PaymentForm>();
  // 退租日期实时监听：早于租约结束日时提示「提前退租，默认押金不退」（仅提示，F-20）
  const watchedTerminateDate = Form.useWatch('terminateDate', terminateForm);

  const { data, isLoading, refetch } = useLeasesControllerGetById(id);
  const lease = data?.data;

  const billsQuery = useBillsControllerList();
  const bills = ((billsQuery.data?.data ?? []) as unknown as Bill[]).filter(
    (b) => b.leaseId === id,
  );

  const unpaidBillsTotal = bills
    .filter((b) => b.status === 'UNPAID' || b.status === 'PENDING')
    .reduce((sum, b) => sum + (b.totalAmount - b.paidAmount), 0);

  const onSuccess = (text: string) => () => {
    message.success(text);
    setActiveModal(null);
    void refetch();
    void billsQuery.refetch();
  };

  const activateMutation = useLeasesControllerActivate({
    mutation: { onSuccess: onSuccess('租约已激活'), onError: showError },
  });
  const updateMutation = useLeasesControllerUpdate({
    mutation: { onSuccess: onSuccess('租约已变更'), onError: showError },
  });
  const renewMutation = useLeasesControllerRenew({
    mutation: {
      onSuccess: onSuccess('续租成功，已生成新租约并结转押金'),
      onError: showError,
    },
  });
  const terminateMutation = useLeasesControllerTerminate({
    mutation: {
      onSuccess: (resp) => {
        const result = resp.data as TerminateLeaseResultDto;
        setActiveModal(null);
        if (result.isEarly) {
          message.warning('该租约为提前退租，默认押金不退');
        } else {
          message.success('退租完成');
        }
        void refetch();
        void billsQuery.refetch();
        // F-6：跳转验收单详情，查看完整结算（尾期账单 / 押金清算 / 结算单）
        if (result.checkoutId) {
          void navigate(`/checkouts/${result.checkoutId}`);
        }
      },
      onError: showError,
    },
  });
  const settleMutation = useLeasesControllerSettleDeposit({
    mutation: { onSuccess: onSuccess('押金清算完成'), onError: showError },
  });
  const paymentMutation = useLeasePaymentsControllerRecordLeasePayment({
    mutation: { onSuccess: onSuccess('收款成功'), onError: showError },
  });

  if (isLoading || !lease) {
    return (
      <div className="ux-card" style={{ padding: 40, textAlign: 'center' }}>
        <Spin spinning={isLoading}>
          <div style={{ minHeight: 120 }}>{!isLoading && '租约不存在'}</div>
        </Spin>
      </div>
    );
  }

  const { status } = lease;
  const canActivate = status === 'DRAFT';
  const canUpdate = status === 'ACTIVE';
  const canRenewOrTerminate = status === 'ACTIVE' || status === 'EXPIRED';
  const canPayOrSettle =
    status === 'ACTIVE' || status === 'EXPIRED' || status === 'TERMINATED';

  const depositAvailable = lease.deposits.reduce(
    (sum, d) => sum + (d.paidAmount - d.refundedAmount - d.deductedAmount),
    0,
  );

  const openUpdate = () => {
    updateForm.setFieldsValue({
      rentAmount: lease.rentAmount,
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
      fees: lease.fees.map((f) => ({
        type: f.type,
        name: f.name,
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
      fees: (values.fees ?? []).map((f) => ({
        type: f.type as NonNullable<UpdateLeaseDto['fees']>[number]['type'],
        name: f.name,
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

  const onTerminate = (values: TerminateForm) => {
    const dto: TerminateLeaseDto = {
      ...(values.inspectionNote
        ? { inspectionNote: values.inspectionNote }
        : {}),
      ...(values.damageDeduction !== undefined &&
      values.damageDeduction !== null
        ? { damageDeduction: values.damageDeduction }
        : {}),
      ...(values.terminateDate
        ? { terminateDate: values.terminateDate.format('YYYY-MM-DD') }
        : {}),
      ...(values.finalWaterReading !== undefined &&
      values.finalWaterReading !== null
        ? { finalWaterReading: values.finalWaterReading }
        : {}),
      ...(values.finalPowerReading !== undefined &&
      values.finalPowerReading !== null
        ? { finalPowerReading: values.finalPowerReading }
        : {}),
      ...(values.refundMethod
        ? {
            refundMethod:
              values.refundMethod as TerminateLeaseDto['refundMethod'],
          }
        : {}),
      ...(values.unfinishedBillHandling
        ? {
            unfinishedBillHandling:
              values.unfinishedBillHandling as TerminateLeaseDto['unfinishedBillHandling'],
          }
        : {}),
    };
    terminateMutation.mutate({ id, data: dto });
  };

  const onSettle = (values: SettleForm) => {
    const dto: SettleDepositDto = {
      ...(values.refundMethod
        ? {
            refundMethod:
              values.refundMethod as SettleDepositDto['refundMethod'],
          }
        : {}),
      ...(values.note ? { note: values.note } : {}),
    };
    settleMutation.mutate({ id, data: dto });
  };

  const onPayment = (values: PaymentForm) => {
    const dto: RecordPaymentDto = {
      amount: values.amount,
      method: values.method as RecordPaymentDto['method'],
      ...(values.waiverAmount !== undefined && values.waiverAmount !== null
        ? { waiverAmount: values.waiverAmount }
        : {}),
      ...(values.note ? { note: values.note } : {}),
      ...(values.paidAt ? { paidAt: values.paidAt.format('YYYY-MM-DD') } : {}),
    };
    paymentMutation.mutate({ id, data: dto });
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
                name={[field.name, 'type']}
                label={field.name === 0 ? '类型' : ''}
                rules={[{ required: true, message: '类型' }]}
              >
                <Select
                  style={{ width: 130 }}
                  options={enumOptions(FEE_TYPE)}
                  placeholder="类型"
                />
              </Form.Item>
              <Form.Item
                name={[field.name, 'name']}
                label={field.name === 0 ? '名称' : ''}
                rules={[{ required: true, message: '名称' }]}
              >
                <Input placeholder="如：管理费" style={{ width: 160 }} />
              </Form.Item>
              <Form.Item
                name={[field.name, 'amount']}
                label={field.name === 0 ? '每期金额' : ''}
                rules={[{ required: true, message: '金额' }]}
              >
                <InputNumber min={1} precision={2} style={{ width: 130 }} />
              </Form.Item>
              <MinusCircleOutlined onClick={() => remove(field.name)} />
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
          </>
        }
        sub={
          <>
            {formatDate(lease.startDate)} ~ {formatDate(lease.endDate)} · 账期{' '}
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
            {canUpdate && <Button onClick={openUpdate}>变更</Button>}
            {canRenewOrTerminate && <Button onClick={openRenew}>续租</Button>}
            {canRenewOrTerminate && (
              <Button danger onClick={() => setActiveModal('terminate')}>
                退租
              </Button>
            )}
            {canPayOrSettle && (
              <Button onClick={() => setActiveModal('settle')}>押金清算</Button>
            )}
            {canPayOrSettle && (
              <Button type="primary" onClick={() => setActiveModal('payment')}>
                租约收款
              </Button>
            )}
          </Space>
        }
        onBack={() => void navigate('/leases')}
      />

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
                  {formatDate(lease.startDate)} ~ {formatDate(lease.endDate)}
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
              </Descriptions>
            ),
          },
          {
            key: 'fees',
            label: '附加费',
            children: (
              <Table<LeaseFee>
                rowKey="id"
                dataSource={lease.fees}
                pagination={{ pageSize: 20 }}
                columns={[
                  {
                    title: '类型',
                    dataIndex: 'type',
                    render: (v: string) => enumLabel(FEE_TYPE, v),
                  },
                  { title: '名称', dataIndex: 'name' },
                  {
                    title: '每期金额',
                    dataIndex: 'amount',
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
              <Table<Deposit>
                rowKey="id"
                dataSource={lease.deposits}
                pagination={{ pageSize: 20 }}
                columns={[
                  {
                    title: '类型',
                    dataIndex: 'type',
                    render: (v: string) => enumLabel(DEPOSIT_TYPE, v),
                  },
                  {
                    title: '金额',
                    dataIndex: 'amount',
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                  {
                    title: '已收',
                    dataIndex: 'paidAmount',
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                  {
                    title: '已退/已抵',
                    key: 'refunded',
                    align: 'right',
                    render: (_, record) =>
                      `${formatAmount(record.refundedAmount)} / ${formatAmount(record.deductedAmount)}`,
                  },
                  {
                    title: '状态',
                    dataIndex: 'status',
                    render: (v: string) => (
                      <EnumStatusTag map={DEPOSIT_STATUS} value={v} />
                    ),
                  },
                ]}
              />
            ),
          },
          {
            key: 'bills',
            label: '账单',
            children: (
              <Table<Bill>
                rowKey="id"
                loading={billsQuery.isLoading}
                dataSource={bills}
                pagination={{ pageSize: 20 }}
                onRow={() => ({
                  style: { cursor: 'pointer' },
                  onClick: () => {
                    void navigate('/bills');
                  },
                })}
                columns={[
                  {
                    title: '账期',
                    key: 'period',
                    render: (_, record) =>
                      `${formatDate(record.billingDate)} ~ ${formatDate(record.dueDate)}`,
                  },
                  {
                    title: '类别',
                    key: 'category',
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
                        .map((c) => enumLabel(BILL_CATEGORY, c))
                        .join('、');
                    },
                  },
                  {
                    title: '金额',
                    dataIndex: 'totalAmount',
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                  {
                    title: '已收',
                    dataIndex: 'paidAmount',
                    align: 'right',
                    render: (v: number) => formatAmount(v),
                  },
                  {
                    title: '状态',
                    dataIndex: 'status',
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
          续租将生成一条 RENEWED 关联的新租约，原租约押金自动结转到新租约。
        </Typography.Paragraph>
        <Form<RenewForm> form={renewForm} layout="vertical" preserve={false} onFinish={onRenew}>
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

      <Modal
        title="退租"
        open={activeModal === 'terminate'}
        onCancel={() => setActiveModal(null)}
        onOk={() => terminateForm.submit()}
        confirmLoading={terminateMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          退租将完成验收、录入终表读数、生成尾账、执行押金抵扣并释放房间，操作后租约状态变为已终止。
        </Typography.Paragraph>
        {watchedTerminateDate &&
          dayjs(watchedTerminateDate).isBefore(dayjs(lease.endDate), 'day') && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="提前退租"
              description="退租日期早于租约结束日，默认押金不退。请与租客确认后再提交（仅提示，不强制）。"
            />
          )}
        <Typography.Paragraph type="secondary">
          未结账单合计：{formatAmount(unpaidBillsTotal)} 元；押金可用额：
          {formatAmount(depositAvailable)}{' '}
          元。押金将按未结账单余额自动抵扣，余款按所选方式退回。
        </Typography.Paragraph>
        <Form<TerminateForm>
          form={terminateForm}
          layout="vertical"
          preserve={false}
          onFinish={onTerminate}
        >
          <Form.Item name="terminateDate" label="退租日期（缺省今天）">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="inspectionNote" label="验收说明">
            <Input.TextArea rows={2} placeholder="房屋验收情况（可选）" />
          </Form.Item>
          <Space size={16} wrap>
            <Form.Item name="damageDeduction" label="损坏扣款（元，可选）">
              <InputNumber min={0} precision={2} style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="finalWaterReading" label="终表水表读数（可选）">
              <InputNumber min={0} precision={2} style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="finalPowerReading" label="终表电表读数（可选）">
              <InputNumber min={0} precision={2} style={{ width: 160 }} />
            </Form.Item>
          </Space>
          <Form.Item name="refundMethod" label="押金余款退回方式">
            <Select
              allowClear
              options={enumOptions(PAYMENT_METHOD)}
              placeholder="缺省银行转账"
            />
          </Form.Item>
          <Form.Item
            name="unfinishedBillHandling"
            label="未完成账单处理"
            initialValue="UNIFIED"
            extra="统一结算：所有未完成账单核销（备注退租统一结算）；逐个结算：需先对每笔未完成账单收款后再结算。"
          >
            <Radio.Group>
              <Radio.Button value="UNIFIED">统一结算（自动核销）</Radio.Button>
              <Radio.Button value="INDIVIDUAL">逐个结算（先收款）</Radio.Button>
            </Radio.Group>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="押金清算"
        open={activeModal === 'settle'}
        onCancel={() => setActiveModal(null)}
        onOk={() => settleForm.submit()}
        confirmLoading={settleMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          押金清算将按未结账单余额自动抵扣，余款按所选方式退回租客。
        </Typography.Paragraph>
        <Form<SettleForm>
          form={settleForm}
          layout="vertical"
          preserve={false}
          onFinish={onSettle}
        >
          <Form.Item name="refundMethod" label="余款退回方式">
            <Select
              allowClear
              options={enumOptions(PAYMENT_METHOD)}
              placeholder="缺省银行转账"
            />
          </Form.Item>
          <Form.Item name="note" label="清算备注">
            <Input.TextArea rows={2} placeholder="可选" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="租约收款"
        open={activeModal === 'payment'}
        onCancel={() => setActiveModal(null)}
        onOk={() => paymentForm.submit()}
        confirmLoading={paymentMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          收款金额将按账期从旧到新自动分摊到该租约的未结账单。
        </Typography.Paragraph>
        <Form<PaymentForm>
          form={paymentForm}
          layout="vertical"
          preserve={false}
          onFinish={onPayment}
        >
          <Space size={16} wrap>
            <Form.Item
              name="amount"
              label="收款金额（元）"
              rules={[{ required: true, message: '请输入收款金额' }]}
            >
              <InputNumber min={1} precision={2} style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="waiverAmount" label="减免金额（元，可选）">
              <InputNumber
                min={0}
                max={1}
                precision={2}
                style={{ width: 160 }}
              />
            </Form.Item>
          </Space>
          <Form.Item
            name="method"
            label="收款方式"
            rules={[{ required: true, message: '请选择收款方式' }]}
          >
            <Select options={enumOptions(PAYMENT_METHOD)} />
          </Form.Item>
          <Form.Item name="paidAt" label="收款日期（缺省今天）">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="可选" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
