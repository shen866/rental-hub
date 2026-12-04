import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import { UnorderedListOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  billingPeriodName,
  invalidateBillQueries,
  useBillsControllerApplyUtilityReadingBatch,
  type UtilityReadingBatchItemResultDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import SheetForm from '../../components/SheetForm';
import PickerField from '../../components/PickerField/PickerField';
import { getErrorMessage } from '../../lib/format';

type PendingBill = {
  id: string;
  leaseId: string;
  name: string;
  readingMonth: string;
  billingMonth: string;
  roomLabel: string;
};

export default function BatchMeterReadingPopup({
  bills,
  visible,
  onClose,
}: {
  bills: PendingBill[];
  visible: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [leaseId, setLeaseId] = useState('');
  const [results, setResults] = useState<UtilityReadingBatchItemResultDto[]>(
    [],
  );
  const leaseOptions = Array.from(
    new Map(bills.map((bill) => [bill.leaseId, bill])).values(),
  ).map((bill) => ({
    label: bill.roomLabel,
    value: bill.leaseId,
  }));
  const leaseBills = bills
    .filter((bill) => bill.leaseId === leaseId)
    .sort((left, right) => left.readingMonth.localeCompare(right.readingMonth));
  const batch = useBillsControllerApplyUtilityReadingBatch({
    mutation: {
      onSuccess: async (response) => {
        setResults(response.data);
        await invalidateBillQueries(queryClient, 'meter-reading');
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: Record<string, string>) => {
    const items = leaseBills.flatMap((bill) => {
      const value = values[bill.id];
      return value == null || value === ''
        ? []
        : [{ billId: bill.id, currentReading: Number(value) }];
    });
    if (!items.length) {
      Toast.show({ icon: 'fail', content: '至少填写一项水电读数' });
      return;
    }
    batch.mutate({ data: { items } });
  };

  return (
    <ResponsivePopup
      formLayout
      label="批量补录水电读数"
      visible={visible}
      onClose={onClose}
    >
      <p className="text-muted text-ui-secondary leading-ui-body [margin:-4px_0_var(--space-16)]">
        同一租约本次确认的水电费用合开一张新账单。录入失败的项目可以单独重试。
      </p>
      <PickerField
        title="选择租约"
        options={leaseOptions}
        value={leaseId ? [leaseId] : []}
        onChange={(value) => {
          setLeaseId(value[0] ?? '');
          setResults([]);
        }}
      />
      {results.length > 0 && (
        <div className="flex flex-col gap-0 py-4 px-0 [border-top:1px_solid_var(--line)] [&_h3]:mb-3">
          {results.map((result) => (
            <div
              className="min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0"
              key={result.billId}
            >
              <strong>
                {billingPeriodName(
                  leaseBills.find((bill) => bill.id === result.billId)
                    ?.billingMonth ?? '',
                )}
                · {result.success ? '补录成功' : '补录失败'}
              </strong>
              {result.error && (
                <span className="text-muted text-ui-meta leading-ui-body mt-1">
                  {result.error}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {leaseBills.length > 0 && (
        <SheetForm
          key={leaseId}
          onFinish={submit}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={batch.isPending}
              disabled={batch.isPending}
            >
              <UnorderedListOutline aria-hidden="true" />
              提交批量读数
            </Button>
          }
        >
          {leaseBills.map((bill) => (
            <div
              className="py-4 px-0 [border-top:1px_solid_var(--line)] [&_h3]:mb-3"
              key={bill.id}
            >
              <strong>
                {billingPeriodName(bill.billingMonth)} · {bill.name}
              </strong>
              <Form.Item name={bill.id} label={`${bill.name}本期读数`}>
                <Input
                  className="field-input"
                  type="number"
                  inputMode="decimal"
                  min={0}
                />
              </Form.Item>
            </div>
          ))}
        </SheetForm>
      )}
    </ResponsivePopup>
  );
}
