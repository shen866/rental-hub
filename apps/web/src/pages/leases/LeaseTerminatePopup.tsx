import { SendOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import { Selector, Button, Form, NoticeBar, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useLeasesControllerScheduleCheckout } from '@rental-hub/api-client';
import type {
  LeaseDetailResponseDto,
  LeaseCheckoutPlanDtoTerminationReason,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import DescriptionList from '../../components/DescriptionList';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';
import { leaseLiabilityEndDate } from './lease';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

interface TerminateForm {
  terminateDate: string;
  terminationReason: LeaseCheckoutPlanDtoTerminationReason[];
}

/** 记录约定退租日和发起方式，供现场结算使用。 */
export default function LeaseTerminatePopup({
  lease,
  visible,
  onClose,
}: {
  lease: LeaseDetailResponseDto;
  visible: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form] = Form.useForm<TerminateForm>();
  const terminateDate = Form.useWatch('terminateDate', form);
  const reason = Form.useWatch('terminationReason', form) as
    string[] | undefined;
  const liabilityEndDate = leaseLiabilityEndDate(lease);
  const early = Boolean(
    liabilityEndDate &&
    dayjs(terminateDate || today()).isBefore(dayjs(liabilityEndDate), 'day'),
  );
  const compensation =
    early && reason?.[0] === 'LANDLORD' ? lease.depositAmount : 0;

  const mutation = useLeasesControllerScheduleCheckout({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '退租已发起' });
        onClose();
        await queryClient.invalidateQueries();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title="发起退租" onClose={onClose}>
        <p className={popupStyles.popupSubtitle}>
          登记约定退租日，届时在租约详情办理验收和结算。期间正常出账。
        </p>
        <DescriptionList
          items={[
            { label: '原始签约到期日', value: lease.signedEndDate ?? '未记录' },
            { label: '责任判断到期日', value: liabilityEndDate ?? '不定期' },
          ]}
        />
        {compensation > 0 && (
          <NoticeBar
            color="alert"
            content={`经营方提前解约：另赔偿租客 ${compensation} 元，应退押金单独结算。`}
          />
        )}
        {!early && (
          <NoticeBar content="已达到约定期限，本次不自动产生提前解约赔偿；押金按结算退还。" />
        )}
        <SheetForm
          form={form}
          initialValues={{
            terminateDate: today(),
            terminationReason: ['MUTUAL'],
          }}
          onFinish={(values: TerminateForm) =>
            mutation.mutate({
              id: lease.id,
              data: {
                terminateDate: values.terminateDate,
                terminationReason: values.terminationReason?.[0],
              },
            })
          }
          submitAction={
            <Button
              size="small"
              color="danger"
              type="submit"
              loading={mutation.isPending}
            >
              <SendOutline aria-hidden="true" />
              确认发起退租
            </Button>
          }
        >
          <Form.Item
            name="terminateDate"
            label="约定退租日"
            rules={[{ required: true }]}
          >
            <DateField />
          </Form.Item>
          <Form.Item
            name="terminationReason"
            label="退租发起方式"
            rules={[{ required: early, message: '提前退租请选择退租发起方式' }]}
          >
            <Selector
              className={fieldStyles.fieldSelector}
              options={[
                { label: '双方协商', value: 'MUTUAL' },
                { label: '租客提出', value: 'TENANT' },
                { label: '经营方提出', value: 'LANDLORD' },
              ]}
            />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
