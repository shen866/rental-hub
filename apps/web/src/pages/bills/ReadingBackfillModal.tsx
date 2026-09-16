import { useEffect, useMemo } from 'react';
import { App, Form, InputNumber, Modal } from 'antd';
import dayjs from 'dayjs';
import {
  BillItemCategory,
  useBillsControllerApplyUtilityReading,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type { Bill } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { computeUtilityUsagePreview } from '../../lib/meter-reading';
import UtilityAmountPreview from './UtilityAmountPreview';

interface ReadingFormValues {
  previousWater: number;
  currentWater: number;
  previousPower: number;
  currentPower: number;
}

/** 水电读数补录弹窗：回填上期读数、实时预览金额、提交后账单转 UNPAID */
export function ReadingBackfillModal({
  bill,
  onClose,
  onSaved,
}: {
  bill: Bill | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<ReadingFormValues>();

  // 读数补录：取水电条目最早的 periodStart 作为计费周期起点
  const periodStart = useMemo(() => {
    if (!bill) return undefined;
    const starts = (bill.items ?? [])
      .filter((i) => i.category === BillItemCategory.UTILITY)
      .map((i) => i.periodStart)
      .sort();
    return starts[0];
  }, [bill]);
  const roomId = bill?.lease?.roomId;
  // 上期读数 = 周期起点所在月的读数（出账按月匹配：上期 = 计费周期起点月份）
  const previousMonth = periodStart
    ? dayjs(periodStart).startOf('month').format('YYYY-MM')
    : undefined;
  // 查该房间 ≤ 上期月份的历史读数（后端按月份 DESC 返回），用于回填上期读数
  const { data: readingsData } = useMeterReadingsControllerList(
    roomId ? { roomId, endMonth: previousMonth, pageSize: 1000 } : undefined,
    { query: { enabled: bill !== null && !!roomId } },
  );

  // 按表类型各取本租约最新一条（列表已按月份 DESC）作为上期读数，仅填空字段、不覆盖用户手填
  useEffect(() => {
    if (!bill || !readingsData) return;
    const readings = readingsData.data?.items ?? [];
    const latest = (type: 'WATER' | 'POWER') =>
      readings.find(
        (r) =>
          r.meter?.type === type &&
          r.leaseId === bill.leaseId &&
          (!previousMonth ||
            !dayjs(r.month).isAfter(dayjs(previousMonth), 'month')),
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
  }, [bill, readingsData, previousMonth, form]);

  // 实时金额：读数 × 租约单价，缺读数不显示，本期 < 上期红字提示
  const preview = computeUtilityUsagePreview({
    previousWater: Form.useWatch('previousWater', form),
    currentWater: Form.useWatch('currentWater', form),
    previousPower: Form.useWatch('previousPower', form),
    currentPower: Form.useWatch('currentPower', form),
    waterUnitPrice: bill?.lease?.waterUnitPrice,
    powerUnitPrice: bill?.lease?.powerUnitPrice,
  });

  const readingMutation = useBillsControllerApplyUtilityReading({
    mutation: {
      onSuccess: () => {
        message.success('读数已补录');
        onClose();
        onSaved();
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
      title="水电读数补录"
      open={bill !== null}
      onCancel={onClose}
      onOk={() => {
        void handleOk();
      }}
      confirmLoading={readingMutation.isPending}
      destroyOnHidden
      okText="✓ 保存"
      cancelText="取消"
    >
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
      {/* 实时计算金额：读数 × 租约单价；本期 < 上期红字提示 */}
      <UtilityAmountPreview preview={preview} />
    </Modal>
  );
}
