import {
  Button,
  Form,
  Input,
  Picker,
  Popup,
  Selector,
  Toast,
} from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  leasesControllerCreate,
  useTenantsControllerList,
} from '@rental-hub/api-client';
import type { CreateLeaseDtoRentCycle } from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';

interface LeaseForm {
  tenantId: string[];
  startDate: string;
  endDate: string;
  rentCycle: CreateLeaseDtoRentCycle[];
  paymentDay: string;
  rentAmount: string;
  managementFee: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  roomDepositAmount: string;
  keyDepositAmount: string;
}

/** 从指定空置房间直接创建租约。 */
export default function LeaseCreatePopup({
  roomId,
  visible,
  onClose,
}: {
  roomId: string;
  visible: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const tenants = useTenantsControllerList(
    { pageSize: 100 },
    { query: { enabled: visible } },
  );
  const mutation = useMutation({
    mutationFn: (data: Parameters<typeof leasesControllerCreate>[0]) =>
      leasesControllerCreate(data),
    onSuccess: async ({ data }) => {
      const lease =
        data as import('@rental-hub/api-client').LeaseDetailResponseDto;
      Toast.show({ icon: 'success', content: '签约成功，请查收首期账单' });
      onClose();
      await queryClient.invalidateQueries();
      void navigate(`/leases/${lease.id}`, { replace: true });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const options = (tenants.data?.data.items ?? []).map((tenant) => ({
    label: `${tenant.name} · ${tenant.phone}`,
    value: tenant.id,
  }));
  const submit = (values: LeaseForm) => {
    if (!values.tenantId?.[0]) {
      Toast.show('请选择租客');
      return;
    }
    void mutation.mutateAsync({
      roomId,
      tenantId: values.tenantId[0],
      startDate: values.startDate,
      endDate: values.endDate,
      rentCycle: values.rentCycle[0],
      paymentDay: Number(values.paymentDay),
      rentAmount: Number(values.rentAmount),
      managementFee: Number(values.managementFee || 0),
      waterUnitPrice: Number(values.waterUnitPrice),
      powerUnitPrice: Number(values.powerUnitPrice),
      roomDepositAmount: Number(values.roomDepositAmount || 0),
      keyDepositAmount: Number(values.keyDepositAmount || 0),
      autoRenew: true,
    });
  };

  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">立即签约</h2>
        <p className="popup-subtitle">创建待首款租约并生成首期账单</p>
        <Form
          initialValues={{
            startDate: today(),
            rentCycle: ['MONTHLY'],
            paymentDay: '1',
            managementFee: '0',
            waterUnitPrice: '4',
            powerUnitPrice: '1',
            roomDepositAmount: '0',
            keyDepositAmount: '0',
          }}
          onFinish={submit}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              确认签约
            </Button>
          }
        >
          <Form.Item
            name="tenantId"
            label="租客"
            rules={[{ required: true, message: '请选择租客' }]}
          >
            <Picker columns={[options]}>
              {(items) => (
                <Button block fill="outline" color="default">
                  {items[0]?.label ?? '请选择租客'}
                </Button>
              )}
            </Picker>
          </Form.Item>
          <Form.Item
            name="startDate"
            label="起租日期"
            rules={[{ required: true }]}
          >
            <DateField />
          </Form.Item>
          <Form.Item
            name="endDate"
            label="结束日期"
            rules={[{ required: true, message: '请选择结束日期' }]}
          >
            <DateField />
          </Form.Item>
          <Form.Item name="rentCycle" label="付款周期">
            <Selector
              className="mobile-selector"
              options={[
                { label: '月付', value: 'MONTHLY' },
                { label: '季付', value: 'QUARTERLY' },
                { label: '年付', value: 'YEARLY' },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label="每期租金"
            rules={[{ required: true }]}
          >
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          <Form.Item name="managementFee" label="管理费">
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          <Form.Item name="paymentDay" label="每月付款日">
            <Input type="number" min={1} max={31} />
          </Form.Item>
          <Form.Item name="waterUnitPrice" label="水费单价">
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          <Form.Item name="powerUnitPrice" label="电费单价">
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          <Form.Item name="roomDepositAmount" label="房租押金">
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          <Form.Item name="keyDepositAmount" label="钥匙押金">
            <Input type="number" inputMode="decimal" />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
