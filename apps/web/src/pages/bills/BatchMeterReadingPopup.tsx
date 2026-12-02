import { UnorderedListOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  billingPeriodName,
  invalidateBillQueries,
  useBillsControllerApplyUtilityReadingBatch,
  type UtilityReadingBatchItemResultDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import PickerField from '../../components/PickerField';
import { getErrorMessage } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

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
      Toast.show({ icon: 'fail', content: '至少填写一张账单的读数' });
      return;
    }
    batch.mutate({ data: { items } });
  };

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title="批量补录水电读数" onClose={onClose}>
        <p className={popupStyles.popupSubtitle}>
          一次选择同一租约的多个待抄表账单；每张独立校验，部分成功不会回滚其他账单。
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
          <div
            className={`${recordStyles.recordList} ${popupStyles.popupSection}`}
          >
            {results.map((result) => (
              <div className={recordStyles.recordRow} key={result.billId}>
                <strong>
                  {billingPeriodName(
                    leaseBills.find((bill) => bill.id === result.billId)
                      ?.billingMonth ?? '',
                  )}
                  · {result.success ? '补录成功' : '补录失败'}
                </strong>
                {result.error && (
                  <span className={recordStyles.recordRowDescription}>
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
              <div className={popupStyles.popupSection} key={bill.id}>
                <strong>
                  {billingPeriodName(bill.billingMonth)} · {bill.name}
                </strong>
                <Form.Item name={bill.id} label={`${bill.name}本期读数`}>
                  <Input
                    className={fieldStyles.fieldInput}
                    type="number"
                    inputMode="decimal"
                    min={0}
                  />
                </Form.Item>
              </div>
            ))}
          </SheetForm>
        )}
      </SheetFormLayout>
    </Popup>
  );
}
