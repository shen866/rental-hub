import {
  Button,
  Dialog,
  Form,
  NoticeBar,
  Selector,
  Steps,
  Toast,
} from 'antd-mobile';
import { useRef, useState } from 'react';
import {
  useLeasesControllerCreate,
  type CreateLeaseDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import DateField from '../../components/DateField';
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
import { useAuth } from '../../auth/AuthContext';
import TenantForm from './TenantForm';
import TenantPicker from './TenantPicker';
import RoomPicker from './RoomPicker';
import {
  createInitialDraft,
  parseLeaseDraft,
  suggestedEndDate,
  type LeaseDraft,
} from './leaseDraft';
import './leases.css';

/** 移动端待首款签约，字段规则与桌面端及后端一致。 */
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
  onSaved: (newLeaseId?: string) => void;
}) {
  const { vacantRooms, apartments, optionsError, retry } = useRentalData();
  const { user } = useAuth();
  const [form] = Form.useForm<LeaseDraft>();
  const [tenantOpen, setTenantOpen] = useState(false);
  const submittingRef = useRef(false);
  const storageKey = `mobile:lease-create:${user?.id ?? 'anonymous'}`;
  const [storedDraft] = useState(() => {
    if (presentation !== 'page') return null;
    try {
      return parseLeaseDraft(sessionStorage.getItem(storageKey), initialRoomId);
    } catch {
      return null;
    }
  });
  const [restored, setRestored] = useState(Boolean(storedDraft));
  const initialDraft = storedDraft ?? createInitialDraft(initialRoomId);
  const roomId = Form.useWatch('roomId', form);
  const tenantId = Form.useWatch('tenantId', form);
  const startDate = Form.useWatch('startDate', form);
  const endDate = Form.useWatch('endDate', form);
  const rentAmount = Form.useWatch('rentAmount', form);
  const managementFee = Form.useWatch('managementFee', form);
  const roomDepositAmount = Form.useWatch('roomDepositAmount', form);
  const keyDepositAmount = Form.useWatch('keyDepositAmount', form);
  const selectedRoom = vacantRooms.find((room) => room.id === roomId);
  const pricingMode = apartments.find(
    (apartment) => apartment.id === selectedRoom?.apartmentId,
  )?.pricingMode;
  const isManagementMode = pricingMode === 'MANAGEMENT_FEE';
  const saveDraft = (draft: LeaseDraft) => {
    if (presentation !== 'page') return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      return;
    }
  };
  const clearStoredDraft = () => {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      return;
    }
  };
  const create = useLeasesControllerCreate({
    mutation: {
      onSuccess(response) {
        submittingRef.current = false;
        clearStoredDraft();
        setRestored(false);
        Toast.show('待首款租约已创建，请登记首期款');
        form.resetFields();
        onSaved(response.data ? response.data.id : undefined);
        if (presentation === 'sheet') onClose();
      },
      onError(error) {
        submittingRef.current = false;
        Toast.show(errorMessage(error));
      },
    },
  });
  const can = usePermission();
  if (!can(PERMISSIONS.leaseManage)) return null;

  /** 只提交一次待首款租约；失败时保留表单及会话草稿。 */
  const submit = (draft: LeaseDraft) => {
    if (submittingRef.current) return;
    const dto: CreateLeaseDto = {
      roomId: draft.roomId,
      tenantId: draft.tenantId,
      startDate: draft.startDate,
      endDate: draft.endDate,
      rentCycle: draft.rentCycle,
      paymentDay: Math.trunc(draft.paymentDay),
      rentAmount: draft.rentAmount ?? 0,
      managementFee: isManagementMode ? (draft.managementFee ?? 0) : 0,
      roomDepositAmount: draft.roomDepositAmount ?? undefined,
      keyDepositAmount: draft.keyDepositAmount ?? undefined,
      initialWaterReading: draft.initialWaterReading ?? undefined,
      initialPowerReading: draft.initialPowerReading ?? undefined,
      ...(!isManagementMode && draft.waterUnitPrice != null
        ? { waterUnitPrice: draft.waterUnitPrice }
        : {}),
      ...(!isManagementMode && draft.powerUnitPrice != null
        ? { powerUnitPrice: draft.powerUnitPrice }
        : {}),
    };
    saveDraft(draft);
    submittingRef.current = true;
    create.mutate({ data: dto });
  };

  /** 明确确认后清除草稿并恢复空白表单，返回或刷新不会调用此动作。 */
  const discardDraft = async () => {
    const confirmed = await Dialog.confirm({
      content: '确定清除未提交的签约内容吗？此操作无法撤销。',
      confirmText: '清除草稿',
      cancelText: '继续编辑',
    });
    if (!confirmed) return;
    clearStoredDraft();
    form.setFieldsValue(createInitialDraft(initialRoomId));
    setRestored(false);
  };

  const content = (
    <>
      <ListState error={optionsError} onRetry={() => void retry()} />
      {restored && presentation === 'page' && (
        <NoticeBar
          className="lease-draft-notice"
          color="info"
          content="已恢复本次未提交的签约内容"
          extra={
            <Button fill="none" size="mini" onClick={() => void discardDraft()}>
              清除草稿
            </Button>
          }
        />
      )}
      <Form
        form={form}
        layout={presentation === 'page' ? 'horizontal' : 'vertical'}
        initialValues={initialDraft}
        onValuesChange={(_, values: LeaseDraft) => saveDraft(values)}
        onFinish={submit}
      >
        <section className="form-section">
          <h2>签约房源</h2>
          <Form.Item
            name="roomId"
            label="可出租单元"
            rules={[required('请选择可出租单元')]}
          >
            <RoomPicker />
          </Form.Item>
          {selectedRoom && (
            <p className="form-section-note">
              {isManagementMode
                ? '新房源：水电按上游结算价收取，收益通过管理费体现'
                : '存量房源：保留水电差价，不另收管理费'}
            </p>
          )}
        </section>
        <section className="form-section">
          <h2>租客信息</h2>
          <Form.Item
            name="tenantId"
            label="租客"
            rules={[required('请选择租客')]}
          >
            <TenantPicker onCreateNew={() => setTenantOpen(true)} />
          </Form.Item>
        </section>
        <section className="form-section">
          <h2>租约信息</h2>
          <div className="form-two lease-stacked-fields">
            <Form.Item
              name="startDate"
              label="起租日期"
              rules={[required('请选择起租日期')]}
            >
              <DateField label="起租日期" />
            </Form.Item>
            <Form.Item
              name="endDate"
              label="到期日期"
              dependencies={['startDate']}
              rules={[
                required('请选择到期日期'),
                ({ getFieldValue }) => ({
                  validator(_rule, value: string) {
                    return !value || value > getFieldValue('startDate')
                      ? Promise.resolve()
                      : Promise.reject(new Error('到期日期必须晚于起租日期'));
                  },
                }),
              ]}
            >
              <DateField
                label="到期日期"
                initialValue={suggestedEndDate(startDate)}
              />
            </Form.Item>
          </div>
          <Form.Item
            name="rentCycle"
            label="付款周期"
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
            name="paymentDay"
            label="每期付款日"
            rules={[required('请输入付款日')]}
          >
            <NumberInput ariaLabel="每期付款日" min={1} max={31} digits={0} />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label="每期租金"
            rules={[required('请输入每期租金'), positiveNumber('租金须大于 0')]}
          >
            <NumberInput ariaLabel="每期租金" />
          </Form.Item>
          {isManagementMode && (
            <Form.Item
              name="managementFee"
              label="每期管理费"
              rules={[nonNegativeNumber('管理费不能小于 0')]}
            >
              <NumberInput ariaLabel="每期管理费" />
            </Form.Item>
          )}
          {!isManagementMode && roomId && (
            <div className="form-two lease-stacked-fields">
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
          )}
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
          <div className="form-two lease-stacked-fields">
            <Form.Item
              name="initialWaterReading"
              label="初始水表读数"
              rules={[nonNegativeNumber('读数不能小于 0')]}
            >
              <NumberInput ariaLabel="初始水表读数" />
            </Form.Item>
            <Form.Item
              name="initialPowerReading"
              label="初始电表读数"
              rules={[nonNegativeNumber('读数不能小于 0')]}
            >
              <NumberInput ariaLabel="初始电表读数" />
            </Form.Item>
          </div>
        </section>
        {presentation === 'page' && (
          <section className="form-section sign-summary">
            <h2>首期应收预览</h2>
            <div>
              <span>每期租金</span>
              <strong>{money(rentAmount ?? 0)}</strong>
            </div>
            {isManagementMode && (
              <div>
                <span>每期管理费</span>
                <strong>{money(managementFee ?? 0)}</strong>
              </div>
            )}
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
                    (isManagementMode ? (managementFee ?? 0) : 0) +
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
              block
              color="primary"
              loading={create.isPending}
              disabled={create.isPending}
              onClick={() => form.submit()}
            >
              生成首期账单
            </Button>
          </footer>
        </div>
      ) : (
        <FormSheet
          open={open}
          form={form}
          title="选择房间与租客"
          subtitle="新建待首款租约"
          submitText="生成首期账单"
          loading={create.isPending}
          onClose={onClose}
        >
          {content}
        </FormSheet>
      )}
      <TenantForm
        open={tenantOpen}
        onClose={() => setTenantOpen(false)}
        onCreated={(tenant) => {
          form.setFieldValue('tenantId', tenant.id);
          saveDraft({ ...form.getFieldsValue(), tenantId: tenant.id });
        }}
      />
    </>
  );
}
