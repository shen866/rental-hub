import ActionButton from '../../components/ActionButton';
import { EditSOutline } from 'antd-mobile-icons';
import { Form, Popup } from 'antd-mobile';
import type {
  CorrectMeterReadingDto,
  MeterReadingResponseDto,
} from '@rental-hub/api-client';
import { Input } from '../../components/FieldControls';
import styles from '../../styles/popup.module.css';

/** 输入更正后的月份、读数和留痕原因。 */
export default function MasterMeterCorrectionForm({
  reading,
  pending,
  onClose,
  onSubmit,
}: {
  reading: MeterReadingResponseDto;
  pending: boolean;
  onClose: () => void;
  onSubmit: (data: CorrectMeterReadingDto) => void;
}) {
  return (
    <Popup
      visible
      onClose={onClose}
      onMaskClick={pending ? undefined : onClose}
      showCloseButton={!pending}
      bodyClassName={styles.bottomSheetBody}
    >
      <div className={styles.formPopup}>
        <h2>更正总表读数</h2>
        <Form
          initialValues={{
            month: reading.month.slice(0, 7),
            value: String(reading.value),
          }}
          onFinish={(values: {
            month: string;
            value: string;
            reason: string;
          }) =>
            onSubmit({
              month: values.month,
              value: Number(values.value),
              reason: values.reason.trim(),
            })
          }
          footer={
            <ActionButton
              icon={<EditSOutline />}
              block
              color="primary"
              type="submit"
              loading={pending}
              disabled={pending}
            >
              提交更正
            </ActionButton>
          }
        >
          <Form.Item name="month" label="归属月" rules={[{ required: true }]}>
            <Input type="month" />
          </Form.Item>
          <Form.Item name="value" label="表盘读数" rules={[{ required: true }]}>
            <Input type="number" min={0} step={0.01} />
          </Form.Item>
          <Form.Item
            name="reason"
            label="更正原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input maxLength={200} />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
