import { RedoOutline, CheckOutline } from 'antd-mobile-icons';
import { Input, Button, Form, SpinLoading, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  billName,
  billsControllerApplyUtilityReading,
  invalidateBillQueries,
  useBillsControllerGetUtilityReadingContext,
} from '@rental-hub/api-client';
import type {
  BillDetailResponseDto,
  UtilityReadingContextDto,
} from '@rental-hub/api-client';
import SheetForm from '../../../components/SheetForm';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import { getErrorMessage } from '../../../lib/format';
import readingStyles from './MeterReadingPopup.module.css';
import fieldStyles from '../../../styles/fields.module.css';
import layoutStyles from '../../../styles/layout.module.css';
import popupStyles from '../../../styles/popup.module.css';

interface Readings {
  currentReading: string;
}

/** 在独立弹层录入待抄表账单的本期读数；上期读数从数据库回显，只读展示在表单上方。 */
export default function MeterReadingPopup({
  bill,
  visible,
  onClose,
}: {
  bill: BillDetailResponseDto;
  visible: boolean;
  onClose: () => void;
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
      Toast.show({ icon: 'success', content: '抄表完成，水电费用已出账' });
      onClose();
      await invalidateBillQueries(queryClient, 'meter-reading');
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
    mutation.mutate(values);
  };
  const previousText = (value: number | null | undefined, unit: string) =>
    value == null ? '暂无记录' : `${value} ${unit}`;

  return (
    <ResponsivePopup
      formLayout
      visible={visible}
      label="录入水电读数"
      onClose={mutation.isPending ? undefined : onClose}
    >
      <p className={popupStyles.popupSubtitle}>{billName(bill)}</p>
      <div className={popupStyles.popupSection}>
        {contextQuery.isLoading ? (
          <SpinLoading />
        ) : contextQuery.isError ? (
          <div className={layoutStyles.inlineActions}>
            <p
              className={`${popupStyles.popupSubtitle} ${readingStyles.popupSubtitleFlat}`}
            >
              上期读数加载失败：{getErrorMessage(contextQuery.error)}
            </p>
            <Button
              size="small"
              color="primary"
              fill="outline"
              loading={contextQuery.isFetching}
              onClick={() => void contextQuery.refetch()}
            >
              <RedoOutline aria-hidden="true" />
              重新加载
            </Button>
          </div>
        ) : (
          <p
            className={`${popupStyles.popupSubtitle} ${readingStyles.popupSubtitleFlat}`}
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
      <SheetForm
        onFinish={submit}
        submitAction={
          <Button
            size="small"
            color="primary"
            type="submit"
            disabled={
              mutation.isPending ||
              contextQuery.isLoading ||
              contextQuery.isError
            }
            loading={mutation.isPending}
          >
            <CheckOutline aria-hidden="true" />
            确认抄表
          </Button>
        }
      >
        <Form.Item
          name="currentReading"
          label={`本期${context?.meterType === 'WATER' ? '水表' : '电表'}读数`}
          rules={[{ required: true }]}
        >
          <Input
            className={fieldStyles.fieldInput}
            type="number"
            inputMode="decimal"
            min={0}
          />
        </Form.Item>
      </SheetForm>
    </ResponsivePopup>
  );
}
