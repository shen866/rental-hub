import {
  Button,
  Form,
  Input,
  Picker,
  Popup,
  Selector,
  Toast,
} from 'antd-mobile';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  leasesControllerCreate,
  useMasterLeasesControllerList,
  useTenantsControllerList,
  type MasterLease,
  type Room,
} from '@rental-hub/api-client';
import type { CreateLeaseDtoRentCycle } from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';

interface LeaseForm {
  tenantId: string[];
  startDate: string;
  endDate: string;
  rentCycle: CreateLeaseDtoRentCycle[];
  rentAmount: string;
  managementFee: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  roomDepositAmount: string;
  initialWaterReading: string;
  initialPowerReading: string;
}

/** 从指定空置房间直接创建租约；计费字段按公寓定价方式显示，与桌面端一致。 */
export default function LeaseCreatePopup({
  room,
  roomId,
  visible,
  onClose,
}: {
  room?: Room;
  roomId: string;
  visible: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [fees, setFees] = useState<{ name: string; amount: string }[]>([]);

  useEffect(() => {
    if (visible) setFees([]);
  }, [visible]);
  const tenants = useTenantsControllerList(
    { pageSize: 100 },
    { query: { enabled: visible } },
  );
  const masterLeases = useMasterLeasesControllerList(
    { pageSize: 1000 },
    { query: { enabled: visible } },
  );

  const pricingMode = room?.apartment?.pricingMode;
  const isManagementMode = pricingMode === 'MANAGEMENT_FEE';
  const masterLease = (masterLeases.data?.data.items ?? [])
    .filter((lease: MasterLease) => lease.apartmentId === room?.apartmentId)
    .sort((a, b) => {
      if (a.status === 'ACTIVE' && b.status !== 'ACTIVE') return -1;
      if (b.status === 'ACTIVE' && a.status !== 'ACTIVE') return 1;
      return b.createdAt.localeCompare(a.createdAt);
    })[0];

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
    const feeRows = fees.filter((fee) => fee.name.trim() || fee.amount);
    if (feeRows.some((fee) => !fee.name.trim() || !fee.amount)) {
      Toast.show('请填写完整的附加费名称和金额');
      return;
    }
    void mutation.mutateAsync({
      roomId,
      tenantId: values.tenantId[0],
      startDate: values.startDate,
      endDate: values.endDate,
      rentCycle: values.rentCycle[0],
      rentAmount: Number(values.rentAmount),
      ...(isManagementMode
        ? { managementFee: Number(values.managementFee || 0) }
        : {
            waterUnitPrice: Number(values.waterUnitPrice),
            powerUnitPrice: Number(values.powerUnitPrice),
          }),
      ...(values.roomDepositAmount
        ? { roomDepositAmount: Number(values.roomDepositAmount) }
        : {}),
      initialWaterReading: Number(values.initialWaterReading),
      initialPowerReading: Number(values.initialPowerReading),
      autoRenew: true,
      ...(feeRows.length
        ? {
            fees: feeRows.map((fee) => ({
              name: fee.name.trim(),
              amount: Number(fee.amount),
            })),
          }
        : {}),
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
        <p className="popup-subtitle">
          只需填写入住事实；押金留空按两个月租金自动计算。
        </p>
        <Form
          initialValues={{
            startDate: today(),
            rentCycle: ['MONTHLY'],
            managementFee: '0',
            waterUnitPrice: masterLease?.waterUnitPrice?.toString() ?? '',
            powerUnitPrice: masterLease?.powerUnitPrice?.toString() ?? '',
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
          <Form.Item
            name="roomDepositAmount"
            label="押金总额（留空按 2 个月租金）"
          >
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          <Form.Item
            name="initialWaterReading"
            label="入住当天水表底数（吨）"
            rules={[{ required: true, message: '请填写水表底数' }]}
          >
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          <Form.Item
            name="initialPowerReading"
            label="入住当天电表底数（度）"
            rules={[{ required: true, message: '请填写电表底数' }]}
          >
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          {isManagementMode ? (
            <Form.Item
              name="managementFee"
              label="每期管理费（元，可为 0）"
              extra="这套房水电按成本价收，收益通过管理费体现"
            >
              <Input type="number" inputMode="decimal" />
            </Form.Item>
          ) : (
            <>
              <Form.Item
                name="waterUnitPrice"
                label="水费单价（元/吨）"
                rules={[{ required: true, message: '请输入水费单价' }]}
                extra={
                  masterLease
                    ? `默认取拿房合同单价 ${masterLease.waterUnitPrice}`
                    : '请填写本租约水费单价'
                }
              >
                <Input type="number" inputMode="decimal" />
              </Form.Item>
              <Form.Item
                name="powerUnitPrice"
                label="电费单价（元/度）"
                rules={[{ required: true, message: '请输入电费单价' }]}
                extra={
                  masterLease
                    ? `默认取拿房合同单价 ${masterLease.powerUnitPrice}`
                    : '请填写本租约电费单价'
                }
              >
                <Input type="number" inputMode="decimal" />
              </Form.Item>
            </>
          )}
          <div style={{ marginTop: 16 }}>
            <div className="metric-label" style={{ marginBottom: 8 }}>
              其他固定费用（可选）
            </div>
            {fees.map((fee, index) => (
              <div
                key={index}
                style={{ display: 'flex', gap: 8, marginBottom: 8 }}
              >
                <Input
                  placeholder="名称，如宽带费"
                  value={fee.name}
                  onChange={(value) =>
                    setFees((prev) =>
                      prev.map((item, i) =>
                        i === index ? { ...item, name: value } : item,
                      ),
                    )
                  }
                />
                <Input
                  type="number"
                  inputMode="decimal"
                  placeholder="每期金额"
                  value={fee.amount}
                  onChange={(value) =>
                    setFees((prev) =>
                      prev.map((item, i) =>
                        i === index ? { ...item, amount: value } : item,
                      ),
                    )
                  }
                />
                <Button
                  size="mini"
                  color="danger"
                  fill="none"
                  onClick={() =>
                    setFees((prev) => prev.filter((_, i) => i !== index))
                  }
                >
                  删除
                </Button>
              </div>
            ))}
            <Button
              size="mini"
              fill="outline"
              onClick={() =>
                setFees((prev) => [...prev, { name: '', amount: '' }])
              }
            >
              添加固定费用
            </Button>
          </div>
        </Form>
      </div>
    </Popup>
  );
}
