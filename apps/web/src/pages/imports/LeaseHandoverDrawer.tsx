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
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  BillStatus,
  LeaseStatus,
  getImportsControllerHandoversQueryKey,
  useBillsControllerList,
  useImportsControllerHandover,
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

interface TermFormValues {
  termType: '固定期限' | '不定期';
  endDate?: dayjs.Dayjs;
}

interface RentFormValues {
  rentFrom?: dayjs.Dayjs;
  rentAmount?: number;
  rentCycle?: ImportHandoverDtoRentCycle;
}

interface MeterFormValues {
  readingId?: string;
  unitPrice?: number;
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
  const [rentForm] = Form.useForm<RentFormValues>();
  const [waterForm] = Form.useForm<MeterFormValues>();
  const [powerForm] = Form.useForm<MeterFormValues>();
  const [depositForm] = Form.useForm<DepositFormValues>();
  const [verifyBill, setVerifyBill] = useState<Bill | null>(null);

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
        waterReadingId: values.readingId,
        waterUnitPrice: values.unitPrice,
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
        powerReadingId: values.readingId,
        powerUnitPrice: values.unitPrice,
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

  const { data: billsData } = useBillsControllerList(
    { status: BillStatus.UNVERIFIED, pageSize: 1000 },
    { query: { enabled: lease !== null } },
  );
  const unverifiedBills = useMemo(
    () => (billsData?.data?.items ?? []).filter((b) => b.leaseId === leaseId),
    [billsData, leaseId],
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
  const isActiveLease =
    lease?.status === LeaseStatus.ACTIVE ||
    lease?.status === LeaseStatus.EXPIRED;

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
          {isActiveLease
            ? '。每项只可确认一次，请核对旧账覆盖范围后再提交。'
            : '。该租约已退租归档，仅需核实期初已收金额。'}
        </Typography.Paragraph>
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

          {!handover.waterReadingId && (
            <Card size="small" title="水费接管" style={{ marginBottom: 16 }}>
              <Form form={waterForm} layout="vertical" preserve={false}>
                <Form.Item
                  name="readingId"
                  label="起算读数（最后已结算终值）"
                  tooltip="从该读数起算后续用量；须与最后一笔历史水费结束日一致"
                  rules={[{ required: true, message: '请选择起算读数' }]}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    options={waterOptions}
                    placeholder="选择本租约起租后、接管日前的读数"
                    notFoundContent="无可用读数，请先在抄表管理补录历史读数"
                  />
                </Form.Item>
                {!handover.waterPriceKnown && (
                  <Form.Item
                    name="unitPrice"
                    label="水费单价（元/吨）"
                    rules={[{ required: true, message: '请输入水费单价' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      prefix="￥"
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                )}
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

          {!handover.powerReadingId && (
            <Card size="small" title="电费接管" style={{ marginBottom: 16 }}>
              <Form form={powerForm} layout="vertical" preserve={false}>
                <Form.Item
                  name="readingId"
                  label="起算读数（最后已结算终值）"
                  tooltip="从该读数起算后续用量；须与最后一笔历史电费结束日一致"
                  rules={[{ required: true, message: '请选择起算读数' }]}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    options={powerOptions}
                    placeholder="选择本租约起租后、接管日前的读数"
                    notFoundContent="无可用读数，请先在抄表管理补录历史读数"
                  />
                </Form.Item>
                {!handover.powerPriceKnown && (
                  <Form.Item
                    name="unitPrice"
                    label="电费单价（元/度）"
                    rules={[{ required: true, message: '请输入电费单价' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      prefix="￥"
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                )}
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
        }}
      />
    </Drawer>
  );
}
