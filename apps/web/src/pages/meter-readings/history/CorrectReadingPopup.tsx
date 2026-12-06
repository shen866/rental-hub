import { TextArea, Input, Toast } from 'antd-mobile';
import { CheckOutline } from 'antd-mobile-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  useMeterReadingsControllerCorrect,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import Form from '../../../components/Form';
import type { PopupTransition } from '../../../hooks/usePopupTarget';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import MonthField from '../../../components/MonthField';
import { getErrorMessage } from '../../../lib/format';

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
  return (
    <ResponsivePopup
      {...transition}
      formLayout
      label={`更正${reading.meterType === 'WATER' ? '水表' : '电表'}读数`}
      onClose={correct.isPending ? undefined : onClose}
    >
      <Form
        initialValues={{ value: String(reading.value), month }}
        onFinish={submit}
        footer={
          <Form.Submit
            size="small"

            color="primary"
            loading={correct.isPending}
            disabled={correct.isPending}
          >
            <CheckOutline aria-hidden="true" />
            确认更正
          </Form.Submit>
        }
      >
        <div className="form-field-pair">
          <Form.Item label="抄表月份" name="month" rules={[{ required: true }]}>
            <MonthField label="选择抄表月份" />
          </Form.Item>
          <Form.Item label="表盘读数" name="value" rules={[{ required: true }]}>
            <Input className="field-input" type="number" min={0} step="any" />
          </Form.Item>
        </div>
        <Form.Item label="更正原因" name="reason" rules={[{ required: true }]}>
          <TextArea
            rows={3}
            showCount
            className="field-textarea"
            maxLength={200}
          />
        </Form.Item>
      </Form>
    </ResponsivePopup>
  );
}
