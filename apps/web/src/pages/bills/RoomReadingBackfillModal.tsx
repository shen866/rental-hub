import { useEffect, useMemo, useRef, useState } from 'react';
import { App, Form, InputNumber, Modal, Steps } from 'antd';
import dayjs from 'dayjs';
import {
  BillItemCategory,
  useBillsControllerApplyUtilityReading,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type { Bill } from '@rental-hub/api-client';
import type { LeaseBillGroup } from '../../lib/bill-grouping';
import { isBackfillablePendingBill } from '../../lib/bill';
import { computeUtilityUsagePreview } from '../../lib/meter-reading';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import UtilityAmountPreview from './UtilityAmountPreview';

interface ReadingFormValues {
  previousWater: number;
  currentWater: number;
  previousPower: number;
  currentPower: number;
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

/**
 * 按房间补录水电读数：把该租约全部待抄表账单按账期从旧到新逐期录入。
 * 每期保存调用单账单补录接口（按该期账单的计费区间写读数，账单转待收），
 * 成功后自动进入下一期；中途关闭时已保存期次不回滚，关闭时统一刷新列表。
 */
export function RoomReadingBackfillModal({
  group,
  onClose,
  onSaved,
}: {
  group: LeaseBillGroup | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<ReadingFormValues>();
  // 打开时对可补录账单做快照：补录过程中的列表数据刷新不改变剩余期次
  const [pendingBills, setPendingBills] = useState<Bill[]>([]);
  const [step, setStep] = useState(0);
  const savedAnyRef = useRef(false);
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
      setStep(0);
      savedAnyRef.current = false;
    }
    if (!group) initializedLeaseRef.current = null;
  }, [group]);

  const bill = pendingBills[step] ?? null;
  const period = useMemo(
    () => (bill ? utilityPeriodOf(bill) : { start: undefined, end: undefined }),
    [bill],
  );

  // 查该房间 ≤ 本期起点的历史读数（后端按 readingDate DESC 返回），用于回填上期读数
  const roomId = bill?.lease?.roomId;
  const { data: readingsData } = useMeterReadingsControllerList(
    roomId ? { roomId, endDate: period.start, pageSize: 1000 } : undefined,
    { query: { enabled: bill !== null && !!roomId } },
  );

  // 进入新一期先清空表单（顺序在预填之前，保证只填空字段）
  useEffect(() => {
    if (bill) form.resetFields();
  }, [bill, form]);

  // 按表类型各取最新一条（列表已 DESC）作为上期读数，仅填空字段、不覆盖用户手填
  useEffect(() => {
    if (!bill || !readingsData) return;
    const readings = readingsData.data?.items ?? [];
    const latest = (type: 'WATER' | 'POWER') =>
      readings.find(
        (r) =>
          r.meter?.type === type &&
          (!period.start ||
            !dayjs(r.readingDate).isAfter(dayjs(period.start), 'day')),
      )?.value;
    const prevWater = latest('WATER');
    const prevPower = latest('POWER');
    const patch: Partial<ReadingFormValues> = {};
    if (
      prevWater !== undefined &&
      form.getFieldValue('previousWater') === undefined
    ) {
      patch.previousWater = prevWater;
    }
    if (
      prevPower !== undefined &&
      form.getFieldValue('previousPower') === undefined
    ) {
      patch.previousPower = prevPower;
    }
    if (Object.keys(patch).length) form.setFieldsValue(patch);
  }, [bill, readingsData, period.start, form]);

  // 实时金额：读数 × 租约单价，缺读数不显示，本期 < 上期红字提示
  const preview = computeUtilityUsagePreview({
    previousWater: Form.useWatch('previousWater', form),
    currentWater: Form.useWatch('currentWater', form),
    previousPower: Form.useWatch('previousPower', form),
    currentPower: Form.useWatch('currentPower', form),
    waterUnitPrice: bill?.lease?.waterUnitPrice,
    powerUnitPrice: bill?.lease?.powerUnitPrice,
  });

  /** 关闭弹窗；本次会话已保存过读数时统一刷新账单列表（部分补录也生效） */
  const closeWithRefresh = () => {
    if (savedAnyRef.current) onSaved();
    onClose();
  };

  const isLastStep = step + 1 >= pendingBills.length;

  const readingMutation = useBillsControllerApplyUtilityReading({
    mutation: {
      onSuccess: () => {
        savedAnyRef.current = true;
        if (!isLastStep) {
          message.success('本期读数已保存，请继续录入下一期');
          setStep(step + 1);
        } else {
          message.success('读数已补录，账单已转为待收');
          onSaved();
          onClose();
        }
      },
      onError: showError,
    },
  });

  const handleOk = async () => {
    if (!bill) return;
    const values = await form.validateFields();
    readingMutation.mutate({
      id: bill.id,
      data: {
        previousWater: values.previousWater,
        currentWater: values.currentWater,
        previousPower: values.previousPower,
        currentPower: values.currentPower,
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
      onCancel={closeWithRefresh}
      onOk={() => {
        void handleOk();
      }}
      confirmLoading={readingMutation.isPending}
      destroyOnHidden
      okText={isLastStep ? '✓ 完成' : '保存并继续'}
      cancelText="取消"
    >
      {bill && (
        <>
          <Steps
            size="small"
            current={step}
            items={pendingBills.map((pendingBill) => ({
              title: `${dayjs(pendingBill.billingDate).format('YYYY-MM')}账期`,
            }))}
            style={{ marginBottom: 12 }}
          />
          <div className="ux-note" style={{ marginBottom: 12 }}>
            共 {pendingBills.length}{' '}
            期待补录，从最早一期开始逐期录入；当前期计费区间{' '}
            {formatDate(period.start)} ~ {formatDate(period.end)}
          </div>
          <Form form={form} layout="vertical" preserve={false}>
            <Form.Item
              name="previousWater"
              label="水表上期读数"
              rules={[{ required: true, message: '请输入水表上期读数' }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="currentWater"
              label="水表本期读数"
              rules={[{ required: true, message: '请输入水表本期读数' }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="previousPower"
              label="电表上期读数"
              rules={[{ required: true, message: '请输入电表上期读数' }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="currentPower"
              label="电表本期读数"
              rules={[{ required: true, message: '请输入电表本期读数' }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Form>
          <UtilityAmountPreview preview={preview} />
        </>
      )}
    </Modal>
  );
}
