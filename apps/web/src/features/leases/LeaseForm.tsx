import { Button, Form, Input, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeasesControllerCreate,
  type CreateLeaseDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import TenantForm from './TenantForm';
import './leases.css';

/** 创建包含安全默认值的空白签约表单。 */
function createInitialDraft() {
  return {
    roomId: '',
    tenantId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    rentAmount: '',
    roomDepositAmount: '',
    keyDepositAmount: '',
    waterUnitPrice: '4.8',
    powerUnitPrice: '0.88',
    initialWaterReading: '',
    initialPowerReading: '',
    rentCycle: 'MONTHLY' as CreateLeaseDto['rentCycle'],
    status: 'DRAFT' as NonNullable<CreateLeaseDto['status']>,
  };
}

type LeaseDraft = ReturnType<typeof createInitialDraft>;

const optionalNumber = (value: string) =>
  value.trim() === '' ? undefined : Number(value);

/** 将表单字符串转换为创建租约 DTO，保留后端押金默认值。 */
function toCreateLeaseDto(draft: LeaseDraft): CreateLeaseDto {
  return {
    roomId: draft.roomId,
    tenantId: draft.tenantId,
    startDate: draft.startDate,
    endDate: draft.endDate,
    rentCycle: draft.rentCycle,
    rentAmount: Number(draft.rentAmount),
    roomDepositAmount: optionalNumber(draft.roomDepositAmount),
    keyDepositAmount: optionalNumber(draft.keyDepositAmount),
    waterUnitPrice: Number(draft.waterUnitPrice),
    powerUnitPrice: Number(draft.powerUnitPrice),
    initialWaterReading:
      draft.status === 'ACTIVE'
        ? optionalNumber(draft.initialWaterReading)
        : undefined,
    initialPowerReading:
      draft.status === 'ACTIVE'
        ? optionalNumber(draft.initialPowerReading)
        : undefined,
    status: draft.status,
  };
}

/** 收集签约信息，支持内嵌建档以及草稿或直接生效两种创建方式。 */
export default function LeaseForm({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { vacantRooms, tenants } = useRentalData();
  const [draft, setDraft] = useState<LeaseDraft>(createInitialDraft);
  const [tenantOpen, setTenantOpen] = useState(false);
  const create = useLeasesControllerCreate({
    mutation: {
      onSuccess(_response, variables) {
        Toast.show(
          variables.data.status === 'ACTIVE' ? '租约已生效' : '租约草稿已创建',
        );
        setDraft(createInitialDraft());
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const update = <Key extends keyof LeaseDraft>(
    key: Key,
    value: LeaseDraft[Key],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  /** 校验必填项和金额读数，再提交草稿或直接生效的租约。 */
  const handleSubmit = () => {
    const positiveValues = [
      draft.rentAmount,
      draft.waterUnitPrice,
      draft.powerUnitPrice,
    ].map(Number);
    const readings = [draft.initialWaterReading, draft.initialPowerReading];
    if (
      !draft.roomId ||
      !draft.tenantId ||
      !draft.startDate ||
      !draft.endDate ||
      positiveValues.some((value) => !Number.isFinite(value) || value <= 0)
    ) {
      Toast.show('请完整填写房间、租客、租期、租金和水电单价');
      return;
    }
    if (
      draft.status === 'ACTIVE' &&
      readings.some(
        (value) =>
          value.trim() === '' ||
          !Number.isFinite(Number(value)) ||
          Number(value) < 0,
      )
    ) {
      Toast.show('直接生效时请填写有效的初始水电读数');
      return;
    }
    create.mutate({ data: toCreateLeaseDto(draft) });
  };

  return (
    <>
      <FormSheet
        open={open}
        title="选择房间与租客"
        subtitle="新建租约"
        submitText={draft.status === 'ACTIVE' ? '创建并生效' : '保存租约草稿'}
        loading={create.isPending}
        onClose={onClose}
        onSubmit={handleSubmit}
      >
        <Form layout="vertical">
          <Form.Item label="空置房间" required>
            <Selector
              options={vacantRooms.map((room) => ({
                value: room.id,
                label: `${room.apartmentName} · ${room.roomNo}`,
              }))}
              value={[draft.roomId]}
              onChange={(value) => update('roomId', value[0] ?? '')}
            />
          </Form.Item>
          <Form.Item label="租客" required>
            <Selector
              options={tenants.map((tenant) => ({
                value: tenant.id,
                label: `${tenant.name} · ${tenant.phone}`,
              }))}
              value={[draft.tenantId]}
              onChange={(value) => update('tenantId', value[0] ?? '')}
            />
            <Button
              className="lease-form-inline-action"
              fill="none"
              color="primary"
              size="small"
              onClick={() => setTenantOpen(true)}
            >
              + 新建租客
            </Button>
          </Form.Item>
          <div className="form-two">
            <Form.Item label="起租日期" required>
              <Input
                type="date"
                value={draft.startDate}
                onChange={(value) => update('startDate', value)}
              />
            </Form.Item>
            <Form.Item label="到期日期" required>
              <Input
                type="date"
                value={draft.endDate}
                onChange={(value) => update('endDate', value)}
              />
            </Form.Item>
          </div>
          <Form.Item label="租金周期" required>
            <Selector
              options={[
                { value: 'MONTHLY', label: '月付' },
                { value: 'QUARTERLY', label: '季付' },
                { value: 'YEARLY', label: '年付' },
              ]}
              value={[draft.rentCycle]}
              onChange={(value) => update('rentCycle', value[0] ?? 'MONTHLY')}
            />
          </Form.Item>
          <div className="form-two">
            <Form.Item label="每期租金" required>
              <Input
                type="number"
                min={0}
                value={draft.rentAmount}
                onChange={(value) => update('rentAmount', value)}
              />
            </Form.Item>
            <Form.Item label="房租押金">
              <Input
                type="number"
                min={0}
                value={draft.roomDepositAmount}
                onChange={(value) => update('roomDepositAmount', value)}
                placeholder="留空使用默认"
              />
            </Form.Item>
          </div>
          <Form.Item label="钥匙押金">
            <Input
              type="number"
              min={0}
              value={draft.keyDepositAmount}
              onChange={(value) => update('keyDepositAmount', value)}
              placeholder="选填"
            />
          </Form.Item>
          <div className="form-two">
            <Form.Item label="水费单价" required>
              <Input
                type="number"
                min={0}
                value={draft.waterUnitPrice}
                onChange={(value) => update('waterUnitPrice', value)}
              />
            </Form.Item>
            <Form.Item label="电费单价" required>
              <Input
                type="number"
                min={0}
                value={draft.powerUnitPrice}
                onChange={(value) => update('powerUnitPrice', value)}
              />
            </Form.Item>
          </div>
          <Form.Item label="初始状态" required>
            <Selector
              options={[
                { value: 'DRAFT', label: '草稿，稍后激活' },
                { value: 'ACTIVE', label: '直接生效' },
              ]}
              value={[draft.status]}
              onChange={(value) => update('status', value[0] ?? 'DRAFT')}
            />
          </Form.Item>
          {draft.status === 'ACTIVE' && (
            <div className="form-two">
              <Form.Item label="初始水表读数" required>
                <Input
                  type="number"
                  min={0}
                  value={draft.initialWaterReading}
                  onChange={(value) => update('initialWaterReading', value)}
                />
              </Form.Item>
              <Form.Item label="初始电表读数" required>
                <Input
                  type="number"
                  min={0}
                  value={draft.initialPowerReading}
                  onChange={(value) => update('initialPowerReading', value)}
                />
              </Form.Item>
            </div>
          )}
        </Form>
      </FormSheet>
      <TenantForm
        open={tenantOpen}
        onClose={() => setTenantOpen(false)}
        onCreated={(tenant) => update('tenantId', tenant.id)}
      />
    </>
  );
}
