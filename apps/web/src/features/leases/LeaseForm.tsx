import { Button, Form, Input, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeasesControllerCreate,
  type CreateLeaseDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import {
  nonNegativeNumber,
  positiveNumber,
  required,
  selectorValueProps,
} from '../../lib/validation';
import TenantForm from './TenantForm';
import './leases.css';

function createInitialDraft(initialRoomId = '') {
  return {
    roomId: initialRoomId,
    tenantId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    rentAmount: null as number | null,
    roomDepositAmount: null as number | null,
    keyDepositAmount: null as number | null,
    waterUnitPrice: 4.8,
    powerUnitPrice: 0.88,
    initialWaterReading: null as number | null,
    initialPowerReading: null as number | null,
    rentCycle: 'MONTHLY' as CreateLeaseDto['rentCycle'],
    status: 'DRAFT' as NonNullable<CreateLeaseDto['status']>,
  };
}

type LeaseDraft = ReturnType<typeof createInitialDraft>;

function toCreateLeaseDto(draft: LeaseDraft): CreateLeaseDto {
  return {
    roomId: draft.roomId,
    tenantId: draft.tenantId,
    startDate: draft.startDate,
    endDate: draft.endDate,
    rentCycle: draft.rentCycle,
    rentAmount: draft.rentAmount ?? 0,
    roomDepositAmount: draft.roomDepositAmount ?? undefined,
    keyDepositAmount: draft.keyDepositAmount ?? undefined,
    waterUnitPrice: draft.waterUnitPrice,
    powerUnitPrice: draft.powerUnitPrice,
    initialWaterReading:
      draft.status === 'ACTIVE'
        ? (draft.initialWaterReading ?? undefined)
        : undefined,
    initialPowerReading:
      draft.status === 'ACTIVE'
        ? (draft.initialPowerReading ?? undefined)
        : undefined,
    status: draft.status,
  };
}

import { PERMISSIONS, usePermission } from '../../auth/permissions';

export default function LeaseForm({
  open,
  initialRoomId = '',
  onClose,
  onSaved,
}: {
  open: boolean;
  initialRoomId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { vacantRooms, tenants, optionsError, retry } = useRentalData();
  const [form] = Form.useForm<LeaseDraft>();
  const [tenantOpen, setTenantOpen] = useState(false);
  const status = Form.useWatch('status', form);
  const create = useLeasesControllerCreate({
    mutation: {
      onSuccess(_response, variables) {
        Toast.show(
          variables.data.status === 'ACTIVE' ? '租约已生效' : '租约草稿已创建',
        );
        form.resetFields();
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const handleSubmit = (draft: LeaseDraft) => {
    create.mutate({ data: toCreateLeaseDto(draft) });
  };

  const can = usePermission();
  if (!can(PERMISSIONS.leaseManage)) return null;
  return (
    <>
      <FormSheet
        open={open}
        form={form}
        title="选择房间与租客"
        subtitle="新建租约"
        submitText={status === 'ACTIVE' ? '创建并生效' : '保存租约草稿'}
        loading={create.isPending}
        onClose={onClose}
      >
        <ListState error={optionsError} onRetry={() => void retry()} />
        <Form
          form={form}
          layout="vertical"
          initialValues={createInitialDraft(initialRoomId)}
          onFinish={handleSubmit}
        >
          <Form.Item
            name="roomId"
            label="空置房间"
            rules={[required('请选择空置房间')]}
            {...selectorValueProps}
          >
            <Selector
              className="soft-selector"
              options={vacantRooms.map((room) => ({
                value: room.id,
                label: `${room.apartmentName} · ${room.roomNo}`,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="tenantId"
            label="租客"
            rules={[required('请选择租客')]}
            {...selectorValueProps}
          >
            <Selector
              className="soft-selector"
              options={tenants.map((tenant) => ({
                value: tenant.id,
                label: `${tenant.name} · ${tenant.phone}`,
              }))}
            />
          </Form.Item>
          <Button
            className="lease-form-inline-action"
            fill="none"
            color="primary"
            size="small"
            onClick={() => setTenantOpen(true)}
          >
            + 新建租客
          </Button>
          <div className="form-two">
            <Form.Item
              name="startDate"
              label="起租日期"
              rules={[required('请选择起租日期')]}
            >
              <Input type="date" />
            </Form.Item>
            <Form.Item
              name="endDate"
              label="到期日期"
              dependencies={['startDate']}
              rules={[
                required('请选择到期日期'),
                ({ getFieldValue }) => ({
                  validator(_rule, value: string) {
                    return value > getFieldValue('startDate')
                      ? Promise.resolve()
                      : Promise.reject(new Error('到期日期必须晚于起租日期'));
                  },
                }),
              ]}
            >
              <Input type="date" />
            </Form.Item>
          </div>
          <Form.Item
            name="rentCycle"
            label="租金周期"
            rules={[required('请选择租金周期')]}
            {...selectorValueProps}
          >
            <Selector
              className="soft-selector"
              options={[
                { value: 'MONTHLY', label: '月付' },
                { value: 'QUARTERLY', label: '季付' },
                { value: 'YEARLY', label: '年付' },
              ]}
            />
          </Form.Item>
          <div className="form-two">
            <Form.Item
              name="rentAmount"
              label="每期租金"
              rules={[
                required('请输入每期租金'),
                positiveNumber('租金须大于 0'),
              ]}
            >
              <NumberInput ariaLabel="每期租金" />
            </Form.Item>
            <Form.Item
              name="roomDepositAmount"
              label="房租押金"
              rules={[nonNegativeNumber('押金不能小于 0')]}
            >
              <NumberInput ariaLabel="房租押金" />
            </Form.Item>
          </div>
          <Form.Item
            name="keyDepositAmount"
            label="钥匙押金"
            rules={[nonNegativeNumber('押金不能小于 0')]}
          >
            <NumberInput ariaLabel="钥匙押金" />
          </Form.Item>
          <div className="form-two">
            <Form.Item
              name="waterUnitPrice"
              label="水费单价"
              rules={[
                required('请输入水费单价'),
                positiveNumber('水费单价须大于 0'),
              ]}
            >
              <NumberInput ariaLabel="水费单价" step={0.01} />
            </Form.Item>
            <Form.Item
              name="powerUnitPrice"
              label="电费单价"
              rules={[
                required('请输入电费单价'),
                positiveNumber('电费单价须大于 0'),
              ]}
            >
              <NumberInput ariaLabel="电费单价" step={0.01} />
            </Form.Item>
          </div>
          <Form.Item
            name="status"
            label="初始状态"
            rules={[required('请选择初始状态')]}
            {...selectorValueProps}
          >
            <Selector
              className="soft-selector"
              options={[
                { value: 'DRAFT', label: '草稿，稍后激活' },
                { value: 'ACTIVE', label: '直接生效' },
              ]}
            />
          </Form.Item>
          {status === 'ACTIVE' && (
            <div className="form-two">
              <Form.Item
                name="initialWaterReading"
                label="初始水表读数"
                rules={[
                  required('请输入初始水表读数'),
                  nonNegativeNumber('读数不能小于 0'),
                ]}
              >
                <NumberInput ariaLabel="初始水表读数" />
              </Form.Item>
              <Form.Item
                name="initialPowerReading"
                label="初始电表读数"
                rules={[
                  required('请输入初始电表读数'),
                  nonNegativeNumber('读数不能小于 0'),
                ]}
              >
                <NumberInput ariaLabel="初始电表读数" />
              </Form.Item>
            </div>
          )}
        </Form>
      </FormSheet>
      <TenantForm
        open={tenantOpen}
        onClose={() => setTenantOpen(false)}
        onCreated={(tenant) => form.setFieldValue('tenantId', tenant.id)}
      />
    </>
  );
}
