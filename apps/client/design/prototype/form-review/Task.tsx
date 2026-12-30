import { useState, type FormEvent } from 'react';
import {
  Button,
  Card,
  Choice,
  DateField,
  Drawer,
  DrawerFooter,
  Flex,
  FormItem,
  FormStack,
  Grid,
  Info,
  Tag,
  TextInput,
  useConfirmation,
  useSuccess,
} from '../../../src/components/ui';
import { methods } from '../../../src/components/business/PaymentMethodField';
import {
  apt,
  room,
  money,
  Contact,
  Contract,
  Rates,
  Readings,
  Keys,
  Fees,
  Expense,
} from './Fields';

type Props = {
  title: string;
  entry: string;
  fail: boolean;
  consume: () => void;
  close: () => void;
};
const labels: Record<string, string> = {
  新增房东: '保存房东',
  确认接管: '确认已接管',
  水电单价: '保存单价',
  水电底数: '核对读数',
  钥匙交接: '核对钥匙交接',
  姓名与手机号: '保存联系信息',
  每月附加费: '核对费用',
  登记支出: '保存支出',
};
const fields: Record<string, typeof Rates> = {
  确认接管: Contract,
  水电单价: Rates,
  水电底数: Readings,
  钥匙交接: Keys,
  每月附加费: Fees,
  登记支出: Expense,
};

