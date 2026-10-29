import { Form, Input, Selector, Toast } from 'antd-mobile';
import { useEffect } from 'react';
import {
  useApartmentsControllerList,
  useLandlordsControllerList,
  useMasterLeasesControllerSign,
  type SignMasterLeaseDtoRentCycle,
  type SignMasterLeaseDtoStatus,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { ListState } from '../../components/UI';
import { errorMessage } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import {
  nonNegativeNumber,
  positiveNumber,
  required,
  selectorValueProps,
} from '../../lib/validation';

const toDateInput = (value: Date) => value.toISOString().slice(0, 10);

function createInitialDraft(apartmentId = '') {
  const start = new Date();
  const end = new Date(start);
  end.setFullYear(end.getFullYear() + 1);
  return {
    apartmentId,
    landlordId: '',
    startDate: toDateInput(start),
    endDate: toDateInput(end),
    rentCycle: 'MONTHLY' as SignMasterLeaseDtoRentCycle,
    rentAmount: null as number | null,
    depositAmount: null as number | null,
    waterUnitPrice: null as number | null,
    powerUnitPrice: null as number | null,
    deliveryDate: toDateInput(start),
    status: 'DRAFT' as SignMasterLeaseDtoStatus,
  };
}

type MasterLeaseDraft = ReturnType<typeof createInitialDraft>;

export default function MasterLeaseForm({
  open,
  apartmentId,
  onClose,
  onSaved,
}: {
  open: boolean;
  apartmentId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<MasterLeaseDraft>();
  const status = Form.useWatch('status', form);
  const apartmentsQuery = useApartmentsControllerList({ pageSize: 100 });
  const landlordsQuery = useLandlordsControllerList({ pageSize: 100 });
  const sign = useMasterLeasesControllerSign({
    mutation: {
      onSuccess() {
        Toast.show(
          form.getFieldValue('status') === 'ACTIVE'
            ? '拿房合同已生效'
            : '拿房合同草稿已保存',
        );
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  useEffect(() => {
    if (open) form.setFieldsValue(createInitialDraft(apartmentId));
  }, [open, apartmentId, form]);

  const handleSubmit = (draft: MasterLeaseDraft) => {
    sign.mutate({
      data: {
        ...draft,
        rentAmount: draft.rentAmount ?? 0,
        depositAmount: draft.depositAmount ?? undefined,
        waterUnitPrice: draft.waterUnitPrice ?? 0,
        powerUnitPrice: draft.powerUnitPrice ?? 0,
        utilityBillingMode: 'METERED',
      },
    });
  };

  const optionsError = apartmentsQuery.error ?? landlordsQuery.error;
  const retryOptions = () => {
    if (apartmentsQuery.isError) void apartmentsQuery.refetch();
    if (landlordsQuery.isError) void landlordsQuery.refetch();
  };

  const can = usePermission();
  if (!can(PERMISSIONS.masterLeaseManage)) return null;
  return (
    <FormSheet
      open={open}
      form={form}
      title="录入拿房合同"
      subtitle="MASTER LEASE"
      submitText={status === 'ACTIVE' ? '签约并生效' : '保存合同草稿'}
      loading={sign.isPending}
      onClose={onClose}
    >
      <ListState error={optionsError} onRetry={retryOptions} />
      <Form
        form={form}
        layout="vertical"
        initialValues={createInitialDraft(apartmentId)}
        onFinish={handleSubmit}
      >
        <Form.Item
          name="apartmentId"
          label="公寓"
          rules={[required('请选择公寓')]}
          {...selectorValueProps}
        >
          <Selector
            className="soft-selector"
            options={(apartmentsQuery.data?.data.items ?? []).map(
              (apartment) => ({
                label: `${apartment.name} · ${apartment.address}`,
                value: apartment.id,
              }),
            )}
          />
        </Form.Item>
        <Form.Item
          name="landlordId"
          label="房东"
          rules={[required('请选择房东')]}
          {...selectorValueProps}
        >
          <Selector
            className="soft-selector"
            options={(landlordsQuery.data?.data.items ?? []).map(
              (landlord) => ({
                label: `${landlord.name} · ${landlord.phone}`,
                value: landlord.id,
              }),
            )}
          />
        </Form.Item>
        <div className="form-two">
          <Form.Item
            name="startDate"
            label="开始日期"
            rules={[required('请选择开始日期')]}
          >
            <Input type="date" />
          </Form.Item>
          <Form.Item
            name="endDate"
            label="结束日期"
            dependencies={['startDate']}
            rules={[
              required('请选择结束日期'),
              ({ getFieldValue }) => ({
                validator(_rule, value: string) {
                  return value > getFieldValue('startDate')
                    ? Promise.resolve()
                    : Promise.reject(new Error('结束日期必须晚于开始日期'));
                },
              }),
            ]}
          >
            <Input type="date" />
          </Form.Item>
        </div>
        <Form.Item
          name="rentCycle"
          label="付款周期"
          rules={[required('请选择付款周期')]}
          {...selectorValueProps}
        >
          <Selector
            className="soft-selector"
            options={[
              { label: '月付', value: 'MONTHLY' },
              { label: '季付', value: 'QUARTERLY' },
              { label: '年付', value: 'YEARLY' },
            ]}
          />
        </Form.Item>
        <div className="form-two">
          <Form.Item
            name="rentAmount"
            label="每周期租金（元）"
            rules={[required('请输入租金'), positiveNumber('租金须大于 0')]}
          >
            <NumberInput ariaLabel="每周期租金" />
          </Form.Item>
          <Form.Item
            name="depositAmount"
            label="押金（元）"
            rules={[
              required('请输入押金'),
              nonNegativeNumber('押金不能小于 0'),
            ]}
          >
            <NumberInput ariaLabel="押金" />
          </Form.Item>
        </div>
        <div className="form-two">
          <Form.Item
            name="waterUnitPrice"
            label="水费单价（元/吨）"
            rules={[
              required('请输入水费单价'),
              positiveNumber('水费单价须大于 0'),
            ]}
          >
            <NumberInput ariaLabel="水费单价" step={0.01} />
          </Form.Item>
          <Form.Item
            name="powerUnitPrice"
            label="电费单价（元/度）"
            rules={[
              required('请输入电费单价'),
              positiveNumber('电费单价须大于 0'),
            ]}
          >
            <NumberInput ariaLabel="电费单价" step={0.01} />
          </Form.Item>
        </div>
        <Form.Item
          name="deliveryDate"
          label="约定交付日"
          rules={[required('请选择约定交付日')]}
        >
          <Input type="date" />
        </Form.Item>
        <Form.Item
          name="status"
          label="签约状态"
          rules={[required('请选择签约状态')]}
          {...selectorValueProps}
        >
          <Selector
            className="soft-selector"
            options={[
              { label: '保存草稿，稍后激活', value: 'DRAFT' },
              { label: '立即生效', value: 'ACTIVE' },
            ]}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
