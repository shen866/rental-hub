import { useEffect, useMemo } from 'react';
import { App, Form, InputNumber, Modal } from 'antd';
import dayjs from 'dayjs';
import {
  BillItemCategory,
  useBillsControllerApplyUtilityReading,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type { Bill } from '@rental-hub/api-client';
import { formatAmount } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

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
  // 查该房间 ≤ 周期起点的历史读数（后端按 readingDate DESC 返回），用于回填上期读数
  const { data: readingsData } = useMeterReadingsControllerList(
    roomId ? { roomId, endDate: periodStart, pageSize: 1000 } : undefined,
    { query: { enabled: bill !== null && !!roomId } },
  );

  // 按表类型各取最新一条（列表已 DESC）作为上期读数，仅填空字段、不覆盖用户手填
  useEffect(() => {
    if (!bill || !readingsData) return;
    const readings = readingsData.data?.items ?? [];
    const latest = (type: 'WATER' | 'POWER') =>
      readings.find(
        (r) =>
          r.meter?.type === type &&
          (!periodStart ||
            !dayjs(r.readingDate).isAfter(dayjs(periodStart), 'day')),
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
  }, [bill, readingsData, periodStart, form]);

  // 实时金额：读数 × 租约单价，缺读数不显示，本期 < 上期红字提示
  const prevWaterVal = Form.useWatch('previousWater', form);
  const curWaterVal = Form.useWatch('currentWater', form);
  const prevPowerVal = Form.useWatch('previousPower', form);
  const curPowerVal = Form.useWatch('currentPower', form);
  const waterUsage =
    typeof prevWaterVal === 'number' && typeof curWaterVal === 'number'
      ? curWaterVal - prevWaterVal
      : null;
  const powerUsage =
    typeof prevPowerVal === 'number' && typeof curPowerVal === 'number'
      ? curPowerVal - prevPowerVal
      : null;
  const waterAmount =
    waterUsage !== null && bill?.lease?.waterUnitPrice != null
      ? waterUsage * bill.lease.waterUnitPrice
      : null;
  const powerAmount =
    powerUsage !== null && bill?.lease?.powerUnitPrice != null
      ? powerUsage * bill.lease.powerUnitPrice
      : null;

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
      {(waterAmount !== null || powerAmount !== null) && (
        <div className="ux-note" style={{ marginTop: 12 }}>
          {waterAmount !== null && (
            <div
              style={{
                color: waterUsage < 0 ? 'var(--danger)' : undefined,
              }}
            >
              水费：{formatAmount(waterUsage < 0 ? 0 : waterAmount)}
              {waterUsage < 0 && '（本期读数小于上期）'}
            </div>
          )}
          {powerAmount !== null && (
            <div
              style={{
                color: powerUsage < 0 ? 'var(--danger)' : undefined,
              }}
            >
              电费：{formatAmount(powerUsage < 0 ? 0 : powerAmount)}
              {powerUsage < 0 && '（本期读数小于上期）'}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
