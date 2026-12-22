import { useState } from 'react';
import { type Unit } from '../../components/business';
import { formFooterClasses } from '../../components/ui/styles';
import {
  Button,
  Card,
  Choice,
  ConfirmationDialog,
  Empty,
  FormItem,
  FormStack,
  Info,
  TextInput,
} from '../../components/ui';
import { money } from '../../lib/money';

export type Listing = Unit & {
  asking?: number | null;
  rent?: number | null;
  area?: number | null;
  layout?: string;
  direction?: string;
};
type Fields = Record<keyof typeof labels, string>;
const labels = {
  rent: '挂牌月租（元）',
  layout: '户型',
  area: '面积（㎡）',
  direction: '朝向',
};
const keys = Object.keys(labels) as (keyof typeof labels)[];
const directions = [
  '东',
  '南',
  '西',
  '北',
  '东南',
  '西南',
  '东北',
  '西北',
  '南北通透',
  '东西通透',
];
/** 单间和批量共用挂牌资料，预订与在租价格在原合同内保持不变。 */
export function ListingEditor({
  rows,
  individual,
  name,
  submit,
  busy = false,
}: {
  rows: Listing[];
  individual?: boolean;
  name: string;
  submit: (values: Fields, enabled: (keyof Fields)[]) => void;
  busy?: boolean;
}) {
  const room = individual ? rows[0] : undefined;
  const one = rows.length === 1 ? rows[0] : undefined;
  const [values, update] = useState({
    rent: String(one?.asking ?? one?.rent ?? ''),
    layout: one?.layout ?? '',
    area: String(one?.area ?? ''),
    direction: one?.direction ?? '',
  });
  const [enabled, choose] = useState(room ? keys : []);
  const [confirm, review] = useState(false);
  const [error, report] = useState('');
  if (!rows.length) return <Empty>没有符合条件的房间</Empty>;
  function save() {
    if (!busy) {
      review(false);
      submit(values, enabled);
    }
  }
  return (
    <>
      <div>
        <h3>
          {name} · {room ? room.no : '已选 ' + rows.length + ' 间'}
        </h3>
        <small>
          {room
            ? '修改房间资料'
            : rows
                .slice(0, 6)
                .map((r) => r.no)
                .join('、') + (rows.length > 6 ? ' 等' : '')}
        </small>
      </div>
      <small>
        {!room && '只修改勾选项。'}挂牌租金不会改变已签租约或已有预订的价格。
      </small>
      <FormStack
        className="tw:grid tw:gap-(--panel-gap)"
        onSubmit={(e) => {
          e.preventDefault();
          if (!room && enabled.some((k) => !values[k].trim()))
            return report('请填写所选字段');
          report('');
          if (room) save();
          else review(true);
        }}
      >
        <Card className="tw:grid tw:gap-md">
          {keys.map((k) => {
            const active = enabled.includes(k);
            const props = {
              'aria-label': labels[k],
              disabled: busy || !active,
              required: !room || (k === 'rent' && !!(room.asking ?? room.rent)),
              value: values[k],
            };
            const change = (value: string) => update({ ...values, [k]: value });
            const inputProps = {
              ...props,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                change(e.target.value),
            };
            return (
              <div
                key={k}
                className="tw:grid tw:gap-sm tw:[&_:disabled]:opacity-50"
              >
                {room ? (
                  <h3>{labels[k]}</h3>
                ) : (
                  <FormItem
                    as="label"
                    className="tw:flex tw:items-center tw:gap-sm tw:font-semibold"
                  >
                    <TextInput
                      type="checkbox"
                      className="tw:size-xl tw:accent-accent"
                      checked={active}
                      onChange={() =>
                        choose(
                          active
                            ? enabled.filter((x) => x !== k)
                            : [...enabled, k],
                        )
                      }
                    />
                    {labels[k]}
                    <small className="tw:ml-auto">
                      {active ? '修改' : '保持原值'}
                    </small>
                  </FormItem>
                )}
                {k === 'direction' ? (
                  <Choice
                    {...props}
                    onChange={change}
                    label={labels[k]}
                    options={[
                      { value: '', label: '选择朝向' },
                      ...([
                        ...new Set([
                          ...directions,
                          ...(one?.direction ? [one.direction] : []),
                        ]),
                      ].map((v) => ({ value: v, label: v })) ?? []),
                    ]}
                  />
                ) : k === 'layout' ? (
                  <TextInput
                    {...inputProps}
                    maxLength={32}
                    placeholder="例如：两室一厅"
                  />
                ) : (
                  <TextInput
                    {...inputProps}
                    type="number"
                    min="0.01"
                    step="0.01"
                    max="99999999"
                  />
                )}
              </div>
            );
          })}
        </Card>
        <div data-drawer-footer className={formFooterClasses}>
          {error && <p role="alert">{error}</p>}
          <Button type="submit" disabled={busy || !enabled.length}>
            保存修改
            {!room && enabled.length ? ' · ' + enabled.length + ' 项' : ''}
          </Button>
        </div>
      </FormStack>
      {confirm && (
        <ConfirmationDialog
          label={'确认修改 ' + rows.length + ' 间房？'}
          subject={name}
          action="确认修改"
          onClose={() => review(false)}
          onConfirm={save}
        >
          {keys
            .filter((k) => enabled.includes(k))
            .map((k) => (
              <Info key={k} label={labels[k]}>
                {k === 'rent'
                  ? money(+values.rent)
                  : values[k].trim() + (k === 'area' ? ' ㎡' : '')}
              </Info>
            ))}
        </ConfirmationDialog>
      )}
    </>
  );
}
