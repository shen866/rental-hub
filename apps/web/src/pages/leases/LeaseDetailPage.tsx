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
  Switch,
  Table,
  Tabs,
  Tooltip,
  Typography,
} from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import {
  BillItemCategory,
  useBillsControllerList,
  useLeasesControllerActivate,
  useLeasesControllerGetById,
  useLeasesControllerRenew,
  useLeasesControllerTerminate,
  useLeasesControllerUpdate,
  type Bill,
  type Deposit,
  type LeaseFee,
  type RenewLeaseDto,
  type TerminateLeaseDto,
  type TerminateLeaseResultDto,
  type UpdateLeaseDto,
} from '@rental-hub/api-client';
import { DetailHeader, EnumStatusTag, StatusTag } from '../../components';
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
  FEE_TYPE,
  LEASE_STATUS,
  PAYMENT_METHOD,
  RENT_CYCLE,
} from '../../constants/enums';

type ActionModal = 'update' | 'renew' | 'terminate' | null;

interface UpdateForm {
  rentAmount: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  /** 可选：补定/延长结束日（自动续租中的不定期租约可在此转回固定期限） */
  endDate?: Dayjs;
  /** 可选：到期是否自动续租 */
  autoRenew?: boolean;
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
  autoRenew?: boolean;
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

/** 租期展示文本：无结束日（自动续租的不定期租约）显示「不定期」 */
function periodText(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  return `${formatDate(start)} ~ ${end ? formatDate(end) : '不定期'}`;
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
  // 退租日期实时监听：早于租约结束日时提示「提前退租，默认押金不退」（仅提示，F-20）
  const watchedTerminateDate = Form.useWatch('terminateDate', terminateForm);

  const { data, isLoading, refetch } = useLeasesControllerGetById(id);
  const lease = data?.data;

  const billsQuery = useBillsControllerList({ pageSize: 1000 });
  const bills = (billsQuery.data?.data?.items ?? []).filter(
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
  // 自动续租中的「不定期」租约：无固定结束日，退租不构成违约
  const isOpenEnded = lease.endDate === null || lease.endDate === undefined;

  const depositAvailable = lease.deposits.reduce(
    (sum, d) => sum + (d.paidAmount - d.refundedAmount - d.deductedAmount),
    0,
  );

  const openUpdate = () => {
    updateForm.setFieldsValue({
      rentAmount: lease.rentAmount,
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
      autoRenew: lease.autoRenew,
      ...(lease.endDate ? { endDate: dayjs(lease.endDate) } : {}),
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
      autoRenew: lease.autoRenew,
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
      ...(values.autoRenew !== undefined
        ? { autoRenew: values.autoRenew }
        : {}),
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
      ...(values.autoRenew !== undefined
        ? { autoRenew: values.autoRenew }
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
                  placeholder="请选择类型"
                />
              </Form.Item>
              <Form.Item
                name={[field.name, 'name']}
                label={field.name === 0 ? '名称' : ''}
                rules={[{ required: true, message: '名称' }]}
              >
                <Input placeholder="请输入费用名称" style={{ width: 160 }} />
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
              <Button danger onClick={() => setActiveModal('terminate')}>
                退租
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
                  {periodText(lease.startDate, lease.endDate)}
                </Descriptions.Item>
                <Descriptions.Item label="到期自动续租">
                  {isOpenEnded ? (
                    <span style={{ color: 'var(--primary)' }}>
                      自动续租中（不定期）
                      {lease.originalEndDate &&
                        ` · 原结束日 ${formatDate(lease.originalEndDate)}`}
                    </span>
                  ) : lease.autoRenew ? (
                    '开启（到期未退自动转不定期）'
                  ) : (
                    '关闭（到期转为已到期）'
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
          {isOpenEnded && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message="当前为自动续租中的不定期租约"
              description="填写「结束日期」可将不定期租约转回固定期限（如谈妥退房日或准备续租）。"
            />
          )}
          <Space size={16} wrap align="start">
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
            <Form.Item
              name="autoRenew"
              label="到期自动续租"
              valuePropName="checked"
              extra="开启：到期未退自动转入不定期；关闭：到期转为已到期"
            >
              <Switch />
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
          <Form.Item
            name="autoRenew"
            label="到期自动续租"
            valuePropName="checked"
            extra="开启：新租约到期未退自动转入不定期；关闭：到期转为已到期（缺省沿用旧租约）"
          >
            <Switch />
          </Form.Item>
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
        {isOpenEnded ? (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="自动续租期退租"
            description="该租约为自动续租中的不定期租约，无固定结束日，任何时点退租均不构成违约，押金按正常结算流程处理。"
          />
        ) : (
          watchedTerminateDate &&
          dayjs(watchedTerminateDate).isBefore(dayjs(lease.endDate), 'day') && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="提前退租"
              description="退租日期早于租约结束日，默认押金不退。请与租客确认后再提交（仅提示，不强制）。"
            />
          )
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
            <Input.TextArea rows={2} placeholder="请输入房屋验收情况" />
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
    </div>
  );
}
