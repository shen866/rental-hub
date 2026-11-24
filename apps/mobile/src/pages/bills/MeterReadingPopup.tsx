import ActionButton from '../../components/ActionButton';
import { RedoOutline, CheckOutline } from 'antd-mobile-icons';
import { billName } from '@rental-hub/api-client';
import { Form, Popup, SpinLoading, Toast } from 'antd-mobile';
import { invalidateBillQueries } from './invalidate-bill-queries';
import { Input } from '../../components/FieldControls';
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
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

interface Readings {
  currentReading: string;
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
        currentReading: Number(values.currentReading),
      }),
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: '抄表完成，账单已更新' });
      onClose();
      onChanged();
      await invalidateBillQueries(queryClient);
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const submit = (values: Readings) => {
    if (!context) {
      Toast.show('上期读数尚未加载完成，请重试');
      return;
    }
    if (
      context.previousReading != null &&
      Number(values.currentReading) < context.previousReading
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
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>录入水电读数</h2>
        <p className={popupStyles.popupSubtitle}>{billName(bill)}</p>
        <div className={popupStyles.popupSection}>
          {contextQuery.isLoading ? (
            <SpinLoading />
          ) : contextQuery.isError ? (
            <div className={layoutStyles.inlineActions}>
              <p
                className={`${popupStyles.popupSubtitle} ${popupStyles.popupSubtitleFlat}`}
              >
                上期读数加载失败：{getErrorMessage(contextQuery.error)}
              </p>
              <ActionButton
                icon={<RedoOutline />}
                color="primary"
                fill="outline"
                loading={contextQuery.isFetching}
                onClick={() => void contextQuery.refetch()}
              >
                重新加载
              </ActionButton>
            </div>
          ) : (
            <p
              className={`${popupStyles.popupSubtitle} ${popupStyles.popupSubtitleFlat}`}
            >
              上期{context?.meterType === 'WATER' ? '水表' : '电表'}（
              {context?.previousMonth}）：
              {previousText(
                context?.previousReading,
                context?.meterType === 'WATER' ? '吨' : '度',
              )}
            </p>
          )}
        </div>
        <Form
          onFinish={submit}
          footer={
            <ActionButton
              icon={<CheckOutline />}
              block
              color="primary"
              type="submit"
              disabled={
                mutation.isPending ||
                contextQuery.isLoading ||
                contextQuery.isError
              }
              loading={mutation.isPending}
            >
              确认抄表
            </ActionButton>
          }
        >
          <Form.Item
            name="currentReading"
            label={`本期${context?.meterType === 'WATER' ? '水表' : '电表'}读数`}
            rules={[{ required: true }]}
          >
            <Input type="number" inputMode="decimal" min={0} />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
