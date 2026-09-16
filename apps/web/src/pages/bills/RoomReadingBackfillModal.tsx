import { useEffect, useMemo, useRef, useState } from 'react';
import { App, Col, Form, InputNumber, Modal, Row } from 'antd';
import dayjs from 'dayjs';
import {
  BillItemCategory,
  useBillsControllerApplyUtilityReadingBatch,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type { Bill, LeaseBillGroupDto } from '@rental-hub/api-client';
import { isBackfillablePendingBill } from '../../lib/bill';
import { computeUtilityUsagePreview } from '../../lib/meter-reading';
import { formatMonth } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import UtilityAmountPreview from './UtilityAmountPreview';

interface ReadingFormValues {
  previousWater: number;
  currentWater: number;
  previousPower: number;
  currentPower: number;
}

interface BackfillFormValues {
  periods: ReadingFormValues[];
}

/** 账单水电条目的后付计费区间（最早起始 ~ 最晚截止），补录读数按该区间写入 */
function utilityPeriodOf(bill: Bill): {
  start: string | undefined;
  end: string | undefined;
} {
  const utilities = (bill.items ?? []).filter(
    (item) => item.category === BillItemCategory.UTILITY,
  );
  const starts = utilities
    .map((item) => item.periodStart)
    .filter((date): date is string => !!date)
    .sort();
  const ends = utilities
    .map((item) => item.periodEnd)
    .filter((date): date is string => !!date)
    .sort();
  return { start: starts[0], end: ends.at(-1) };
}

const requiredRule = [{ required: true, message: '必填' }];

/**
 * 按房间补录水电读数：把该租约全部待抄表账单按账期从旧到新单页列出，
 * 上一期「本期」自动带入下一期「上期」，一次批量提交（逐账单独立事务、
 * 部分成功：失败期次标注原因，修正后可整单重交，已成功期次同值幂等）。
 */
export function RoomReadingBackfillModal({
  group,
  onClose,
  onSaved,
}: {
  group: LeaseBillGroupDto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<BackfillFormValues>();
  // 打开时对可补录账单做快照：补录过程中的列表数据刷新不改变剩余期次
  const [pendingBills, setPendingBills] = useState<Bill[]>([]);
  const [periodErrors, setPeriodErrors] = useState<Record<string, string>>({});
  const savedAnyRef = useRef(false);
  // 用户手动改过的「上期」字段不再被链式预填覆盖
  const touchedPreviousRef = useRef<Set<string>>(new Set());
  const initializedLeaseRef = useRef<string | null>(null);

  useEffect(() => {
    if (group && initializedLeaseRef.current !== group.leaseId) {
      initializedLeaseRef.current = group.leaseId;
      setPendingBills(
        group.unsettled
          .filter(isBackfillablePendingBill)
          .sort(
            (a, b) =>
              dayjs(a.billingDate).valueOf() - dayjs(b.billingDate).valueOf(),
          ),
      );
      setPeriodErrors({});
      touchedPreviousRef.current = new Set();
      form.resetFields();
    }
    if (!group) initializedLeaseRef.current = null;
  }, [group, form]);

  // 上期读数 = 首期周期起点所在月的读数（出账按月匹配：上期 = 计费周期起点月份）
  const firstPeriodStart = useMemo(
    () =>
      pendingBills.length > 0
        ? utilityPeriodOf(pendingBills[0]).start
        : undefined,
    [pendingBills],
  );
  const previousMonth = firstPeriodStart
    ? dayjs(firstPeriodStart).startOf('month').format('YYYY-MM')
    : undefined;
  const roomId = pendingBills[0]?.lease?.roomId;
  const { data: readingsData } = useMeterReadingsControllerList(
    roomId ? { roomId, endMonth: previousMonth, pageSize: 1000 } : undefined,
    { query: { enabled: pendingBills.length > 0 && !!roomId } },
  );

  // 按表类型各取本租约最新一条（列表已按月份 DESC）作为首期上期读数，仅填空字段、不覆盖用户手填
  useEffect(() => {
    if (pendingBills.length === 0 || !readingsData) return;
    const readings = readingsData.data?.items ?? [];
    const latest = (type: 'WATER' | 'POWER') =>
      readings.find(
        (r) =>
          r.meter?.type === type &&
          r.leaseId === pendingBills[0].leaseId &&
          (!previousMonth ||
            !dayjs(r.month).isAfter(dayjs(previousMonth), 'month')),
      )?.value;
    const prevWater = latest('WATER');
    const prevPower = latest('POWER');
    const patch: Partial<ReadingFormValues> = {};
    if (
      prevWater !== undefined &&
      form.getFieldValue(['periods', 0, 'previousWater']) === undefined
    ) {
      patch.previousWater = prevWater;
    }
    if (
      prevPower !== undefined &&
      form.getFieldValue(['periods', 0, 'previousPower']) === undefined
    ) {
      patch.previousPower = prevPower;
    }
    if (Object.keys(patch).length)
      form.setFieldValue(['periods', 0], {
        ...form.getFieldValue(['periods', 0]),
        ...patch,
      });
  }, [pendingBills, readingsData, previousMonth, form]);

  const periodsValues = Form.useWatch('periods', form);

  // 链式预填：第 i 期的「上期」跟随第 i-1 期的「本期」（手动改过的除外）
  useEffect(() => {
    for (let i = 1; i < pendingBills.length; i++) {
      const upstream = periodsValues?.[i - 1];
      const current = periodsValues?.[i];
      if (
        typeof upstream?.currentWater === 'number' &&
        current?.previousWater !== upstream.currentWater &&
        !touchedPreviousRef.current.has(`${i}.previousWater`)
      ) {
        form.setFieldValue(
          ['periods', i, 'previousWater'],
          upstream.currentWater,
        );
      }
      if (
        typeof upstream?.currentPower === 'number' &&
        current?.previousPower !== upstream.currentPower &&
        !touchedPreviousRef.current.has(`${i}.previousPower`)
      ) {
        form.setFieldValue(
          ['periods', i, 'previousPower'],
          upstream.currentPower,
        );
      }
    }
  }, [pendingBills.length, periodsValues, form]);

  // 记录用户手动修改过的「上期」字段，链式预填不再覆盖
  const handleValuesChange = (changed: unknown) => {
    const periods = (changed as { periods?: Record<string, string[]> }).periods;
    if (!periods) return;
    for (const [index, fields] of Object.entries(periods)) {
      for (const field of Object.keys(fields ?? {})) {
        if (field === 'previousWater' || field === 'previousPower') {
          touchedPreviousRef.current.add(`${index}.${field}`);
        }
      }
    }
  };

  // 实时金额：读数 × 租约单价，缺读数不显示，本期 < 上期红字提示
  const previews = useMemo(
    () =>
      pendingBills.map((bill, index) =>
        computeUtilityUsagePreview({
          previousWater: periodsValues?.[index]?.previousWater,
          currentWater: periodsValues?.[index]?.currentWater,
          previousPower: periodsValues?.[index]?.previousPower,
          currentPower: periodsValues?.[index]?.currentPower,
          waterUnitPrice: bill.lease?.waterUnitPrice,
          powerUnitPrice: bill.lease?.powerUnitPrice,
        }),
      ),
    [pendingBills, periodsValues],
  );

  /** 关闭弹窗；本次会话已保存过读数时统一刷新账单列表（部分补录也生效） */
  const closeWithRefresh = () => {
    if (savedAnyRef.current) onSaved();
    onClose();
  };

  const batchMutation = useBillsControllerApplyUtilityReadingBatch({
    mutation: {
      onSuccess: (response) => {
        const errors: Record<string, string> = {};
        let savedCount = 0;
        for (const result of response.data) {
          if (result.success) savedCount += 1;
          else if (result.error) errors[result.billId] = result.error;
        }
        setPeriodErrors(errors);
        if (savedCount > 0) {
          savedAnyRef.current = true;
          onSaved();
        }
        if (Object.keys(errors).length === 0) {
          message.success('读数已补录，账单已转为待收');
          onClose();
        } else {
          message.warning(
            `补录完成：成功 ${savedCount} 期、失败 ${
              Object.keys(errors).length
            } 期，请修正失败期次后重试`,
          );
        }
      },
      onError: showError,
    },
  });

  const handleOk = async () => {
    if (pendingBills.length === 0) return;
    let values: BackfillFormValues | null = null;
    try {
      values = await form.validateFields();
    } catch {
      return; // 校验失败：错误信息已展示在对应输入框下
    }
    batchMutation.mutate({
      data: {
        items: pendingBills.map((bill, index) => ({
          billId: bill.id,
          previousWater: values.periods[index].previousWater,
          currentWater: values.periods[index].currentWater,
          previousPower: values.periods[index].previousPower,
          currentPower: values.periods[index].currentPower,
        })),
      },
    });
  };

  return (
    <Modal
      title={`水电读数补录${
        group
          ? `（${group.apartmentName}-${group.roomNo} · ${group.tenantName}）`
          : ''
      }`}
      open={group !== null}
      width={760}
      styles={{ body: { maxHeight: '60vh', overflowY: 'auto' } }}
      onCancel={closeWithRefresh}
      onOk={() => {
        void handleOk();
      }}
      confirmLoading={batchMutation.isPending}
      destroyOnHidden
      okText="✓ 提交全部期次"
      cancelText="取消"
    >
      {pendingBills.length > 0 && (
        <>
          <div className="ux-note" style={{ marginBottom: 12 }}>
            共 {pendingBills.length}{' '}
            期待补录，从最早一期开始录入；上一期「本期」自动带入下一期「上期」，一次提交全部期次。
          </div>
          <Form<BackfillFormValues>
            form={form}
            layout="vertical"
            preserve={false}
            onValuesChange={handleValuesChange}
          >
            {pendingBills.map((bill, index) => {
              const period = utilityPeriodOf(bill);
              return (
                <div
                  key={bill.id}
                  style={{
                    border: '1px solid #f0f0f0',
                    borderRadius: 8,
                    padding: '8px 12px 0',
                    marginBottom: 12,
                  }}
                >
                  <div style={{ fontWeight: 500, marginBottom: 8 }}>
                    {dayjs(bill.billingDate).format('YYYY-MM')}账期 · 上期月份{' '}
                    {formatMonth(period.start)}
                    {periodErrors[bill.id] && (
                      <span
                        style={{
                          color: 'var(--danger)',
                          fontWeight: 400,
                          marginLeft: 8,
                        }}
                      >
                        {periodErrors[bill.id]}
                      </span>
                    )}
                  </div>
                  <Row gutter={12}>
                    <Col span={6}>
                      <Form.Item
                        name={['periods', index, 'previousWater']}
                        label="水表上期"
                        rules={requiredRule}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={6}>
                      <Form.Item
                        name={['periods', index, 'currentWater']}
                        label="水表本期"
                        rules={requiredRule}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={6}>
                      <Form.Item
                        name={['periods', index, 'previousPower']}
                        label="电表上期"
                        rules={requiredRule}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={6}>
                      <Form.Item
                        name={['periods', index, 'currentPower']}
                        label="电表本期"
                        rules={requiredRule}
                      >
                        <InputNumber
                          min={0}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <UtilityAmountPreview preview={previews[index]} />
                </div>
              );
            })}
          </Form>
        </>
      )}
    </Modal>
  );
}
