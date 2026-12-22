import { useState } from 'react';
import {
  Button,
  Choice,
  DateField,
  Drawer,
  FormItem,
  Grid,
} from '../../components/ui';

export type BillRange = { from: string; to: string; kind: string };
/** 日期和范围在应用后一起生效。 */
export function BillFilter({
  today,
  flow = false,
  range,
  fees,
  apply,
  close,
}: {
  today: string;
  flow?: boolean;
  range?: BillRange;
  fees: string[];
  apply: (next?: BillRange) => void;
  close: () => void;
}) {
  const [draft, set] = useState(
    range ?? { from: today.slice(0, 7) + '-01', to: today, kind: '全部' },
  );
  const invalid = draft.from > draft.to;
  return (
    <Drawer
      title={flow ? '流水筛选' : '账单筛选'}
      onClose={close}
      footer={
        <>
          {invalid && <p role="alert">请选择正确的日期范围</p>}
          <Button disabled={invalid} onClick={() => apply(draft)}>
            应用筛选
          </Button>
        </>
      }
    >
      <Button
        appearance="soft"
        className="tw:min-h-10 tw:mt-md tw:-mb-xs"
        onClick={() => apply()}
      >
        重置
      </Button>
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
      <FormItem label={flow ? '收付方式' : '账单范围'}>
        <Choice
          label={flow ? '收付方式' : '账单范围'}
          value={draft.kind}
          onChange={(kind) => set({ ...draft, kind })}
          options={(flow
            ? ['全部', '银行转账', '微信', '支付宝', '现金', '其他']
            : ['全部', '逾期', '已核销', '水电', ...fees]
          ).map((value) => ({
            value,
            label: value,
          }))}
        />
      </FormItem>
    </Drawer>
  );
}
