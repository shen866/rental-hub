import { Button, Collapse, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useEffect, useState } from 'react';
import {
  useMasterLeasesControllerSign,
  type EscalationStepDto,
  type SignMasterLeaseDto,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage } from '../../lib/format';
import MasterLeaseLandlordField from './MasterLeaseLandlordField';
import MasterLeaseEscalationFields from './MasterLeaseEscalationFields';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

const rentCycles = [
  { label: '月付', value: 'MONTHLY' },
  { label: '季付', value: 'QUARTERLY' },
  { label: '年付', value: 'YEARLY' },
];
/** 录入拿房合同条款并提交签约，仅递增条款可选。 */
export default function MasterLeaseSignPopup({
  apartmentId,
  visible,
  onClose,
  onSuccess,
  canViewLandlords,
}: {
  apartmentId: string;
  visible: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  canViewLandlords: boolean;
}) {
  const [escalations, setEscalations] = useState<EscalationStepDto[]>([]);
  useEffect(() => {
    if (visible) {
      setEscalations([]);
    }
  }, [visible]);
  const sign = useMasterLeasesControllerSign({
    mutation: {
      onSuccess: async () => {
        await onSuccess();
        onClose();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  /** 转换合同表单并提交签约。 */
  const submit = (values: {
    landlordId: string[];
    startDate: string;
    endDate: string;
    rentCycle?: string[];
    rentAmount: string;
    paymentDay?: string;
    depositAmount?: string;
    rentStartDate?: string;
  }) => {
    const rentCycle = values.rentCycle?.[0] ?? 'MONTHLY';
    const data: SignMasterLeaseDto = {
      apartmentId,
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
      escalations,
    };
    sign.mutate({ data });
  };

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>录入拿房合同</h2>
        {!canViewLandlords ? (
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看房东档案的权限，无法选择签约房东。
          </p>
        ) : (
          <Form
            onFinish={submit}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={sign.isPending}
                disabled={sign.isPending}
              >
                录入合同
              </Button>
            }
          >
            <Form.Item
              name="landlordId"
              label="房东"
              rules={[{ required: true }]}
            >
              <MasterLeaseLandlordField />
            </Form.Item>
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
            <Form.Item
              name="rentAmount"
              label="每期租金"
              rules={[{ required: true }]}
            >
              <Input type="number" inputMode="decimal" min={1} />
            </Form.Item>
            <Form.Item
              name="rentCycle"
              label="租金周期"
              initialValue={['MONTHLY']}
              rules={[{ required: true }]}
            >
              <Selector options={rentCycles} columns={3} />
            </Form.Item>
            <Form.Item
              name="paymentDay"
              label="每月付款日（1–31）"
              rules={[{ required: true }]}
            >
              <Input type="number" inputMode="numeric" min={1} max={31} />
            </Form.Item>
            <Form.Item
              name="depositAmount"
              label="付房东押金"
              rules={[{ required: true }]}
            >
              <Input type="number" inputMode="decimal" min={0} />
            </Form.Item>
            <Form.Item
              name="rentStartDate"
              label="起收租日期"
              rules={[{ required: true }]}
            >
              <DateField />
            </Form.Item>
            <Collapse>
              <Collapse.Panel key="escalations" title="租金递增（选填）">
                <MasterLeaseEscalationFields
                  value={escalations}
                  onChange={setEscalations}
                />
              </Collapse.Panel>
            </Collapse>
          </Form>
        )}
      </div>
    </Popup>
  );
}
