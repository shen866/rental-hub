import { Form, Input, Selector, Toast } from 'antd-mobile';
import { useEffect, useState } from 'react';
import {
  useApartmentsControllerList,
  useLandlordsControllerList,
  useMasterLeasesControllerSign,
  type SignMasterLeaseDtoRentCycle,
  type SignMasterLeaseDtoStatus,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';

const toDateInput = (value: Date) => value.toISOString().slice(0, 10);

/** 生成新签约草稿，公寓详情发起时固定预选当前公寓。 */
function createInitialDraft(apartmentId = '') {
  const start = new Date();
  const end = new Date(start);
  end.setFullYear(end.getFullYear() + 1);
  return {
    apartmentId,
    landlordId: '',
    startDate: toDateInput(start),
    endDate: toDateInput(end),
    rentCycle: 'MONTHLY',
    rentAmount: '',
    depositAmount: '',
    waterUnitPrice: '',
    powerUnitPrice: '',
    deliveryDate: toDateInput(start),
    status: 'DRAFT',
  };
}

/** 录入完整拿房合同并调用签约接口，可选择保存草稿或立即生效。 */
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
  const [draft, setDraft] = useState(() => createInitialDraft(apartmentId));
  const apartmentsQuery = useApartmentsControllerList({ pageSize: 100 });
  const landlordsQuery = useLandlordsControllerList({ pageSize: 100 });
  const sign = useMasterLeasesControllerSign({
    mutation: {
      onSuccess() {
        Toast.show(
          draft.status === 'ACTIVE' ? '拿房合同已生效' : '拿房合同草稿已保存',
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
    if (open) setDraft(createInitialDraft(apartmentId));
  }, [open, apartmentId]);

  const update = (key: keyof typeof draft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const apartments = apartmentsQuery.data?.data.items ?? [];
  const landlords = landlordsQuery.data?.data.items ?? [];

  /** 校验合同日期和金额，转换选择项与数字后提交签约。 */
  const handleSubmit = () => {
    if (
      !draft.apartmentId ||
      !draft.landlordId ||
      !draft.startDate ||
      !draft.endDate ||
      !draft.deliveryDate
    ) {
      return Toast.show('请选择公寓、房东并填写合同与交付日期');
    }
    if (draft.endDate <= draft.startDate) {
      return Toast.show('合同结束日期必须晚于开始日期');
    }
    if (
      Number(draft.rentAmount) <= 0 ||
      Number(draft.depositAmount) < 0 ||
      Number(draft.waterUnitPrice) <= 0 ||
      Number(draft.powerUnitPrice) <= 0
    ) {
      return Toast.show('请填写有效的租金、押金和水电单价');
    }
    sign.mutate({
      data: {
        apartmentId: draft.apartmentId,
        landlordId: draft.landlordId,
        startDate: draft.startDate,
        endDate: draft.endDate,
        rentCycle: draft.rentCycle as SignMasterLeaseDtoRentCycle,
        rentAmount: Number(draft.rentAmount),
        depositAmount: Number(draft.depositAmount),
        waterUnitPrice: Number(draft.waterUnitPrice),
        powerUnitPrice: Number(draft.powerUnitPrice),
        deliveryDate: draft.deliveryDate,
        utilityBillingMode: 'METERED',
        status: draft.status as SignMasterLeaseDtoStatus,
      },
    });
  };

  return (
    <FormSheet
      open={open}
      title="录入拿房合同"
      subtitle="MASTER LEASE"
      submitText={draft.status === 'ACTIVE' ? '签约并生效' : '保存合同草稿'}
      loading={sign.isPending}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <Form layout="vertical">
        <Form.Item label="公寓" required>
          <Selector
            options={apartments.map((apartment) => ({
              label: `${apartment.name} · ${apartment.address}`,
              value: apartment.id,
            }))}
            value={[draft.apartmentId]}
            onChange={(value) => update('apartmentId', value[0] ?? '')}
          />
        </Form.Item>
        <Form.Item label="房东" required>
          <Selector
            options={landlords.map((landlord) => ({
              label: `${landlord.name} · ${landlord.phone}`,
              value: landlord.id,
            }))}
            value={[draft.landlordId]}
            onChange={(value) => update('landlordId', value[0] ?? '')}
          />
        </Form.Item>
        <div className="form-two">
          <Form.Item label="开始日期" required>
            <Input
              type="date"
              value={draft.startDate}
              onChange={(value) => update('startDate', value)}
            />
          </Form.Item>
          <Form.Item label="结束日期" required>
            <Input
              type="date"
              value={draft.endDate}
              onChange={(value) => update('endDate', value)}
            />
          </Form.Item>
        </div>
        <Form.Item label="付款周期" required>
          <Selector
            options={[
              { label: '月付', value: 'MONTHLY' },
              { label: '季付', value: 'QUARTERLY' },
              { label: '年付', value: 'YEARLY' },
            ]}
            value={[draft.rentCycle]}
            onChange={(value) => update('rentCycle', value[0] ?? 'MONTHLY')}
          />
        </Form.Item>
        <div className="form-two">
          <Form.Item label="每周期租金（元）" required>
            <Input
              type="number"
              min={0}
              value={draft.rentAmount}
              onChange={(value) => update('rentAmount', value)}
            />
          </Form.Item>
          <Form.Item label="押金（元）" required>
            <Input
              type="number"
              min={0}
              value={draft.depositAmount}
              onChange={(value) => update('depositAmount', value)}
            />
          </Form.Item>
        </div>
        <div className="form-two">
          <Form.Item label="水费单价（元/吨）" required>
            <Input
              type="number"
              min={0}
              value={draft.waterUnitPrice}
              onChange={(value) => update('waterUnitPrice', value)}
            />
          </Form.Item>
          <Form.Item label="电费单价（元/度）" required>
            <Input
              type="number"
              min={0}
              value={draft.powerUnitPrice}
              onChange={(value) => update('powerUnitPrice', value)}
            />
          </Form.Item>
        </div>
        <Form.Item label="约定交付日" required>
          <Input
            type="date"
            value={draft.deliveryDate}
            onChange={(value) => update('deliveryDate', value)}
          />
        </Form.Item>
        <Form.Item label="签约状态" required>
          <Selector
            options={[
              { label: '保存草稿，稍后激活', value: 'DRAFT' },
              { label: '立即生效', value: 'ACTIVE' },
            ]}
            value={[draft.status]}
            onChange={(value) => update('status', value[0] ?? 'DRAFT')}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
