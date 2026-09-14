import { ImportCorrectionActions } from './ImportCorrectionActions';
import { useEffect, useMemo, useState } from 'react';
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
  Space,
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
  useImportsControllerHandovers,
  useImportsControllerHandoverBills,
  useImportsControllerPublish,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type {
  Bill,
  ImportHandoverDto,
  ImportHandoverDtoRentCycle,
  Lease,
  LeaseDetailResponseDto,
  LeaseListItemResponseDto,
  MeterReading,
} from '@rental-hub/api-client';
import { enumOptions, RENT_CYCLE } from '../../constants/enums';
import {
  getBaselineReadings,
  getDefaultBaselineReading,
  getDefaultRentFrom,
} from '../../lib/import-defaults';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { ImportReadingModal } from './ImportReadingModal';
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

/** 随租金表单挂载后填入默认账期，避免抽屉延迟挂载或表单重挂载清空预填值。 */
function RentFromDefault({ value }: { value?: string }) {
  const form = Form.useFormInstance<RentFormValues>();
  useEffect(() => {
    if (!value || form.isFieldTouched('rentFrom')) return;
    form.setFields([{ name: 'rentFrom', value: dayjs(value), touched: false }]);
  }, [form, value]);
  return null;
}

/** 根据接续计费方式展示必要字段，避免用虚构的表计读数代表固定费或含租。 */
function MeterBillingFields({
  form,
  meterLabel,
  priceKnown,
  options,
  defaultReadingId,
}: {
  form: FormInstance<MeterFormValues>;
  meterLabel: '水' | '电';
  priceKnown: boolean;
  options: { value: string; label: string; readingDate: string }[];
  defaultReadingId?: string;
}) {
  const billingMode = Form.useWatch('billingMode', form);
  useEffect(() => {
    if (
      billingMode !== 'METERED' ||
      !defaultReadingId ||
      form.isFieldTouched('readingId') ||
      form.getFieldValue('readingId')
    )
      return;
    form.setFields([
      { name: 'readingId', value: defaultReadingId, touched: false },
    ]);
  }, [billingMode, defaultReadingId, form]);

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
                extra="默认选择数据截止日前的最后一次可用读数，可修改；请核对它是否为最后已结算读数。"
                tooltip={`从该读数起算后续用量；须与最后一笔历史${meterLabel}费结束日一致`}
                rules={[{ required: true, message: '请选择起算读数' }]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={options}
                  placeholder="选择本租约最后已结算读数（与历史账单期末一致）"
                  notFoundContent="无可用读数，请点击下方「补录历史读数」"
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

/** 起算读数候选项与默认值：候选含数据截止日之后如实登记的读数，默认值仍以截止日为锚点。 */
function useBaselineOptions(
  lease: HandoverLease | null,
  meterType: 'WATER' | 'POWER',
  readings: MeterReading[] | undefined,
) {
  return useMemo(() => {
    const handover = lease?.importHandover;
    const items = readings ?? [];
    return {
      options:
        lease && handover
          ? getBaselineReadings(lease, items).map((r) => ({
              readingDate: dayjs(r.readingDate).format('YYYY-MM-DD'),
              value: r.id,
              label: `${formatDate(r.readingDate)} · 读数 ${r.value}（${meterType === 'WATER' ? '水' : '电'}表）`,
            }))
          : [],
      defaultReadingId:
        lease && handover
          ? getDefaultBaselineReading(lease, items)?.id
          : undefined,
    };
  }, [lease, readings, meterType]);
}

/** 迁入确认抽屉：期限、租金、水电起算读数、押金、待核实账单分区独立确认。 */
export function LeaseHandoverDrawer({
  lease,
  onClose,
  blockers,
  summary,
  onSavedNext,
}: {
  lease: HandoverLease | null;
  onClose: () => void;
  blockers?: string[];
  summary?: string[];
  onSavedNext?: () => void;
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
  const [billForm] = Form.useForm<Record<string, number>>();
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [readingModalOpen, setReadingModalOpen] = useState(false);

  const occupancyValue = Form.useWatch('occupancy', occupancyForm);
  const rentCycleValue = Form.useWatch('rentCycle', rentForm);
  const rentFromValue = Form.useWatch('rentFrom', rentForm);
  const readiness = useImportsControllerHandovers(undefined, {
    query: { enabled: !!lease && blockers === undefined },
  });
  const serverBlockers =
    blockers ??
    readiness.data?.data.find((item) => item.lease.id === lease?.id)?.blockers;
  const handover = lease?.importHandover;
  const leaseId = lease?.id;

  const confirmMutation = useImportsControllerHandover({
    mutation: {
      onSuccess: () => {
        message.success('全部资料已保存');
        if (leaseId)
          void queryClient.invalidateQueries({
            queryKey: getImportsControllerHandoverBillsQueryKey(leaseId),
          });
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
        message.success('迁入完成，租约和账单已进入正常经营管理');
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

  /** 校验已填写分区，在单个事务中保存；未填写的项目保持待完善。 */
  const saveDetails = async (next = false) => {
    if (!leaseId || !handover) return;
    const active =
      handover.occupancy === '在住' ||
      (handover.occupancy === '待核实' && occupancyValue === '在住');
    const enteredBills = unverifiedBills.filter(
      (bill) => billForm.getFieldValue(bill.id) != null,
    );
    try {
      const [occupancy, term, rent, water, power, deposit, billValues] =
        await Promise.all([
          handover.occupancy === '待核实' && occupancyForm.isFieldsTouched()
            ? occupancyForm.validateFields()
            : undefined,
          active && handover.termType === '待核实' && termForm.isFieldsTouched()
            ? termForm.validateFields()
            : undefined,
          active &&
          !handover.rentFrom &&
          (rentForm.isFieldsTouched() ||
            (!!rentForm.getFieldValue('rentFrom') &&
              handover.rentKnown &&
              handover.cycleKnown &&
              (handover.termType !== '待核实' || termForm.isFieldsTouched())))
            ? rentForm.validateFields()
            : undefined,
          active &&
          !handover.waterBillingMode &&
          (waterForm.isFieldsTouched() ||
            (!!waterForm.getFieldValue('readingId') &&
              handover.waterPriceKnown))
            ? waterForm.validateFields()
            : undefined,
          active &&
          !handover.powerBillingMode &&
          (powerForm.isFieldsTouched() ||
            (!!powerForm.getFieldValue('readingId') &&
              handover.powerPriceKnown))
            ? powerForm.validateFields()
            : undefined,
          active &&
          (!handover.depositKnown || !handover.keyDepositKnown) &&
          depositForm.isFieldsTouched()
            ? depositForm.validateFields()
            : undefined,
          enteredBills.length
            ? billForm.validateFields(enteredBills.map((bill) => bill.id))
            : undefined,
        ]);
      const values: ImportHandoverDto = {
        confirmed: true,
        occupancy: occupancy?.occupancy,
        terminatedDate:
          occupancy?.occupancy === '已退租'
            ? occupancy.terminatedDate?.format(DATE_FORMAT)
            : undefined,
        termType: term?.termType,
        endDate:
          term?.termType === '固定期限'
            ? term.endDate?.format(DATE_FORMAT)
            : undefined,
        rentFrom: rent?.rentFrom?.format(DATE_FORMAT),
        rentAmount: rent?.rentAmount,
        rentCycle: rent?.rentCycle,
        ...deposit,
        openingBills: billValues
          ? enteredBills.map((bill) => ({
              billId: bill.id,
              paidAmount: billValues[bill.id],
            }))
          : undefined,
      };
      for (const [prefix, meter] of [
        ['water', water],
        ['power', power],
      ] as const) {
        if (!meter) continue;
        values[`${prefix}BillingMode`] = meter.billingMode;
        if (meter.billingMode === 'METERED') {
          values[`${prefix}ReadingId`] = meter.readingId;
          values[`${prefix}UnitPrice`] = meter.unitPrice;
        }
        if (meter.billingMode === 'FIXED')
          values[`${prefix}FixedAmount`] = meter.fixedAmount;
      }
      if (
        !Object.entries(values).some(
          ([key, value]) => key !== 'confirmed' && value !== undefined,
        )
      ) {
        if (next) onSavedNext?.();
        else message.info('请填写需要补充的资料，或在检查完成后确认启用');
        return;
      }
      await confirmMutation.mutateAsync({ leaseId, data: values });
      if (next) onSavedNext?.();
    } catch {
      /* 字段错误由 Form 展示，请求错误由 mutation 统一提示。 */
    }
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

  const {
    data: billsData,
    isLoading: billsLoading,
    isError: billsError,
  } = useImportsControllerHandoverBills(
    leaseId ?? '',
    { pageSize: MAX_PAGE_SIZE },
    { query: { enabled: lease !== null && !!leaseId } },
  );
  const unverifiedBills = useMemo(
    () =>
      (billsData?.data?.items ?? []).filter(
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
      title: '截至数据截止日前一日累计已收',
      key: 'openingPaid',
      width: 230,
      render: (_, record) => (
        <Form.Item
          name={record.id}
          rules={[
            { required: true, message: '请输入已收金额，未知请先核实' },
            {
              type: 'number',
              max: record.totalAmount,
              message: '不能超过应收金额',
            },
          ]}
          style={{ marginBottom: 0 }}
        >
          <InputNumber
            aria-label={`${record.historicalRef ?? record.id}累计已收`}
            min={0}
            max={record.totalAmount}
            precision={2}
            style={{ width: '100%' }}
          />
        </Form.Item>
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

  // 已退租归档的租约仅核实账单；收费接续只适用于在住租约（后端校验一致）
  const isActiveLease =
    handover?.occupancy === '在住' ||
    (handover?.occupancy === '待核实' && occupancyValue === '在住');
  const defaultRentFrom =
    lease && handover && billsData
      ? getDefaultRentFrom(
          lease.startDate,
          handover.cutoffDate,
          handover.cycleKnown ? lease.rentCycle : rentCycleValue,
          billsData.data.items,
        )
      : undefined;

  const isPublished = handover?.managementStatus === 'MANAGED';
  const canPublish =
    serverBlockers !== undefined && serverBlockers.length === 0;

  return (
    <Drawer
      title={
        lease
          ? `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''} · ${lease.tenant?.name ?? '租客'} 迁入确认`
          : '迁入确认'
      }
      size={720}
      footer={
        !isPublished && (
          <Space wrap>
            <Button
              type="primary"
              disabled={billsLoading || billsError}
              loading={confirmMutation.isPending}
              onClick={() => void saveDetails()}
            >
              保存全部资料
            </Button>
            {onSavedNext && (
              <Button
                disabled={
                  confirmMutation.isPending || billsLoading || billsError
                }
                onClick={() => void saveDetails(true)}
              >
                保存并检查下一份
              </Button>
            )}
            <Button disabled={confirmMutation.isPending} onClick={onClose}>
              稍后继续
            </Button>
          </Space>
        )
      }
      open={lease !== null}
      onClose={onClose}
    >
      {lease && handover && (
        <Typography.Paragraph type="secondary">
          来源台账 {handover.sourceName}（编号 {handover.leaseRef}）· 数据截止日{' '}
          {formatDate(handover.cutoffDate)}
          {handover.occupancy === '在住'
            ? '。核对旧账覆盖范围后一次保存已填写资料，未填写项目可稍后补充。'
            : handover.occupancy === '已退租'
              ? '。该租约已退租归档，仅需核实期初已收金额。'
              : '。居住情况尚未确认，数据继续隔离在导入模块。'}
        </Typography.Paragraph>
      )}

      {lease && (
        <ImportCorrectionActions
          lease={lease}
          bills={billsData?.data.items ?? []}
          onRevoked={onClose}
        />
      )}
      {summary && (
        <Card
          size="small"
          title="已确认的收费范围"
          style={{ marginBottom: 16 }}
        >
          <Space orientation="vertical">
            {summary.map((line) => (
              <Typography.Text key={line}>{line}</Typography.Text>
            ))}
          </Space>
        </Card>
      )}
      {billsError && (
        <Alert
          type="error"
          showIcon
          title="账单加载失败，请关闭后重新打开资料，避免遗漏待核实账单"
          style={{ marginBottom: 16 }}
        />
      )}
      {lease?.tenant?.isPlaceholder && (
        <Alert
          type="info"
          showIcon
          title="租客信息可稍后补录，不影响启用租约"
          description="可按房间管理租约；后续对接外部通知时，再补齐租客姓名和手机号。"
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
          title={
            canPublish
              ? '全部接续检查已完成，可以启用经营'
              : '当前数据仍隔离在导入模块，不会出现在租约和账单管理中'
          }
          action={
            <Button
              type="primary"
              disabled={!canPublish}
              loading={publishMutation.isPending}
              onClick={() => leaseId && publishMutation.mutate({ leaseId })}
            >
              确认启用
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      )}

      {lease && handover?.occupancy === '待核实' && (
        <Card size="small" title="居住情况核实" style={{ marginBottom: 16 }}>
          <Form form={occupancyForm} layout="vertical" preserve={false}>
            <Form.Item
              name="occupancy"
              label="数据截止日时的居住情况"
              rules={[{ required: true, message: '请选择居住情况' }]}
            >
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
                        day.isAfter(dayjs(), 'day')
                      }
                    />
                  </Form.Item>
                )
              }
            </Form.Item>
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
              </Form>
            </Card>
          )}

          {!handover.rentFrom && (
            <Card size="small" title="租金接续" style={{ marginBottom: 16 }}>
              {handover.termType === '待核实' && (
                <Alert
                  type="info"
                  showIcon
                  title="请在上方补齐合同期限，将与租金信息一起保存"
                  style={{ marginBottom: 12 }}
                />
              )}
              <Form form={rentForm} layout="vertical" preserve={false}>
                <RentFromDefault
                  value={isActiveLease ? defaultRentFrom : undefined}
                />
                <Form.Item
                  name="rentFrom"
                  label="首个新账期开始日"
                  extra="默认沿用起租日和付款周期，选择首个未被旧账覆盖的账期，可手动修改。"
                  tooltip="首个未被旧账覆盖的租金账期开始日，须与起租日和付款周期对齐"
                  rules={[
                    { required: true, message: '请选择首个新账期开始日' },
                  ]}
                >
                  <DatePicker
                    style={{ width: '100%' }}
                    disabledDate={(d) =>
                      d.isBefore(dayjs(lease.startDate), 'day')
                    }
                  />
                </Form.Item>
                {rentFromValue &&
                  dayjs(rentFromValue).isBefore(
                    dayjs(handover.cutoffDate),
                    'day',
                  ) && (
                    <Alert
                      type="warning"
                      showIcon
                      title="该日期早于数据截止日，系统将为截止日之前的期间补出账单，请确认旧台账该期间未收费"
                      style={{ marginBottom: 12 }}
                    />
                  )}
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
              </Form>
            </Card>
          )}

          {!handover.waterBillingMode && (
            <Card size="small" title="水费接续" style={{ marginBottom: 16 }}>
              <Button
                style={{ marginBottom: 12 }}
                onClick={() => setReadingModalOpen(true)}
              >
                补录历史读数
              </Button>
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
                  options={waterOptions.options}
                  defaultReadingId={waterOptions.defaultReadingId}
                />
              </Form>
            </Card>
          )}

          {!handover.powerBillingMode && (
            <Card size="small" title="电费接续" style={{ marginBottom: 16 }}>
              <Button
                style={{ marginBottom: 12 }}
                onClick={() => setReadingModalOpen(true)}
              >
                补录历史读数
              </Button>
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
                  options={powerOptions.options}
                  defaultReadingId={powerOptions.defaultReadingId}
                />
              </Form>
            </Card>
          )}

          {(!handover.depositKnown || !handover.keyDepositKnown) && (
            <Card size="small" title="押金核实" style={{ marginBottom: 16 }}>
              <Alert
                type="info"
                showIcon
                title="填写截至数据截止日前一日的累计收/退/抵扣，余额 = 已收 − 已退 − 已抵扣"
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
          <Form form={billForm} preserve={false}>
            <Table<Bill>
              size="small"
              rowKey="id"
              columns={billColumns}
              dataSource={unverifiedBills}
              pagination={false}
            />
          </Form>
        </Card>
      )}

      {readingModalOpen && lease && (
        <ImportReadingModal
          lease={lease}
          onClose={() => setReadingModalOpen(false)}
        />
      )}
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
