import ActionButton from '../../components/ActionButton';
import { SendOutline } from 'antd-mobile-icons';
import { leaseLiabilityEndDate } from '../../lib/lease';
import dayjs from 'dayjs';
import DescriptionList from '../../components/DescriptionList';
import { Form, NoticeBar, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { leasesControllerTerminate } from '@rental-hub/api-client';
import type {
  LeaseDetailResponseDto,
  TerminateLeaseDtoTerminationReason,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';
import popupStyles from '../../styles/popup.module.css';

interface TerminateForm {
  terminateDate: string;
  terminationReason: TerminateLeaseDtoTerminationReason[];
  inspectionNote?: string;
}

/** 发起退租并生成待验收任务，不跳过结算流程。 */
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

  const mutation = useMutation({
    mutationFn: (values: TerminateForm) =>
      leasesControllerTerminate(lease.id, {
        initiateOnly: true,
        terminateDate: values.terminateDate,
        terminationReason: values.terminationReason[0],
        inspectionNote: values.inspectionNote,
      }),
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: '退租已发起，请继续验收结算' });
      onClose();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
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
        <h2 className={popupStyles.popupTitle}>发起退租</h2>
        <p className={popupStyles.popupSubtitle}>
          提交后合同进入待退房，需在验收结算后完成退租。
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
        <Form
          form={form}
          initialValues={{
            terminateDate: today(),
            terminationReason: ['MUTUAL'],
          }}
          onFinish={(values: TerminateForm) =>
            void mutation.mutateAsync(values)
          }
          footer={
            <ActionButton
              icon={<SendOutline />}
              block
              color="danger"
              type="submit"
              loading={mutation.isPending}
            >
              确认发起退租
            </ActionButton>
          }
        >
          <Form.Item name="terminateDate" label="退租日期">
            <DateField />
          </Form.Item>
          <Form.Item name="terminationReason" label="退租方式">
            <Selector
              options={[
                { label: '双方协商', value: 'MUTUAL' },
                { label: '租客提出', value: 'TENANT' },
                { label: '经营方提出', value: 'LANDLORD' },
              ]}
            />
          </Form.Item>
          <Form.Item name="inspectionNote" label="验收说明">
            <Input placeholder="可选" />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
