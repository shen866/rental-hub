import { Button, Form, Popup, Toast } from 'antd-mobile';
import { invalidateBillQueries } from './invalidate-bill-queries';
import { Input, Selector } from '../../components/FieldControls';
import { useQueryClient } from '@tanstack/react-query';
import {
  useBillsControllerApplyUtilityReadingBatch,
  type UtilityReadingBatchItemResultDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { formatDate, getErrorMessage } from '../../lib/format';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

type PendingBill = {
  id: string;
  leaseId: string;
  name: string;
  periodStart: string;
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
    label: bill.name.split(' · ')[0],
    value: bill.leaseId,
  }));
  const leaseBills = bills
    .filter((bill) => bill.leaseId === leaseId)
    .sort((left, right) => left.periodStart.localeCompare(right.periodStart));
  const batch = useBillsControllerApplyUtilityReadingBatch({
    mutation: {
      onSuccess: async (response) => {
        setResults(response.data);
        await invalidateBillQueries(queryClient);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: Record<string, string>) => {
    const items = leaseBills.flatMap((bill) => {
      const currentWater = values[`water-${bill.id}`];
      const currentPower = values[`power-${bill.id}`];
      if (!currentWater && !currentPower) return [];
      if (!currentWater || !currentPower) {
        Toast.show({
          icon: 'fail',
          content: `${bill.name} 需同时填写水表和电表读数`,
        });
        return [];
      }
      return [
        {
          billId: bill.id,
          currentWater: Number(currentWater),
          currentPower: Number(currentPower),
        },
      ];
    });
    if (!items.length) {
      Toast.show({ icon: 'fail', content: '至少填写一个账期的水电读数' });
      return;
    }
    if (
      items.length !==
      leaseBills.filter(
        (bill) => values[`water-${bill.id}`] || values[`power-${bill.id}`],
      ).length
    )
      return;
    batch.mutate({ data: { items } });
  };

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>批量补录水电读数</h2>
        <p className={popupStyles.popupSubtitle}>
          一次选择同一租约的多个待抄表账期；每期独立校验，部分成功不会回滚其他账期。
        </p>
        <Selector
          options={leaseOptions}
          value={leaseId ? [leaseId] : []}
          onChange={(value) => {
            setLeaseId(value[0] ?? '');
            setResults([]);
          }}
          columns={1}
        />
        {results.length > 0 && (
          <div
            className={`${recordStyles.recordList} ${popupStyles.popupSection}`}
          >
            {results.map((result) => (
              <div className={recordStyles.recordRow} key={result.billId}>
                <strong>
                  {formatDate(
                    leaseBills.find((bill) => bill.id === result.billId)
                      ?.periodStart,
                  )}{' '}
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
          <Form
            key={leaseId}
            onFinish={submit}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={batch.isPending}
                disabled={batch.isPending}
              >
                提交批量读数
              </Button>
            }
          >
            {leaseBills.map((bill) => (
              <div className={popupStyles.popupSection} key={bill.id}>
                <strong>
                  {formatDate(bill.periodStart)} · {bill.name}
                </strong>
                <Form.Item name={`water-${bill.id}`} label="本期水表读数">
                  <Input type="number" inputMode="decimal" min={0} />
                </Form.Item>
                <Form.Item name={`power-${bill.id}`} label="本期电表读数">
                  <Input type="number" inputMode="decimal" min={0} />
                </Form.Item>
              </div>
            ))}
          </Form>
        )}
      </div>
    </Popup>
  );
}
