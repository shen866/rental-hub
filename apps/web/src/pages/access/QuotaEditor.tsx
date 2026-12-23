import { useState } from 'react';
import { Dialog, Input, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  usePlatformControllerQuotas,
  type PlatformApartmentDto,
  type PlatformUserDto,
  type QuotaDto,
} from '@rental-hub/api-client';
import Form from '../../components/Form';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import Selector from '../../components/Selector';
import { getErrorMessage, maskPhone } from '../../lib/format';

type Target =
  | { scope: 'user'; value: PlatformUserDto }
  | { scope: 'apartment'; value: PlatformApartmentDto }
  | { scope: 'defaults'; value: QuotaDto };
const fields = ['apartments', 'members', 'rooms'] as const;
const labels = {
  apartments: '拥有公寓上限',
  members: '成员上限',
  rooms: '房间上限',
};
const modes = [
  { label: '跟随默认', value: -2 },
  { label: '不限', value: -1 },
  { label: '自定义', value: 0 },
];
const limit = (n: number) =>
  n === -2 ? '跟随默认' : n === -1 ? '不限' : String(n);

/** 额度按字段继承，降低上限前提示使用量与超额影响。 */
export default function QuotaEditor({
  target,
  close,
}: {
  target: Target;
  close: () => void;
}) {
  const cache = useQueryClient();
  const initial =
    target.scope === 'user'
      ? target.value.overrides
      : target.scope === 'apartment'
        ? {
            apartments: 0,
            members: target.value.members,
            rooms: target.value.rooms,
          }
        : target.value;
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const save = usePlatformControllerQuotas({
    mutation: {
      onSuccess: async () => {
        await cache.invalidateQueries();
        close();
        Toast.show('配额已保存');
      },
      onError: (e) => Toast.show(getErrorMessage(e)),
    },
  });
  const { scope } = target;
  const title =
    target.scope === 'defaults'
      ? '系统默认配额'
      : target.scope === 'user'
        ? target.value.username + ' · ' + maskPhone(target.value.account)
        : target.value.name;
  const id =
    target.scope === 'defaults'
      ? undefined
      : target.scope === 'user'
        ? target.value.id
        : target.value.apartmentId;
  const used = {
    apartments: target.scope === 'user' ? target.value.owned : null,
    members: target.scope === 'apartment' ? target.value.memberCount : null,
    rooms: target.scope === 'apartment' ? target.value.roomCount : null,
  };
  const visible = fields.filter(
    (k) => scope !== 'apartment' || k !== 'apartments',
  );
  const invalid = visible.some(
    (k) =>
      !Number.isInteger(draft[k]) ||
      draft[k] > 2147483647 ||
      (k === 'members' && draft[k] === 0),
  );
  function change(key: keyof QuotaDto, n: number) {
    setDirty(true);
    setDraft({ ...draft, [key]: n });
  }
  /** 核对变更影响后一次提交。 */
  async function submit({ reason }: { reason: string }) {
    if (save.isPending || invalid) return;
    const content = visible
      .map((k) => labels[k] + ' ' + limit(initial[k]) + ' → ' + limit(draft[k]))
      .join('，');
    if (
      await Dialog.confirm({
        title: '确认调整 ' + title + '？',
        content: content + '。超额后保留已有数据，限制继续新增。',
      })
    )
      save.mutate({ data: { scope, id, reason, ...draft } });
  }
  return (
    <FullPageTaskLayout
      hasChanges={dirty}
      visible
      label={title + ' · 配额'}
      onClose={save.isPending ? undefined : close}
    >
      {scope !== 'apartment' && (
        <p className="supporting-text">
          成员与房间额度只用于新建公寓。
          {scope === 'defaults'
            ? '公寓数量上限会同步影响跟随默认值的用户。'
            : ''}
        </p>
      )}
      <Form
        onFinish={(values: Parameters<typeof submit>[0]) => void submit(values)}
        onValuesChange={() => setDirty(true)}
        footer={
          <Form.Submit
            color="primary"
            block
            loading={save.isPending}
            disabled={save.isPending || invalid}
          >
            保存配额
          </Form.Submit>
        }
      >
        {visible.map((k) => {
          const n = draft[k],
            count = used[k];
          return (
            <Form.Item
              key={k}
              label={
                (scope !== 'apartment' && k !== 'apartments'
                  ? '新建公寓'
                  : '') + labels[k]
              }
              description={
                count === null
                  ? undefined
                  : '已使用 ' +
                    count +
                    (n >= 0 && count > n ? ' · 将超出 ' + (count - n) : '')
              }
            >
              <Selector
                options={scope === 'user' ? modes : modes.slice(1)}
                value={[n < 0 ? n : 0]}
                showCheckMark
                onChange={(v) => {
                  if (v.length)
                    change(k, v[0] < 0 ? v[0] : k === 'members' ? 1 : 0);
                }}
              />
              {!(n < 0) && (
                <Input
                  className="field-input mt-2"
                  aria-label={labels[k]}
                  inputMode="numeric"
                  value={Number.isNaN(n) ? '' : String(n)}
                  onChange={(v) => {
                    if (/^\d*$/.test(v)) change(k, v ? Number(v) : NaN);
                  }}
                />
              )}
              {k === 'members' && n === 0 && <p>成员至少一人，包含所有者</p>}
            </Form.Item>
          );
        })}
        <Form.Item
          name="reason"
          label="调整原因"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input className="field-input" maxLength={300} />
        </Form.Item>
      </Form>
    </FullPageTaskLayout>
  );
}
