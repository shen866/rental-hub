import { TextArea, Input, Button, Form, Popup, Toast } from 'antd-mobile';
import { CheckOutline } from 'antd-mobile-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  useMeterReadingsControllerCorrect,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import usePopupVisible from '../../../hooks/usePopupVisible';
import type { PopupTransition } from '../../../hooks/usePopupTarget';
import SheetFormLayout from '../../../components/SheetFormLayout/SheetFormLayout';
import SheetForm from '../../../components/SheetForm';
import { getErrorMessage } from '../../../lib/format';
import fieldStyles from '../../../styles/fields.module.css';
import styles from '../../../styles/popup.module.css';

/** 只提交有变化的月份与读数，更正原因随变更一并记录。 */
export default function CorrectReadingPopup({
  reading,
  transition,
  onClose,
}: {
  reading: MeterReadingResponseDto;
  transition: PopupTransition;
  onClose: () => void;
}) {
  const cache = useQueryClient();
  const popupVisible = usePopupVisible(transition.visible);
  const correct = useMeterReadingsControllerCorrect({
    mutation: {
      onSuccess: async () => {
        Toast.show('抄表读数已更正');
        onClose();
        await cache.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const month = reading.month.slice(0, 7);
  /** 校验新读数、月份与更正原因，只提交实际变化的字段。 */
  function submit(values: { value: string; month: string; reason: string }) {
    if (correct.isPending) return;
    const value = Number(values.value);
    const reason = values.reason.trim();
    if (
      !reason ||
      !Number.isFinite(value) ||
      value < 0 ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(values.month)
    ) {
      Toast.show('请检查月份、读数和更正原因');
      return;
    }
    if (value === reading.value && values.month === month) {
      Toast.show('请修改读数或月份');
      return;
    }
    correct.mutate({
      id: reading.id,
      data: {
        value: value === reading.value ? undefined : value,
        month: values.month === month ? undefined : values.month,
        reason,
      },
    });
  }
  const close = () => {
    if (!correct.isPending) onClose();
  };
  return (
    <Popup
      visible={popupVisible}
      afterClose={transition.afterClose}
      onMaskClick={close}
      onClose={close}
      bodyClassName={styles.bottomSheetBody}
    >
      <SheetFormLayout
        title={<>更正{reading.meterType === 'WATER' ? '水表' : '电表'}读数</>}
        onClose={!correct.isPending ? close : undefined}
      >
        <SheetForm
          initialValues={{ value: String(reading.value), month }}
          onFinish={submit}
          submitAction={
            <Button
              size="small"
              type="submit"
              color="primary"
              loading={correct.isPending}
              disabled={correct.isPending}
            >
              <CheckOutline aria-hidden="true" />
              确认更正
            </Button>
          }
        >
          <Form.Item label="抄表月份" name="month" rules={[{ required: true }]}>
            <Input className={fieldStyles.fieldInput} type="month" />
          </Form.Item>
          <Form.Item label="表盘读数" name="value" rules={[{ required: true }]}>
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              min={0}
              step="any"
            />
          </Form.Item>
          <Form.Item
            label="更正原因"
            name="reason"
            rules={[{ required: true }]}
          >
            <TextArea
              rows={3}
              showCount
              className={fieldStyles.fieldTextarea}
              maxLength={200}
            />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
