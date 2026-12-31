import { methods } from '../../components/business/payment';
import { useState } from 'react';
import {
  Button,
  Choice,
  DateField,
  Drawer,
  FormItem,
  Grid,
} from '../../components/ui';

export type BillRange = {
  from: string;
  to: string;
  kind: string;
  building?: string;
  transaction?: string;
};
/** 日期和范围在应用后一起生效。 */
export function BillFilter({
  today,
  flow,
  range,
  fees,
  apply,
  close,
}: {
  today: string;
  flow?: { label: string; value: string }[];
  range?: BillRange;
  fees: string[];
  apply: (next?: BillRange) => void;
  close: () => void;
}) {
  const [draft, set] = useState<BillRange>(
    range ?? {
      from: today.slice(0, 7) + '-01',
      to: today,
      kind: flow ? '' : '全部',
    },
  );
  const invalid = draft.from > draft.to;
  return (
    <Drawer
      size="large"
      title={flow ? '流水筛选' : '账单筛选'}
      onClose={close}
      footer={
        <Grid columns={2}>
          <Button appearance="soft" onClick={() => apply()}>
            重置
          </Button>
          <Button disabled={invalid} onClick={() => apply(draft)}>
            应用筛选
          </Button>
        </Grid>
      }
    >
      <Grid columns={2}>
        <DateField
          showLabel
          clearable={false}
          name="from"
          label="起始日期"
          today={today}
          value={draft.from}
          onChange={(from) => set({ ...draft, from })}
        />
        <DateField
          showLabel
          clearable={false}
          name="to"
          label="截止日期"
          today={today}
          value={draft.to}
          onChange={(to) => set({ ...draft, to })}
        />
      </Grid>
      {invalid && <p role="alert">请选择正确的日期范围</p>}
      {flow && (
        <>
          <FormItem label="所属公寓">
            <Choice
              label="所属公寓"
              value={draft.building ?? ''}
              onChange={(building) => set({ ...draft, building })}
              options={[{ value: '', label: '全部公寓' }, ...flow]}
            />
          </FormItem>
          <FormItem label="交易类型">
            <Choice
              label="交易类型"
              value={draft.transaction ?? ''}
              onChange={(transaction) => set({ ...draft, transaction })}
              options={[
                '',
                '收款',
                '退款',
                '原款退款',
                '收款冲正',
                '付款',
                '追回',
                '付款冲正',
                '预订定金',
                '退还定金',
                '退出收入',
                '退出支出',
              ].map((value) => ({ value, label: value || '全部类型' }))}
            />
          </FormItem>
          <small>按北京时间筛选，跨月退款列在实际退款月。</small>
        </>
      )}
      <FormItem label={flow ? '收付方式' : '账单范围'}>
        <Choice
          label={flow ? '收付方式' : '账单范围'}
          value={draft.kind}
          onChange={(kind) => set({ ...draft, kind })}
          options={
            flow
              ? [
                  { value: '', label: '全部' },
                  ...(
                    [
                      'BANK_TRANSFER',
                      'WECHAT',
                      'ALIPAY',
                      'CASH',
                      'OTHER',
                    ] as const
                  ).map((value) => ({ value, label: methods[value] })),
                  { value: 'NONE', label: '未指定' },
                ]
              : ['全部', '逾期', '已核销', '水电', ...fees].map((value) => ({
                  value,
                  label: value,
                }))
          }
        />
      </FormItem>
    </Drawer>
  );
}
