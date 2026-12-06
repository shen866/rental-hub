import DetailPageLayout from '../../../../../components/DetailPageLayout/DetailPageLayout';
import { FileOutline } from 'antd-mobile-icons';
import { Input, Selector, Toast } from 'antd-mobile';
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

const rentCycles = [
  { label: '月付', value: 'MONTHLY' },
  { label: '季付', value: 'QUARTERLY' },
  { label: '年付', value: 'YEARLY' },
];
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
    endDate: string;
    takeover?: string[];
    rentCycle?: string[];
    rentAmount: string;
    paymentDay?: string;
    depositAmount?: string;
    rentStartDate?: string;
  }) => {
    if (sign.isPending) return;
    const rentCycle = values.rentCycle?.[0] ?? 'MONTHLY';
    const data: SignMasterLeaseDto = {
      apartmentId,
      confirmTakeover: continuing || values.takeover?.[0] === 'YES',
      landlordId: values.landlordId[0],
      startDate: values.startDate,
      endDate: values.endDate,
      rentCycle: rentCycle as SignMasterLeaseDto['rentCycle'],
      rentAmount: Number(values.rentAmount),
      ...(values.paymentDay ? { paymentDay: Number(values.paymentDay) } : {}),
      ...(values.depositAmount
        ? { depositAmount: Number(values.depositAmount) }
        : {}),
      ...(values.rentStartDate ? { rentStartDate: values.rentStartDate } : {}),
      escalations: (values.escalations ?? []).map((row) => ({
        startCycle: Number(row.cycle),
        type: row.type,
        value:
          row.type === 'RATE' ? Number(row.amount) / 100 : Number(row.amount),
      })),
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
      <Form
        className="card-frame bg-surface py-3"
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
        <Form.Section title="房东与合同期限">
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
              name="endDate"
              label="合同结束日期"
              rules={[{ required: true }]}
            >
              <DateField maxDate="9999-12-31" />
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
        <Form.Section title="租金与付款约定">
          <Form.Item
            name="rentAmount"
            label="每期租金"
            rules={[amountRule(1), { required: true }]}
          >
            <Input className="field-input" inputMode="decimal" />
          </Form.Item>
          <Form.Item
            name="rentCycle"
            label="租金周期"
            initialValue={['MONTHLY']}
            rules={[{ required: true }]}
          >
            <Selector
              className="field-selector"
              options={rentCycles}
              columns={3}
            />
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
                /** 报告首个未填完整的递增档位。 */
                validator(_, rows: EscalationRow[] = []) {
                  for (const [index, row] of rows.entries()) {
                    if (
                      !Number.isSafeInteger(Number(row.cycle)) ||
                      Number(row.cycle) < 1
                    )
                      return Promise.reject(
                        new Error(`档位 ${index + 1} 的起始期数须为正整数`),
                      );
                    if (
                      !/^\d+(?:\.\d+)?$/.test(row.amount) ||
                      !Number.isFinite(Number(row.amount))
                    )
                      return Promise.reject(
                        new Error(
                          `请为档位 ${index + 1} 填写有效的非负递增数值`,
                        ),
                      );
                  }
                  return Promise.resolve();
                },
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
