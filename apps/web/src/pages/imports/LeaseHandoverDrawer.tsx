import { useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  DatePicker,
  Drawer,
  Form,
  InputNumber,
  Radio,
  Select,
  Table,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { FormInstance } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  BillStatus,
  getImportsControllerHandoverBillsQueryKey,
  getImportsControllerHandoversQueryKey,
  useImportsControllerHandover,
  useImportsControllerHandoverBills,
  useImportsControllerPublish,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type {
  Bill,
  ImportHandoverDtoRentCycle,
  Lease,
  LeaseDetailResponseDto,
  LeaseListItemResponseDto,
  MeterReading,
} from '@rental-hub/api-client';
import { enumOptions, RENT_CYCLE } from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { VerifyOpeningBillModal } from '../../components';
import { TenantFormModal } from '../../components/TenantFormModal';

interface TermFormValues {
  termType: '固定期限' | '不定期';
  endDate?: dayjs.Dayjs;
}

interface OccupancyFormValues {
  occupancy: '在住' | '已退租';
  terminatedDate?: dayjs.Dayjs;
}

interface RentFormValues {
  rentFrom?: dayjs.Dayjs;
  rentAmount?: number;
  rentCycle?: ImportHandoverDtoRentCycle;
}

interface MeterFormValues {
  billingMode: 'METERED' | 'FIXED' | 'INCLUDED';
  readingId?: string;
  unitPrice?: number;
  fixedAmount?: number;
}

interface DepositFormValues {
  depositPaid?: number;
  depositRefunded?: number;
  depositDeducted?: number;
  keyDepositPaid?: number;
  keyDepositRefunded?: number;
  keyDepositDeducted?: number;
}

const DATE_FORMAT = 'YYYY-MM-DD';

/** 根据接管计费方式展示必要字段，避免用虚构的表计读数代表固定费或含租。 */
function MeterBillingFields({
  form,
  meterLabel,
  priceKnown,
  options,
}: {
  form: FormInstance<MeterFormValues>;
  meterLabel: '水' | '电';
  priceKnown: boolean;
  options: { value: string; label: string }[];
}) {
  return (
    <>
      <Form.Item
        name="billingMode"
        label={`${meterLabel}费计费方式`}
        rules={[{ required: true, message: '请选择计费方式' }]}
      >
        <Radio.Group>
          <Radio.Button value="METERED">按表计费</Radio.Button>
          <Radio.Button value="FIXED">固定费用</Radio.Button>
          <Radio.Button value="INCLUDED">包含在租金内</Radio.Button>
        </Radio.Group>
      </Form.Item>
      <Form.Item noStyle shouldUpdate>
        {() => {
          const mode = form.getFieldValue(
            'billingMode',
          ) as MeterFormValues['billingMode'];
          if (mode === 'FIXED')
            return (
              <Form.Item
                name="fixedAmount"
                label={`每租金账期固定${meterLabel}费`}
                rules={[{ required: true, message: '请输入固定费用' }]}
              >
                <InputNumber
                  min={0}
                  precision={2}
                  prefix="￥"
                  style={{ width: '100%' }}
                />
              </Form.Item>
            );
          if (mode !== 'METERED') return null;
          return (
            <>
              <Form.Item
                name="readingId"
                label="起算读数（最后已结算终值）"
                tooltip={`从该读数起算后续用量；须与最后一笔历史${meterLabel}费结束日一致`}
                rules={[{ required: true, message: '请选择起算读数' }]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={options}
                  placeholder="选择本租约起租后、接管日前的读数"
                  notFoundContent="无可用读数，请在历史数据导入中补传抄表记录"
                />
              </Form.Item>
              {!priceKnown && (
                <Form.Item
                  name="unitPrice"
                  label={`${meterLabel}费单价（元/${meterLabel === '水' ? '吨' : '度'}）`}
                  rules={[{ required: true, message: '请输入计费单价' }]}
                >
                  <InputNumber
                    min={0}
                    precision={2}
                    prefix="￥"
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              )}
            </>
          );
        }}
      </Form.Item>
    </>
  );
}

/** 抽屉可接收的租约形态：列表项 / 实体 / 详情 */
export type HandoverLease =
  Lease | LeaseListItemResponseDto | LeaseDetailResponseDto;

/** 读数选项：只列本租约起租后、接管日前的读数，排除已归属其他租约的记录。 */
function useBaselineOptions(
  lease: HandoverLease | null,
  meterType: 'WATER' | 'POWER',
  readings: MeterReading[] | undefined,
) {
  return useMemo(() => {
    const handover = lease?.importHandover;
    if (!lease || !handover) return [];
    const start = dayjs(lease.startDate);
    const takeover = dayjs(handover.takeoverDate);
    return (readings ?? [])
      .filter((r) => !r.leaseId || r.leaseId === lease.id)
      .filter(
        (r) =>
          !dayjs(r.readingDate).isBefore(start, 'day') &&
          dayjs(r.readingDate).isBefore(takeover, 'day'),
      )
      .map((r) => ({
        value: r.id,
        label: `${formatDate(r.readingDate)} · 读数 ${r.value}（${meterType === 'WATER' ? '水' : '电'}表）`,
      }));
  }, [lease, readings, meterType]);
}

/** 接管办理抽屉：期限、租金、水电起算读数、押金、待核实账单分区独立确认。 */
export function LeaseHandoverDrawer({
  lease,
  onClose,
}: {
  lease: HandoverLease | null;
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const [termForm] = Form.useForm<TermFormValues>();
  const [occupancyForm] = Form.useForm<OccupancyFormValues>();
  const [rentForm] = Form.useForm<RentFormValues>();
  const [waterForm] = Form.useForm<MeterFormValues>();
  const [powerForm] = Form.useForm<MeterFormValues>();
  const [depositForm] = Form.useForm<DepositFormValues>();
  const [verifyBill, setVerifyBill] = useState<Bill | null>(null);
  const [tenantModalOpen, setTenantModalOpen] = useState(false);

  const handover = lease?.importHandover;
  const leaseId = lease?.id;

  const confirmMutation = useImportsControllerHandover({
    mutation: {
      onSuccess: () => {
        message.success('接管确认已保存');
        void queryClient.invalidateQueries({
          queryKey: getImportsControllerHandoversQueryKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: ['/api/v1/staff/leases'],
        });
      },
      onError: showError,
    },
  });

  const publishMutation = useImportsControllerPublish({
    mutation: {
      onSuccess: () => {
        message.success('接管完成，租约和账单已进入正常经营管理');
        void queryClient.invalidateQueries({
          queryKey: getImportsControllerHandoversQueryKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: ['/api/v1/staff/leases'],
        });
        void queryClient.invalidateQueries({
          queryKey: ['/api/v1/staff/bills'],
        });
        onClose();
      },
      onError: showError,
    },
  });

  const submitTerm = async () => {
    if (!leaseId) return;
    const values = await termForm.validateFields();
    confirmMutation.mutate({
      leaseId,
      data: {
        termType: values.termType,
        endDate: values.endDate?.format(DATE_FORMAT),
        confirmed: true,
      },
    });
  };

  const submitOccupancy = async () => {
    if (!leaseId) return;
    const values = await occupancyForm.validateFields();
    confirmMutation.mutate({
      leaseId,
      data: {
        occupancy: values.occupancy,
        terminatedDate: values.terminatedDate?.format(DATE_FORMAT),
        confirmed: true,
      },
    });
  };

  const submitRent = async () => {
    if (!leaseId) return;
    const values = await rentForm.validateFields();
    confirmMutation.mutate({
      leaseId,
      data: {
        rentFrom: values.rentFrom?.format(DATE_FORMAT),
        rentAmount: values.rentAmount,
        rentCycle: values.rentCycle,
        confirmed: true,
      },
    });
  };

  const submitWater = async () => {
    if (!leaseId) return;
    const values = await waterForm.validateFields();
    confirmMutation.mutate({
      leaseId,
      data: {
        waterBillingMode: values.billingMode,
        waterReadingId: values.readingId,
        waterUnitPrice: values.unitPrice,
        waterFixedAmount: values.fixedAmount,
        confirmed: true,
      },
    });
  };

  const submitPower = async () => {
    if (!leaseId) return;
    const values = await powerForm.validateFields();
    confirmMutation.mutate({
      leaseId,
      data: {
        powerBillingMode: values.billingMode,
        powerReadingId: values.readingId,
        powerUnitPrice: values.unitPrice,
        powerFixedAmount: values.fixedAmount,
        confirmed: true,
      },
    });
  };

  const submitDeposit = async () => {
    if (!leaseId) return;
    const values = await depositForm.validateFields();
    confirmMutation.mutate({
      leaseId,
      data: {
        depositPaid: values.depositPaid,
        depositRefunded: values.depositRefunded,
        depositDeducted: values.depositDeducted,
        keyDepositPaid: values.keyDepositPaid,
        keyDepositRefunded: values.keyDepositRefunded,
        keyDepositDeducted: values.keyDepositDeducted,
        confirmed: true,
      },
    });
  };

  const { data: waterReadingsData } = useMeterReadingsControllerList(
    lease
      ? { roomId: lease.roomId, meterType: 'WATER', pageSize: 1000 }
      : undefined,
    { query: { enabled: lease !== null } },
  );
  const { data: powerReadingsData } = useMeterReadingsControllerList(
    lease
      ? { roomId: lease.roomId, meterType: 'POWER', pageSize: 1000 }
      : undefined,
    { query: { enabled: lease !== null } },
  );
  const waterOptions = useBaselineOptions(
    lease,
    'WATER',
    waterReadingsData?.data?.items,
  );
  const powerOptions = useBaselineOptions(
    lease,
    'POWER',
    powerReadingsData?.data?.items,
  );

  const { data: billsData } = useImportsControllerHandoverBills(leaseId ?? '', {
    query: { enabled: lease !== null && !!leaseId },
  });
  const unverifiedBills = useMemo(
    () =>
      (billsData?.data ?? []).filter(
        (bill) => bill.status === BillStatus.UNVERIFIED,
      ),
    [billsData],
  );

  const billColumns: ColumnsType<Bill> = [
    {
      title: '出账日',
      key: 'billingDate',
      width: 100,
      render: (_, record) => formatDate(record.billingDate),
    },
    {
      title: '来源编号',
      key: 'ref',
      render: (_, record) => record.historicalRef ?? '-',
    },
    {
      title: '应收',
      key: 'amount',
      width: 100,
      align: 'right',
      render: (_, record) => formatAmount(record.totalAmount),
    },
    {
      title: '操作',
      key: 'actions',
      width: 80,
      align: 'right',
      render: (_, record) => (
        <Button size="small" onClick={() => setVerifyBill(record)}>
          核实
        </Button>
      ),
    },
  ];

  const depositRangeValidator = (_: unknown, value: number) => {
    const paid =
      (depositForm.getFieldValue('depositPaid') as number | undefined) ?? 0;
    if (value !== undefined && value > paid) {
      return Promise.reject(new Error('已退 + 已抵扣不能超过已收'));
    }
    return Promise.resolve();
  };
  const keyDepositRangeValidator = (_: unknown, value: number) => {
    const paid =
      (depositForm.getFieldValue('keyDepositPaid') as number | undefined) ?? 0;
    if (value !== undefined && value > paid) {
      return Promise.reject(new Error('已退 + 已抵扣不能超过已收'));
    }
    return Promise.resolve();
  };

  // 已退租归档的租约仅核实账单；收费接管只适用于在住租约（后端校验一致）
  const isActiveLease = handover?.occupancy === '在住';
  const isPublished = handover?.managementStatus === 'MANAGED';
  const canPublish = lease?.tenant?.isPlaceholder
    ? false
    : handover?.occupancy === '已退租'
      ? unverifiedBills.length === 0
      : handover?.occupancy === '在住' &&
        handover.termType !== '待核实' &&
        !!handover.rentFrom &&
        !!handover.waterBillingMode &&
        (handover.waterBillingMode !== 'METERED' ||
          !!handover.waterReadingId) &&
        !!handover.powerBillingMode &&
        (handover.powerBillingMode !== 'METERED' ||
          !!handover.powerReadingId) &&
        handover.depositKnown &&
        handover.keyDepositKnown &&
        unverifiedBills.length === 0;

  return (
    <Drawer
      title={
        lease
          ? `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''} · ${lease.tenant?.name ?? '租客'} 接管办理`
          : '接管办理'
      }
      width={640}
      open={lease !== null}
      onClose={onClose}
    >
      {lease && handover && (
        <Typography.Paragraph type="secondary">
          来源台账 {handover.sourceName}（编号 {handover.leaseRef}）· 接管日{' '}
          {formatDate(handover.takeoverDate)}
          {handover.occupancy === '在住'
            ? '。每项只可确认一次，请核对旧账覆盖范围后再提交。'
            : handover.occupancy === '已退租'
              ? '。该租约已退租归档，仅需核实期初已收金额。'
              : '。居住情况尚未确认，数据继续隔离在导入模块。'}
        </Typography.Paragraph>
      )}

      {lease?.tenant?.isPlaceholder && (
        <Alert
          type="warning"
          showIcon
          message="租客姓名或手机号仍是导入占位值"
          description="请在发布前补齐真实租客信息，避免占位档案进入正常租客管理。"
          action={
            <Button size="small" onClick={() => setTenantModalOpen(true)}>
              补录租客信息
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      )}

      {lease && handover && !isPublished && (
        <Alert
          type={canPublish ? 'success' : 'warning'}
          showIcon
          message={
            canPublish
              ? '全部接管检查已完成，可以发布到正常经营管理'
              : '当前数据仍隔离在导入模块，不会出现在租约和账单管理中'
          }
          action={
            <Button
              type="primary"
              disabled={!canPublish}
              loading={publishMutation.isPending}
              onClick={() => leaseId && publishMutation.mutate({ leaseId })}
            >
              完成接管并发布
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      )}

      {lease && handover?.occupancy === '待核实' && (
        <Card size="small" title="居住情况核实" style={{ marginBottom: 16 }}>
          <Form
            form={occupancyForm}
            layout="vertical"
            preserve={false}
            initialValues={{ occupancy: '在住' }}
          >
            <Form.Item name="occupancy" label="截至接管日的居住情况">
              <Radio.Group>
                <Radio.Button value="在住">仍在住</Radio.Button>
                <Radio.Button value="已退租">已退租</Radio.Button>
              </Radio.Group>
            </Form.Item>
            <Form.Item noStyle shouldUpdate>
              {() =>
                occupancyForm.getFieldValue('occupancy') === '已退租' && (
                  <Form.Item
                    name="terminatedDate"
                    label="实际退租日期"
                    rules={[{ required: true, message: '请选择实际退租日期' }]}
                  >
                    <DatePicker
                      style={{ width: '100%' }}
                      disabledDate={(day) =>
                        day.isBefore(dayjs(lease.startDate), 'day') ||
                        !day.isBefore(dayjs(handover.takeoverDate), 'day')
                      }
                    />
                  </Form.Item>
                )
              }
            </Form.Item>
            <Button
              type="primary"
              loading={confirmMutation.isPending}
              onClick={() => void submitOccupancy()}
            >
              确认居住情况
            </Button>
          </Form>
        </Card>
      )}

      {lease && handover && isActiveLease && (
        <>
          {handover.termType === '待核实' && (
            <Card
              size="small"
              title="合同期限核实"
              style={{ marginBottom: 16 }}
            >
              <Form
                form={termForm}
                layout="vertical"
                preserve={false}
                initialValues={{ termType: '固定期限' }}
              >
                <Form.Item name="termType" label="合同期限">
                  <Radio.Group>
                    <Radio.Button value="固定期限">固定期限</Radio.Button>
                    <Radio.Button value="不定期">不定期</Radio.Button>
                  </Radio.Group>
                </Form.Item>
                <Form.Item noStyle shouldUpdate>
                  {() =>
                    termForm.getFieldValue('termType') === '固定期限' && (
                      <Form.Item
                        name="endDate"
                        label="合同结束日期"
                        rules={[
                          { required: true, message: '请选择合同结束日期' },
                        ]}
                      >
                        <DatePicker
                          style={{ width: '100%' }}
                          disabledDate={(d) =>
                            d.isBefore(
                              dayjs(lease.startDate).add(1, 'day'),
                              'day',
                            )
                          }
                        />
                      </Form.Item>
                    )
                  }
                </Form.Item>
                <Button
                  type="primary"
                  loading={confirmMutation.isPending}
                  onClick={() => {
                    void submitTerm();
                  }}
                >
                  确认期限
                </Button>
              </Form>
            </Card>
          )}

          {!handover.rentFrom && (
            <Card size="small" title="租金接管" style={{ marginBottom: 16 }}>
              {handover.termType === '待核实' && (
                <Alert
                  type="info"
                  showIcon
                  message="请先核实合同期限，再确认租金接管"
                  style={{ marginBottom: 12 }}
                />
              )}
              <Form form={rentForm} layout="vertical" preserve={false}>
                <Form.Item
                  name="rentFrom"
                  label="首个新账期开始日"
                  tooltip="首个未被旧账覆盖的租金账期开始日，须与起租日和付款周期对齐"
                  rules={[
                    { required: true, message: '请选择首个新账期开始日' },
                  ]}
                >
                  <DatePicker
                    style={{ width: '100%' }}
                    disabledDate={(d) =>
                      d.isBefore(
                        dayjs(
                          handover.takeoverDate > lease.startDate
                            ? handover.takeoverDate
                            : lease.startDate,
                        ),
                        'day',
                      )
                    }
                  />
                </Form.Item>
                {!handover.rentKnown && (
                  <Form.Item
                    name="rentAmount"
                    label="每期租金"
                    rules={[{ required: true, message: '请输入每期租金' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      prefix="￥"
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                )}
                {!handover.cycleKnown && (
                  <Form.Item
                    name="rentCycle"
                    label="付款周期"
                    rules={[{ required: true, message: '请选择付款周期' }]}
                  >
                    <Select options={enumOptions(RENT_CYCLE)} />
                  </Form.Item>
                )}
                <Button
                  type="primary"
                  loading={confirmMutation.isPending}
                  disabled={handover.termType === '待核实'}
                  onClick={() => {
                    void submitRent();
                  }}
                >
                  确认租金接管
                </Button>
              </Form>
            </Card>
          )}

          {!handover.waterBillingMode && (
            <Card size="small" title="水费接管" style={{ marginBottom: 16 }}>
              <Form
                form={waterForm}
                layout="vertical"
                preserve={false}
                initialValues={{ billingMode: 'METERED' }}
              >
                <MeterBillingFields
                  form={waterForm}
                  meterLabel="水"
                  priceKnown={handover.waterPriceKnown}
                  options={waterOptions}
                />
                <Button
                  type="primary"
                  loading={confirmMutation.isPending}
                  onClick={() => {
                    void submitWater();
                  }}
                >
                  确认水费接管
                </Button>
              </Form>
            </Card>
          )}

          {!handover.powerBillingMode && (
            <Card size="small" title="电费接管" style={{ marginBottom: 16 }}>
              <Form
                form={powerForm}
                layout="vertical"
                preserve={false}
                initialValues={{ billingMode: 'METERED' }}
              >
                <MeterBillingFields
                  form={powerForm}
                  meterLabel="电"
                  priceKnown={handover.powerPriceKnown}
                  options={powerOptions}
                />
                <Button
                  type="primary"
                  loading={confirmMutation.isPending}
                  onClick={() => {
                    void submitPower();
                  }}
                >
                  确认电费接管
                </Button>
              </Form>
            </Card>
          )}

          {(!handover.depositKnown || !handover.keyDepositKnown) && (
            <Card size="small" title="押金核实" style={{ marginBottom: 16 }}>
              <Alert
                type="info"
                showIcon
                message="填写截至接管日前一日的累计收/退/抵扣，余额 = 已收 − 已退 − 已抵扣"
                style={{ marginBottom: 12 }}
              />
              <Form form={depositForm} layout="vertical" preserve={false}>
                {!handover.depositKnown && (
                  <>
                    <Typography.Text strong>
                      房租押金（约定 {formatAmount(lease.depositAmount)}）
                    </Typography.Text>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr 1fr',
                        gap: 12,
                        margin: '8px 0 12px',
                      }}
                    >
                      <Form.Item
                        name="depositPaid"
                        label="累计已收"
                        rules={[{ required: true, message: '请输入已收金额' }]}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item
                        name="depositRefunded"
                        label="累计已退"
                        rules={[{ validator: depositRangeValidator }]}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item
                        name="depositDeducted"
                        label="累计已抵扣"
                        rules={[{ validator: depositRangeValidator }]}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </div>
                  </>
                )}
                {!handover.keyDepositKnown && (
                  <>
                    <Typography.Text strong>
                      钥匙押金（约定 {formatAmount(lease.keyDepositAmount)}）
                    </Typography.Text>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr 1fr',
                        gap: 12,
                        margin: '8px 0 12px',
                      }}
                    >
                      <Form.Item
                        name="keyDepositPaid"
                        label="累计已收"
                        rules={[{ required: true, message: '请输入已收金额' }]}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item
                        name="keyDepositRefunded"
                        label="累计已退"
                        rules={[{ validator: keyDepositRangeValidator }]}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item
                        name="keyDepositDeducted"
                        label="累计已抵扣"
                        rules={[{ validator: keyDepositRangeValidator }]}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </div>
                  </>
                )}
                <Button
                  type="primary"
                  loading={confirmMutation.isPending}
                  onClick={() => {
                    void submitDeposit();
                  }}
                >
                  确认押金余额
                </Button>
              </Form>
            </Card>
          )}
        </>
      )}

      {lease && unverifiedBills.length > 0 && (
        <Card
          size="small"
          title={`待核实账单（${unverifiedBills.length} 笔）`}
          style={{ marginBottom: 16 }}
        >
          <Table<Bill>
            size="small"
            rowKey="id"
            columns={billColumns}
            dataSource={unverifiedBills}
            pagination={false}
          />
        </Card>
      )}

      <VerifyOpeningBillModal
        bill={verifyBill}
        onClose={() => setVerifyBill(null)}
        onVerified={() => {
          void queryClient.invalidateQueries({
            queryKey: getImportsControllerHandoversQueryKey(),
          });
          if (leaseId)
            void queryClient.invalidateQueries({
              queryKey: getImportsControllerHandoverBillsQueryKey(leaseId),
            });
        }}
      />
      {tenantModalOpen && lease?.tenant && (
        <TenantFormModal
          tenant={lease.tenant}
          onClose={() => setTenantModalOpen(false)}
          onSaved={() => {
            void queryClient.invalidateQueries({
              queryKey: getImportsControllerHandoversQueryKey(),
            });
          }}
        />
      )}
    </Drawer>
  );
}
