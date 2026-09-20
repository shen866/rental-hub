import { useMemo } from 'react';
import { App } from 'antd';
import {
  useMasterMeterReadingsControllerRecord,
  useMeterReadingsControllerList,
  type Expense,
  type RecordMasterMeterReadingResultDto,
} from '@rental-hub/api-client';
import { MeterReadingRecordModal } from '../../components';
import { useErrorMessage } from '../../lib/http';

/** 抄表结算（METERED）待抄表应付：录入总表读数补齐水电，自动回写应付金额（PENDING→待支付） */
export function MasterUtilityBackfillModal({
  expense,
  onClose,
  onCompleted,
}: {
  expense: Expense | null;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const masterLeaseId = expense?.masterLeaseId ?? '';

  // 上次读数用于回归提示（与总表抄表任务页一致：按本合同归属读数取各表计最新一条）
  const { data: readingsData } = useMeterReadingsControllerList(
    expense ? { masterLeaseId, pageSize: 1000 } : undefined,
    { query: { enabled: expense !== null && masterLeaseId !== '' } },
  );
  const lastReadings = useMemo(() => {
    const latest = new Map<string, { month: string; value: number }>();
    for (const reading of readingsData?.data?.items ?? []) {
      const type = reading.meter?.type;
      if (!type) continue;
      const existing = latest.get(type);
      if (!existing || reading.month > existing.month) {
        latest.set(type, { month: reading.month, value: reading.value });
      }
    }
    return {
      water: latest.get('WATER')?.value,
      power: latest.get('POWER')?.value,
    };
  }, [readingsData]);

  const recordMutation = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess: (result) => {
        const detail = result.data as
          RecordMasterMeterReadingResultDto | undefined;
        const completed = detail?.completedExpenseIds?.length ?? 0;
        message.success(
          completed > 0
            ? `总表读数已录入，${completed} 笔应付水电已完成出账`
            : '总表读数已录入',
        );
        onClose();
        onCompleted();
      },
      onError: showError,
    },
  });

  return (
    <MeterReadingRecordModal
      open={expense !== null}
      title={`补齐水电${
        expense?.masterLease?.apartment?.name
          ? `（${expense.masterLease.apartment.name}）`
          : ''
      }`}
      confirmLoading={recordMutation.isPending}
      lastWaterValue={lastReadings.water}
      lastPowerValue={lastReadings.power}
      descriptionSuffix="；录入后自动按总表读数重算该合同待补齐的应付水电。"
      onCancel={onClose}
      onSubmit={(payload) => {
        if (!expense) return;
        recordMutation.mutate({ id: expense.masterLeaseId, data: payload });
      }}
    />
  );
}
