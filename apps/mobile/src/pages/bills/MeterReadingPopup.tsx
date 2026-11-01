import { Button, Form, Input, Popup, SpinLoading, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  billsControllerApplyUtilityReading,
  useBillsControllerGetUtilityReadingContext,
} from '@rental-hub/api-client';
import type {
  BillDetailResponseDto,
  UtilityReadingContextDto,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';

interface Readings {
  currentWater: string;
  currentPower: string;
}

/** 在独立弹层录入待抄表账单的本期读数；上期读数从数据库回显，只读展示在表单上方。 */
export default function MeterReadingPopup({
  bill,
  visible,
  onClose,
  onChanged,
}: {
  bill: BillDetailResponseDto;
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const contextQuery = useBillsControllerGetUtilityReadingContext(bill.id, {
    query: { enabled: visible },
  });
  const context = contextQuery.data?.data as
    UtilityReadingContextDto | undefined;
  const mutation = useMutation({
    mutationFn: (values: Readings) =>
      billsControllerApplyUtilityReading(bill.id, {
        currentWater: Number(values.currentWater),
        currentPower: Number(values.currentPower),
      }),
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: '抄表完成，账单已更新' });
      onClose();
      onChanged();
      await queryClient.invalidateQueries({
        queryKey: ['/api/v1/staff/bills'],
      });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const submit = (values: Readings) => {
    if (
      (context?.previousWater != null &&
        Number(values.currentWater) < context.previousWater) ||
      (context?.previousPower != null &&
        Number(values.currentPower) < context.previousPower)
    ) {
      Toast.show('本期读数不能小于上期读数');
      return;
    }
    void mutation.mutateAsync(values);
  };
  const previousText = (value: number | null | undefined, unit: string) =>
    value == null ? '暂无记录' : `${value} ${unit}`;

  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyStyle={{ borderTopLeftRadius: 20, borderTopRightRadius: 20 }}
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">录入水电读数</h2>
        <p className="popup-subtitle">{bill.name ?? bill.ref}</p>
        <div className="popup-section">
          {contextQuery.isLoading ? (
            <SpinLoading />
          ) : contextQuery.isError ? (
            <p className="popup-subtitle" style={{ margin: 0 }}>
              上期读数加载失败：{getErrorMessage(contextQuery.error)}
            </p>
          ) : (
            <p className="popup-subtitle" style={{ margin: 0 }}>
              上期水表（{context?.previousMonth}）：
              {previousText(context?.previousWater, '吨')}
              <br />
              上期电表（{context?.previousMonth}）：
              {previousText(context?.previousPower, '度')}
            </p>
          )}
        </div>
        <Form
          onFinish={submit}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              确认抄表
            </Button>
          }
        >
          <Form.Item
            name="currentWater"
            label="本期水表读数"
            rules={[{ required: true }]}
          >
            <Input type="number" inputMode="decimal" placeholder="吨" />
          </Form.Item>
          <Form.Item
            name="currentPower"
            label="本期电表读数"
            rules={[{ required: true }]}
          >
            <Input type="number" inputMode="decimal" placeholder="度" />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