/** 只更新当前抽屉内的示例数据。 */
export function Task({ title, entry, close, fail, consume }: Props) {
  const ask = useConfirmation();
  const success = useSuccess();
  const nested = entry === '拿房接管';
  const [draft, showDraft] = useState(nested);
  const [start, setStart] = useState('2026-01-01');
  const [owner, setOwner] = useState('');
  const [selected, select] = useState('');
  const [result, finish] = useState<Record<string, string>>();
  const [busy, lock] = useState(false);
  const [error, warn] = useState(false);
  const contract = title === '确认接管';
  const expense = title === '登记支出';
  const add = title === '新增房东';
  const contact = title === '姓名与手机号';
  const heading = contact
    ? entry.endsWith('档案')
      ? '编辑' + entry
      : '填写联系信息'
    : title;
  const subject =
    entry === '新建公寓'
      ? '云杉公寓'
      : entry.includes('公寓') || entry === '房东档案' || nested
        ? apt
        : entry.includes('换房')
          ? room + ' → 506 室'
          : room;
  const Fields = fields[title];
  const action =
    entry === '签订租约' ||
    entry.includes('换房') ||
    entry === '退房结算' ||
    entry === '带看登记' ||
    entry === '房间预订'
      ? '下一步 · 核对信息'
      : labels[title];
  const target = entry === '支出管理' ? '应付详情' : entry;
  function back() {
    if (nested && !draft && !result) {
      showDraft(true);
      warn(false);
    } else close();
  }
  /** 在提交前核对有资金影响的操作，故障演示仅生效一次。 */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(
      Array.from(new FormData(event.currentTarget), ([k, v]) => [
        k,
        String(v).trim(),
      ]),
    );
    const place = data.公寓 || apt;
    const paid = data.method;
    if (paid) {
      data.付款方式 = methods[paid as keyof typeof methods];
      delete data.method;
    }
    const amount = expense ? money(Number(data['支出金额（元）'])) : '';
    const prompt = contract
      ? apt + ' · 周女士 · 每月租金 ¥20,000.00。确认已实际接管并进入运营？'
      : expense
        ? place +
          ' · ' +
          data.支出事项 +
          ' · ' +
          amount +
          (paid
            ? '。确认已通过' + data.付款方式 + '实际付款？'
            : '。保存后生成待付记录。')
        : draft
          ? apt +
            ' · ' +
            selected +
            ' · ' +
            data.合同开始日 +
            ' 至 ' +
            data.合同结束日 +
            '，月租 ' +
            money(Number(data.月租)) +
            '，押金 ' +
            money(Number(data.押金)) +
            '。确认签约并接管？'
          : '';
    if (
      prompt &&
      !(await ask(prompt, {
        title: draft ? '核对拿房合同' : contract ? '确认接管' : '核对支出',
        action: draft ? '确认签约' : contract ? '确认已接管' : '确认保存',
      }))
    )
      return;
    lock(true);
    await new Promise((resolve) => setTimeout(resolve, 350));
    lock(false);
    if (fail) {
      consume();
      warn(true);
      return;
    }
    warn(false);
    if (nested && !draft) {
      const newOwner = data.姓名 + ' · ' + data.手机号.slice(-4);
      setOwner(newOwner);
      select(newOwner);
      showDraft(true);
      success('已保存并选中新房东');
      return;
    }
    if (contract) {
      data.合同期限 = '2026-01-01 至 2028-12-31';
      data.月租 = money(20000);
      data.押金 = money(40000);
    }
    if (contract || draft) {
      data.公寓 = apt;
      data.房东 = draft ? selected : '周女士';
      data.状态 = '运营中';
    }
    if (expense && entry === '收支流水' && paid) {
      finish({
        公寓: place,
        支出事项: data.支出事项,
        付款方式: data.付款方式,
        支出金额: amount,
        发生日: data.发生日,
        状态: '已付款',
      });
      success('已登记支出和付款流水');
      return;
    }
    if (expense) {
      data.公寓 = place;
      data.状态 = paid ? '已付款' : '待付款';
      data['支出金额（元）'] = amount;
    }
    if (title === '钥匙交接')
      data.扣除押金 = money(
        (10000 - Math.round(Number(data['退还押金（元）']) * 100)) / 100,
      );
    if (title === '每月附加费')
      data.每月合计 = money(
        Object.entries(data)
          .filter(([k]) => k.startsWith('月金额'))
          .reduce((n, [, v]) => n + Math.round(Number(v) * 100), 0) / 100,
      );
    finish(data);
    success(
      expense
        ? '支出已登记'
        : contract || draft
          ? '已确认接管'
          : review
            ? '请核对信息'
            : '已保存',
    );
  }
  const review =
    !nested && (action.startsWith('下一步') || action.startsWith('核对'));
  const summary = result && (
    <Grid columns={1}>
      <Card stack>
        <Flex justify="space-between" align="center">
          <h2>
            {expense
              ? result.支出事项
              : contract || draft
                ? apt
                : add
                  ? result.姓名
                  : entry}
          </h2>
          <Tag
            tone={
              result.状态 === '待付款' ? 'warning' : review ? 'info' : 'success'
            }
          >
            {result.状态 || (review ? '待核对' : '已保存')}
          </Tag>
        </Flex>
        {expense && entry === '收支流水' && !result.付款方式 ? (
          <small>
            已返回收支流水。该支出尚未付款，可在支出管理中查看应付。
          </small>
        ) : (
          <small>
            {expense
              ? result.公寓
              : contract || draft
                ? '已完成实际接管'
                : subject + ' · ' + title}
          </small>
        )}
        <div>
          {Object.entries(result)
            .filter(([k]) => k !== '状态')
            .map(([k, v]) => (
              <Info key={k} label={k}>
                {v || '未填写'}
              </Info>
            ))}
        </div>
      </Card>
      <DrawerFooter>
        <Button onClick={close}>返回评审</Button>
      </DrawerFooter>
    </Grid>
  );
  if (result && !review)
    return (
      <Drawer
        key="result"
        grouped
        title={draft ? '公寓详情' : target}
        onClose={close}
      >
        {summary}
      </Drawer>
    );

  return (
    <Drawer
      grouped
      title={result ? '核对信息' : draft ? entry : heading}
      busy={busy}
      onBack={result ? () => finish(undefined) : back}
      onClose={close}
    >
      {nested && (
        <FormStack hidden={!draft} onSubmit={submit}>
          <Card stack>
            <h2>{apt}</h2>
            <FormItem label="房东">
              <Choice
                label="房东"
                required
                value={selected}
                onChange={select}
                options={[
                  { value: '', label: '请选择房东', disabled: true },
                  ...[...new Set(['周女士 · 0000', owner].filter(Boolean))].map(
                    (value) => ({ value, label: value }),
                  ),
                ]}
              />
            </FormItem>
            <Button
              appearance="soft"
              icon="PersonAdd"
              onClick={() => {
                showDraft(false);
                warn(false);
              }}
            >
              新增房东
            </Button>
          </Card>
          <Card stack>
            <h3>拿房合同</h3>
            <Grid columns={2}>
              <DateField
                showLabel
                required
                name="合同开始日"
                label="合同开始日"
                value={start}
                onChange={setStart}
              />
              <DateField
                showLabel
                required
                name="合同结束日"
                label="合同结束日"
                min={start}
                defaultValue="2028-12-31"
              />
              <TextInput
                name="月租"
                label="整栋月租（元）"
                required
                min={1}
                decimal
                defaultValue={20000}
              />
              <TextInput
                name="押金"
                label="房东押金（元）"
                required
                decimal
                min={0}
                defaultValue={40000}
              />
            </Grid>
          </Card>
          {draft && (
            <Submit action="签约并确认接管" busy={busy} error={error} />
          )}
        </FormStack>
      )}
      {summary}
      {!draft && (
        <FormStack hidden={!!result} onSubmit={submit}>
          {!contract && !expense && (
            <small>
              {subject} · {entry}
            </small>
          )}
          {add || contact ? (
            <Contact adding={add} entry={entry} />
          ) : (
            <Fields entry={entry} />
          )}
          <Submit action={action} busy={busy} error={error} />
        </FormStack>
      )}
    </Drawer>
  );
}

function Submit({
  busy,
  error,
  action,
}: {
  busy: boolean;
  error: boolean;
  action: string;
}) {
  return (
    <DrawerFooter>
      {error && <small role="alert">提交失败，已保留填写内容，请重试。</small>}
      <Button type="submit" disabled={busy}>
        {busy ? '正在提交…' : action}
      </Button>
    </DrawerFooter>
  );
}
