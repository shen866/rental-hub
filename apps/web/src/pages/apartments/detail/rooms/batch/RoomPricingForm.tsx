import { Dialog, Input, Toast } from 'antd-mobile';
import {
  useApartmentsControllerUpdateRoomRents,
  type Apartment,
  type Room,
} from '@rental-hub/api-client';
import Form from '../../../../../components/Form';
import { amountRule } from '../../../../../lib/amount-rule';
import { formatMoney, getErrorMessage } from '../../../../../lib/format';

/** 在抽屉内完整列出调价范围，保留原目标租金直到用户确认。 */
export default function RoomPricingForm({
  rooms,
  apartmentId,
  apartment,
  onSaved,
}: {
  rooms: Room[];
  apartmentId: string;
  apartment: Pick<Apartment, 'name' | 'address'>;
  onSaved: () => Promise<void>;
}) {
  const save = useApartmentsControllerUpdateRoomRents({
    mutation: {
      onSuccess: async () => {
        await onSaved();
        Toast.show('目标月租已更新');
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  /** 复核实际变价的房号，整批只调用一次当前公寓的定价接口。 */
  async function submit({ targetRent }: { targetRent: string }) {
    if (save.isPending || !rooms.length) return;
    const amount = Number(targetRent);
    const changes = rooms.filter((room) => room.targetRent !== amount);
    if (!changes.length) {
      Toast.show('所选房间已是该目标月租');
      return;
    }
    const confirmed = await Dialog.confirm({
      title: `调整 ${changes.length} 间房的目标月租？`,
      content: (
        <div className="text-left break-all">
          <p>
            {apartment.name} · {apartment.address}
          </p>
          <p className="my-2 max-h-36 overflow-y-auto">
            {changes.map((room) => room.roomNo).join('、')}
          </p>
          <strong className="text-brand-ink tabular-nums">
            每间 {formatMoney(amount)} / 月
          </strong>
          <p className="supporting-text mt-2">已签租约及账单不变。</p>
        </div>
      ),
      confirmText: '确认定价',
      cancelText: '继续编辑',
    });
    if (confirmed)
      save.mutate({
        id: apartmentId,
        data: { rooms: changes.map(({ id }) => ({ id, targetRent: amount })) },
      });
  }

  return (
    <Form
      className="-mx-4"
      onFinish={(values: { targetRent: string }) => void submit(values)}
      footer={
        <Form.Submit
          block
          color="primary"
          disabled={!rooms.length || save.isPending}
          loading={save.isPending}
        >
          为 {rooms.length} 间房定价
        </Form.Submit>
      }
    >
      <section className="mx-4 my-2 p-3 rounded-ui-card bg-page">
        <h3>已选 {rooms.length} 间房</h3>
        <p className="mt-2 max-h-32 overflow-y-auto break-all text-muted text-ui-secondary">
          {rooms.map((room) => room.roomNo).join('、')}
        </p>
      </section>
      <Form.Item
        name="targetRent"
        label="目标月租（元 / 间）"
        rules={[{ required: true }, amountRule(0, 9999999999.99)]}
        description="仅修改所选房间的目标价，已签租约及账单不变。"
      >
        <Input
          className="field-input"
          inputMode="decimal"
          placeholder="请输入新的目标月租"
          disabled={save.isPending}
        />
      </Form.Item>
    </Form>
  );
}
