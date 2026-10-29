import { Button, Form, Input, Selector, Steps, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeasesControllerCreate,
  type CreateLeaseDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage, money } from '../../lib/format';
import {
  nonNegativeNumber,
  positiveNumber,
  required,
  selectorValueProps,
} from '../../lib/validation';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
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

/** 新建租约支持完整签约页与列表快捷弹层，两种入口共用校验和提交逻辑。 */
export default function LeaseForm({
  open,
  presentation = 'sheet',
  initialRoomId = '',
  onClose,
  onSaved,
}: {
  open: boolean;
  presentation?: 'sheet' | 'page';
  initialRoomId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { vacantRooms, tenants, optionsError, retry } = useRentalData();
  const [form] = Form.useForm<LeaseDraft>();
  const [tenantOpen, setTenantOpen] = useState(false);
  const status = Form.useWatch('status', form);
  const roomId = Form.useWatch('roomId', form);
  const tenantId = Form.useWatch('tenantId', form);
  const endDate = Form.useWatch('endDate', form);
  const rentAmount = Form.useWatch('rentAmount', form);
  const roomDepositAmount = Form.useWatch('roomDepositAmount', form);
  const keyDepositAmount = Form.useWatch('keyDepositAmount', form);
  const selectedRoom = vacantRooms.find((room) => room.id === roomId);
  const create = useLeasesControllerCreate({
    mutation: {
      onSuccess(_response, variables) {
        Toast.show(
          variables.data.status === 'ACTIVE' ? '租约已生效' : '租约草稿已创建',
        );
        form.resetFields();
        onSaved();
        if (presentation === 'sheet') onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const can = usePermission();
  if (!can(PERMISSIONS.leaseManage)) return null;

  const content = (
    <>
      <ListState error={optionsError} onRetry={() => void retry()} />
      <Form
        form={form}
        className={presentation === 'page' ? 'page-form' : undefined}
        layout={presentation === 'page' ? 'horizontal' : 'vertical'}
        initialValues={createInitialDraft(initialRoomId)}
        onFinish={(draft: LeaseDraft) =>
          create.mutate({ data: toCreateLeaseDto(draft) })
        }
      >
        <section className="form-section">
          <h2>签约房源</h2>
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
          {presentation === 'page' && !vacantRooms.length && (
            <p className="form-section-note">
              当前暂无空置房间，可先在公寓详情中添加或调整房间状态。
            </p>
          )}
          {presentation === 'page' && selectedRoom && (
            <p className="picked-room">
              <strong>{selectedRoom.roomNo}</strong>
              <span>
                {selectedRoom.apartmentName} · 挂牌{' '}
                {money(selectedRoom.targetRent ?? 0)}/月
              </span>
            </p>
          )}
        </section>
        <section className="form-section">
          <h2>租客信息</h2>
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
        </section>
        <section className="form-section">
          <h2>租约信息</h2>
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
            label="付款方式"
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
          <Form.Item
            name="rentAmount"
            label="每期租金"
            rules={[required('请输入每期租金'), positiveNumber('租金须大于 0')]}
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
          <Form.Item
            name="keyDepositAmount"
            label="钥匙押金"
            rules={[nonNegativeNumber('押金不能小于 0')]}
          >
            <NumberInput ariaLabel="钥匙押金" />
          </Form.Item>
        </section>
        <section className="form-section">
          <h2>随租费用</h2>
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
          {(status === 'ACTIVE' || presentation === 'page') && (
            <div className="form-two">
              <Form.Item
                name="initialWaterReading"
                label="初始水表读数"
                rules={[
                  ...(status === 'ACTIVE'
                    ? [required('请输入初始水表读数')]
                    : []),
                  nonNegativeNumber('读数不能小于 0'),
                ]}
              >
                <NumberInput ariaLabel="初始水表读数" />
              </Form.Item>
              <Form.Item
                name="initialPowerReading"
                label="初始电表读数"
                rules={[
                  ...(status === 'ACTIVE'
                    ? [required('请输入初始电表读数')]
                    : []),
                  nonNegativeNumber('读数不能小于 0'),
                ]}
              >
                <NumberInput ariaLabel="初始电表读数" />
              </Form.Item>
            </div>
          )}
        </section>
        {presentation === 'page' && (
          <section className="form-section sign-summary">
            <h2>首期应收预览</h2>
            <div>
              <span>每期租金</span>
              <strong>{money(rentAmount ?? 0)}</strong>
            </div>
            <div>
              <span>房租押金 + 钥匙押金</span>
              <strong>
                {money((roomDepositAmount ?? 0) + (keyDepositAmount ?? 0))}
              </strong>
            </div>
            <div className="sign-summary-total">
              <span>合计（水电按实际用量另计）</span>
              <strong>
                {money(
                  (rentAmount ?? 0) +
                    (roomDepositAmount ?? 0) +
                    (keyDepositAmount ?? 0),
                )}
              </strong>
            </div>
          </section>
        )}
      </Form>
    </>
  );
  const step = !roomId ? 0 : !tenantId ? 1 : !endDate || !rentAmount ? 2 : 3;

  return (
    <>
      {presentation === 'page' ? (
        <div className="page standalone-form-page lease-create-page">
          <Steps current={step} direction="horizontal" className="sign-steps">
            <Steps.Step title="选择房源" />
            <Steps.Step title="租客信息" />
            <Steps.Step title="租约账单" />
            <Steps.Step title="确认签约" />
          </Steps>
          <div className="standalone-form-content">{content}</div>
          <footer className="bottom-action">
            <Button
              className="bottom-action-secondary"
              loading={create.isPending && status === 'DRAFT'}
              onClick={() => {
                form.setFieldValue('status', 'DRAFT');
                form.submit();
              }}
            >
              保存草稿
            </Button>
            <Button
              block
              color="primary"
              loading={create.isPending && status === 'ACTIVE'}
              onClick={() => {
                form.setFieldValue('status', 'ACTIVE');
                form.submit();
              }}
            >
              确认并签约
            </Button>
          </footer>
        </div>
      ) : (
        <FormSheet
          open={open}
          form={form}
          title="选择房间与租客"
          subtitle="新建租约"
          submitText={status === 'ACTIVE' ? '创建并生效' : '保存租约草稿'}
          loading={create.isPending}
          onClose={onClose}
        >
          {content}
        </FormSheet>
      )}
      <TenantForm
        open={tenantOpen}
        onClose={() => setTenantOpen(false)}
        onCreated={(tenant) => form.setFieldValue('tenantId', tenant.id)}
      />
    </>
  );
}
