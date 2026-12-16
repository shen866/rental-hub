import { useAuth } from '../../../../../auth/AuthContext';
import Selector from '../../../../../components/Selector';
import LeaseTermOptions from '../../../../leases/LeaseTermOptions';
import { leaseEndDate, termRule } from '../../../../leases/lease-term';
import {
  toEscalationSteps,
  validateEscalations,
} from './master-lease-escalations';
import DetailPageLayout from '../../../../../components/DetailPageLayout/DetailPageLayout';
import { FileOutline } from 'antd-mobile-icons';
import { Input, Toast } from 'antd-mobile';
import {
  useMasterLeasesControllerSign,
  type SignMasterLeaseDto,
} from '@rental-hub/api-client';
import Form from '../../../../../components/Form';
import { amountRule } from '../../../../../lib/amount-rule';
import DateField from '../../../../../components/DateField';
import { getErrorMessage } from '../../../../../lib/format';
import MasterLeaseLandlordField from './MasterLeaseLandlordField';
import MasterLeaseEscalationFields, {
  type EscalationRow,
} from './MasterLeaseEscalationFields';

/** 录入拿房合同条款并提交签约，仅递增条款可选。 */
export default function MasterLeaseSignForm({
  apartmentId,
  continuing,
  onClose,
  onSuccess,
}: {
  apartmentId: string;
  continuing: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const { apartment } = useAuth();
  const [form] = Form.useForm();
  const startDate = Form.useWatch<string>('startDate', form);
  const sign = useMasterLeasesControllerSign({
    mutation: {
      onSuccess: async () => {
        await onSuccess();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  /** 转换合同表单并提交签约。 */
  const submit = (values: {
    escalations?: EscalationRow[];
    landlordId: string[];
    startDate: string;
    termMonths: string;
    takeover?: string[];
    rentAmount: string;
    paymentDay?: string;
    depositAmount?: string;
    rentStartDate?: string;
  }) => {
    if (sign.isPending) return;
    const data: SignMasterLeaseDto = {
      apartmentId,
      confirmTakeover: continuing || values.takeover?.[0] === 'YES',
      landlordId: values.landlordId[0],
      startDate: values.startDate,
      endDate: leaseEndDate(values.startDate, values.termMonths),
      rentCycle: 'MONTHLY',
      rentAmount: Number(values.rentAmount),
      ...(values.paymentDay ? { paymentDay: Number(values.paymentDay) } : {}),
      ...(values.depositAmount
        ? { depositAmount: Number(values.depositAmount) }
        : {}),
      ...(values.rentStartDate ? { rentStartDate: values.rentStartDate } : {}),
      escalations: toEscalationSteps(values.escalations),
    };
    sign.mutate({ data });
  };

  return (
    <DetailPageLayout
      desktopDrawer
      title="录入拿房合同"
      back={() => {
        if (!sign.isPending) onClose();
      }}
    >
      {apartment && (
        <p className="break-all supporting-text">
          {continuing ? '续签' : '拿房'} · {apartment.name} ·{' '}
          {apartment.address}
        </p>
      )}
      <Form
        className="card-frame bg-surface py-3"
        form={form}
        onFinish={submit}
        footer={
          <Form.Submit
            size="middle"
            block
            color="primary"

            loading={sign.isPending}
            disabled={sign.isPending}
          >
            <FileOutline aria-hidden="true" />
            录入合同
          </Form.Submit>
        }
      >
        <Form.Section
          title="房东与合同期限"
          note="合同开始日用于确定租期，实际接管情况请单独填写。"
        >
          <Form.Item
            name="landlordId"
            label="房东"
            rules={[{ required: true }]}
          >
            <MasterLeaseLandlordField />
          </Form.Item>
          <div className="form-field-pair">
            <Form.Item
              name="startDate"
              label="合同开始日期"
              rules={[{ required: true }]}
            >
              <DateField />
            </Form.Item>
            <Form.Item
              name="termMonths"
              label="租期（月）"
              rules={[{ required: true }, termRule(startDate)]}
            >
              <LeaseTermOptions startDate={startDate} />
            </Form.Item>
          </div>
          {continuing ? (
            <Form.Item label="实际接管">承接原合同，继续经营</Form.Item>
          ) : (
            <Form.Item
              name="takeover"
              label="实际接管"
              initialValue={['NO']}
              rules={[{ required: true }]}
            >
              <Selector
                className="field-selector"
                options={[
                  { label: '尚未接管', value: 'NO' },
                  { label: '已接管', value: 'YES' },
                ]}
              />
            </Form.Item>
          )}
        </Form.Section>
        <Form.Section
          title="租金与付款约定"
          note="起收租日期决定从哪天开始计租，付款日为每期约定的支付日期。"
        >
          <Form.Item
            name="rentAmount"
            label="每月租金"
            rules={[amountRule(1), { required: true }]}
          >
            <Input className="field-input" inputMode="decimal" />
          </Form.Item>
          <div className="form-field-pair">
            <Form.Item
              name="paymentDay"
              label="每月付款日（1–31）"
              rules={[{ required: true }]}
            >
              <Input
                className="field-input"
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
              />
            </Form.Item>
            <Form.Item
              name="depositAmount"
              label="付房东押金"
              rules={[amountRule(), { required: true }]}
            >
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
          </div>
          <Form.Item
            name="rentStartDate"
            label="起收租日期"
            rules={[{ required: true }]}
          >
            <DateField />
          </Form.Item>
          <Form.Item
            name="escalations"
            label="租金递增"
            rules={[
              {
                validator: validateEscalations,
              },
            ]}
          >
            <MasterLeaseEscalationFields />
          </Form.Item>
        </Form.Section>
      </Form>
    </DetailPageLayout>
  );
}
