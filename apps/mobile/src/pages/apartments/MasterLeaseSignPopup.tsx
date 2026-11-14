import {
  Button,
  Collapse,
  Form,
  Input,
  Popup,
  Selector,
  Switch,
  Toast,
} from 'antd-mobile';
import { useEffect, useState } from 'react';
import {
  useLandlordsControllerList,
  useMasterLeasesControllerSign,
  type EscalationStepDto,
  type SignMasterLeaseDto,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { businessToday, getErrorMessage } from '../../lib/format';
import MasterLeaseEscalationFields from './MasterLeaseEscalationFields';

const rentCycles = [
  { label: '月付', value: 'MONTHLY' },
  { label: '季付', value: 'QUARTERLY' },
  { label: '年付', value: 'YEARLY' },
];
const billingModes = [
  { label: '按总表读数', value: 'METERED' },
  { label: '按房东账单', value: 'LANDLORD_BILL' },
];
const initialStatuses = [
  { label: '保存草稿', value: 'DRAFT' },
  { label: '签约并生效', value: 'ACTIVE' },
];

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
  const [isDelivered, setIsDelivered] = useState(false);
  const [contractStatus, setContractStatus] = useState<'DRAFT' | 'ACTIVE'>(
    'DRAFT',
  );
  const [utilityBillingMode, setUtilityBillingMode] = useState('LANDLORD_BILL');
  const [leaseStartDate, setLeaseStartDate] = useState('');
  const canStartImmediately =
    leaseStartDate !== '' && leaseStartDate <= businessToday();
  useEffect(() => {
    if (visible) {
      setEscalations([]);
      setIsDelivered(false);
      setContractStatus('DRAFT');
      setUtilityBillingMode('LANDLORD_BILL');
      setLeaseStartDate('');
    }
  }, [visible]);
  const landlords = useLandlordsControllerList(
    { pageSize: 1000 },
    { query: { enabled: canViewLandlords && visible } },
  );
  const landlordOptions = (landlords.data?.data.items ?? []).map(
    (landlord) => ({
      label: landlord.name,
      value: landlord.id,
    }),
  );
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
  const submit = (values: {
    landlordId: string[];
    startDate: string;
    endDate: string;
    rentCycle?: string[];
    rentAmount: string;
    paymentDay?: string;
    depositAmount?: string;
    utilityBillingMode?: string[];
    waterUnitPrice?: string;
    powerUnitPrice?: string;
    rentStartDate?: string;
    deliveryDate?: string;
  }) => {
    const rentCycle = values.rentCycle?.[0] ?? 'MONTHLY';
    const billingMode = values.utilityBillingMode?.[0] ?? 'LANDLORD_BILL';
    if (
      billingMode === 'METERED' &&
      (!Number(values.waterUnitPrice) || !Number(values.powerUnitPrice))
    ) {
      Toast.show({ icon: 'fail', content: '按总表读数时必须填写水价和电价' });
      return;
    }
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
      utilityBillingMode: billingMode as NonNullable<
        SignMasterLeaseDto['utilityBillingMode']
      >,
      ...(values.waterUnitPrice
        ? { waterUnitPrice: Number(values.waterUnitPrice) }
        : {}),
      ...(values.powerUnitPrice
        ? { powerUnitPrice: Number(values.powerUnitPrice) }
        : {}),
      ...(values.rentStartDate ? { rentStartDate: values.rentStartDate } : {}),
      ...(values.deliveryDate ? { deliveryDate: values.deliveryDate } : {}),
      ...(contractStatus === 'ACTIVE' ? { isDelivered } : {}),
      escalations,
      status: contractStatus,
    };
    sign.mutate({ data });
  };

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">签订拿房合同</h2>
        {!canViewLandlords ? (
          <p className="empty-hint">
            当前账号没有查看房东档案的权限，无法选择签约房东。
          </p>
        ) : (
          <Form
            onFinish={submit}
            onValuesChange={(changedValues: {
              startDate?: string;
              utilityBillingMode?: string[];
            }) => {
              if (Object.hasOwn(changedValues, 'startDate')) {
                const nextStartDate = changedValues.startDate ?? '';
                setLeaseStartDate(nextStartDate);
                if (!nextStartDate || nextStartDate > businessToday())
                  setContractStatus('DRAFT');
              }
              if (Object.hasOwn(changedValues, 'utilityBillingMode'))
                setUtilityBillingMode(
                  changedValues.utilityBillingMode?.[0] ?? 'LANDLORD_BILL',
                );
            }}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={sign.isPending}
                disabled={sign.isPending || landlords.isLoading}
              >
                {contractStatus === 'ACTIVE' ? '签约并生效' : '保存草稿'}
              </Button>
            }
          >
            <Form.Item
              name="landlordId"
              label="房东"
              rules={[{ required: true }]}
            >
              <Selector options={landlordOptions} columns={1} />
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
              <DateField />
            </Form.Item>
            <Form.Item
              name="rentAmount"
              label="每期租金"
              rules={[{ required: true }]}
            >
              <Input type="number" inputMode="decimal" min={1} />
            </Form.Item>
            <Collapse>
              <Collapse.Panel key="advanced" title="其他合同条款（选填）">
                <Form.Item
                  name="rentCycle"
                  label="租金周期"
                  initialValue={['MONTHLY']}
                  rules={[{ required: true }]}
                >
                  <Selector options={rentCycles} columns={3} />
                </Form.Item>
                <Form.Item
                  name="utilityBillingMode"
                  label="水电结算方式"
                  initialValue={['LANDLORD_BILL']}
                >
                  <Selector options={billingModes} columns={2} />
                </Form.Item>
                {utilityBillingMode === 'METERED' && (
                  <>
                    <Form.Item name="waterUnitPrice" label="总表水价（元/吨）">
                      <Input type="number" inputMode="decimal" min={0.01} />
                    </Form.Item>
                    <Form.Item name="powerUnitPrice" label="总表电价（元/度）">
                      <Input type="number" inputMode="decimal" min={0.01} />
                    </Form.Item>
                  </>
                )}
                <Form.Item name="paymentDay" label="每月付款日（1–31）">
                  <Input type="number" inputMode="numeric" min={1} max={31} />
                </Form.Item>
                <Form.Item name="depositAmount" label="付房东押金">
                  <Input type="number" inputMode="decimal" min={0} />
                </Form.Item>
                <Form.Item name="rentStartDate" label="起收租日期">
                  <DateField placeholder="默认从合同开始日期起收" />
                </Form.Item>
                <Form.Item name="deliveryDate" label="约定交付日期">
                  <DateField placeholder="可选" />
                </Form.Item>
                <MasterLeaseEscalationFields
                  value={escalations}
                  onChange={setEscalations}
                />
              </Collapse.Panel>
            </Collapse>
            <div className="popup-section">
              <p className="field-label">合同状态</p>
              <Selector
                className="mobile-selector"
                columns={2}
                value={[contractStatus]}
                options={
                  canStartImmediately
                    ? initialStatuses
                    : initialStatuses.filter((item) => item.value === 'DRAFT')
                }
                onChange={(values) => {
                  const status = values[0];
                  if (
                    status === 'DRAFT' ||
                    (status === 'ACTIVE' && canStartImmediately)
                  )
                    setContractStatus(status);
                }}
              />
              {leaseStartDate > businessToday() && (
                <p className="empty-hint">
                  合同生效日到达前先保存草稿，之后将自动激活。
                </p>
              )}
            </div>
            {contractStatus === 'ACTIVE' && (
              <div className="record-row">
                <span>签约时已完成交付</span>
                <Switch checked={isDelivered} onChange={setIsDelivered} />
              </div>
            )}
          </Form>
        )}
      </div>
    </Popup>
  );
}
