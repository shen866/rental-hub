import { FormChoice, FormDate } from '../../components/ui/FormPanels';
import { Button } from '../../components/ui/Controls';
import { FieldPair, CardGrid, Card } from '../../components/ui/Layout';
import { TextInput } from '../../components/ui/Inputs';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  expensesControllerList,
  expensesControllerGetById,
  expensesControllerPay,
  expensesControllerRecover,
  expensesControllerVoid,
  expensesControllerCreateManual,
  expensesControllerAdjustManual,
  expensesControllerHistory,
  expensesControllerFailures,
  expensesControllerRetryFailure,
  disbursementsControllerReverse,
  disbursementsControllerList,
  type Expense,
  type ExpensesControllerListView,
  type ManualExpenseDto,
  type Disbursement,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import {
  Action,
  Amount,
  Reason,
  read,
  receipt,
  useRead,
  Pager,
  today,
} from '../operations/forms';
import MethodField, { methods } from '../bills/MethodField';
import Drawer from '../../components/ui/Drawer';
import ActionError from '../../components/business/ActionError';
import Notice from '../../components/ui/Notice';

const status = {
  UNPAID: '待付',
  REFUND_PENDING: '待追回',
  PAID: '已付',
  VOID: '已作废',
};
const title = (e: Expense) =>
  e.expenseCategory ||
  (e.source === 'DEPOSIT'
    ? '房东押金'
    : e.billKind === 'UTILITY'
      ? '水电应付'
      : '房东租金');
const balance = (e: Expense) =>
  Math.round((e.totalAmount - e.paidAmount - e.settlementOffsetAmount) * 100) /
  100;
/** 手工支出先形成应付，再从同一付款入口登记实付。 */
function Manual({
  id,
  expense: e,
  done,
}: {
  id: string;
  expense?: Expense;
  done?: (id: string) => void;
}) {
  return (
    <Action
      id={id}
      title={e ? '确认调整' : '创建待付支出'}
      run={async (f, r, key) => {
        const input = {
          apartmentId: id,
          amount: Number(read(f, 'amount')),
          expenseCategory: read(f, 'category'),
          expenseType: read(f, 'type') as ManualExpenseDto['expenseType'],
          payee: read(f, 'payee') || undefined,
          occurredDate: read(f, 'date'),
          dueDate: read(f, 'due') || undefined,
          note: read(f, 'note') || undefined,
          voucher: read(f, 'voucher') || undefined,
          paid: false,
        };
        if (e)
          await expensesControllerAdjustManual(
            e.id,
            { ...input, revision: e.revision, reason: read(f, 'reason') },
            r,
          );
        else {
          const saved = await expensesControllerCreateManual(
            { ...input, requestId: key },
            r,
          );
          done?.(saved.data.id);
        }
      }}
    >
      <label>
        支出事项
        <TextInput required name="category" defaultValue={e?.expenseCategory} />
      </label>
      <div className="controlField">
        分类
        <FormChoice
          fieldTitle="分类"
          name="type"
          defaultValue={e?.expenseType ?? '其他支出'}
        >
          {[
            '装修改造',
            '卫生清洁',
            '商务活动',
            '其他',
            '水电费用',
            '维修维护',
            '清洁保洁',
            '中介服务',
            '赔偿与损失',
            '其他支出',
          ].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </FormChoice>
      </div>
      <Amount value={e?.totalAmount} />
      <label>
        收款方
        <TextInput name="payee" defaultValue={e?.payee ?? ''} />
      </label>
      <FieldPair>
        <div className="controlField">
          发生日
          <FormDate
            fieldTitle="发生日"
            type="date"
            name="date"
            defaultValue={e?.occurredDate?.slice(0, 10) ?? today()}
            required
          />
        </div>
        <div className="controlField">
          到期日
          <FormDate
            fieldTitle="到期日"
            type="date"
            name="due"
            defaultValue={e?.dueDate?.slice(0, 10)}
          />
        </div>
      </FieldPair>
      <label>
        凭证号
        <TextInput name="voucher" defaultValue={e?.voucher ?? ''} />
      </label>
      <label>
        备注
        <TextInput name="note" defaultValue={e?.note ?? ''} />
      </label>
      {e && <Reason />}
    </Action>
  );
}
/** 原流水和反向流水都保留，禁止二次冲正。 */
function Paid({ id, row }: { id: string; row: Disbursement }) {
  const { can } = useScope();
  return (
    <section className="entry">
      <strong>
        {money(row.amount)} · {methods[row.method]} ·{' '}
        {new Date(row.paidAt).toLocaleDateString('zh-CN', {
          timeZone: 'Asia/Shanghai',
        })}
      </strong>
      <p>
        {row.note} {row.reversedAt ? '已冲正' : ''}
      </p>
      <small>
        流水 {row.id}
        {row.reversalOfId && ' · 原流水 ' + row.reversalOfId}
      </small>
      {row.amount > 0 &&
        !row.reversalOfId &&
        !row.reversedAt &&
        can(id, 'disbursement:correct') && (
          <details>
            <summary>冲正付款</summary>
            <Action
              id={id}
              posting={['冲正付款', row.id, row.amount]}
              title="确认冲正付款"
              confirm="确认整笔冲正？原付款会保留。"
              run={(f, r) =>
                disbursementsControllerReverse(
                  row.id,
                  { note: read(f, 'reason') },
                  r,
                )
              }
            >
              <Reason />
            </Action>
          </details>
        )}
    </section>
  );
}
/** 使用最新应付余额，按正负方向单独判断收回和付款权限。 */
export function ExpenseDetail({
  id,
  item,
  inspect,
}: {
  id: string;
  item: string;
  inspect?: (id: string) => void;
}) {
  const { can } = useScope();
  const query = useRead(id, ['expense', item], (r) =>
    expensesControllerGetById(item, r),
  );
  const history = useRead(id, ['expenseLog', item], (r) =>
    expensesControllerHistory(item, r),
  );
  if (query.error)
    return <Notice error={query.error} retry={() => void query.refetch()} />;
  const e = query.data;
  if (!e) return <Notice message="读取应付中…" />;
  const open = balance(e);
  const recover = open < 0;
  const adjust = can(id, 'expense:adjust') && e.status !== 'VOID';
  return (
    <>
      <h3>
        {title(e)} · {status[e.status]}
      </h3>
      <small>应付单 {e.id}</small>
      {e.adjustsExpenseId && inspect && (
        <Button variant="link" onClick={() => inspect(e.adjustsExpenseId)}>
          查看原应付
        </Button>
      )}
      <p>
        到期 {e.dueDate.slice(0, 10)} ·{' '}
        {e.payee ?? e.masterLease?.apartment?.name} {e.note}
      </p>
      {e.items.map((i) => (
        <div className="line" key={i.id}>
          <span>
            {i.name} · {i.periodStart?.slice(0, 10)} 至{' '}
            {i.periodEnd?.slice(0, 10)}
          </span>
          <strong>{money(i.amount)}</strong>
        </div>
      ))}
      <p>
        应付 {money(e.totalAmount)} · 已付 {money(e.paidAmount)} · 抵扣{' '}
        {money(e.settlementOffsetAmount)}
      </p>
      {e.status !== 'VOID' && open !== 0 && (
        <>
          <strong>
            {recover ? '待追回' : '剩余应付'} {money(Math.abs(open))}
          </strong>
          {can(id, recover ? 'disbursement:correct' : 'disbursement:pay') && (
            <Action
              key={item + open}
              id={id}
              posting={[recover ? '追回' : '付款', item]}
              title={recover ? '确认已追回' : '确认已付款'}
              run={(f, r, key) =>
                (recover ? expensesControllerRecover : expensesControllerPay)(
                  item,
                  { ...receipt(f, key), note: read(f, 'note') || undefined },
                  r,
                )
              }
            >
              <Amount value={Math.abs(open)} max={Math.abs(open)} />
              <MethodField />
              <label>
                付款备注
                <TextInput name="note" />
              </label>
              <small>仅登记实际收付，不发起转账。</small>
            </Action>
          )}
        </>
      )}
      <h3>付款流水</h3>
      {e.disbursements.map((d) => (
        <Paid id={id} key={d.id} row={d} />
      ))}
      {adjust && e.source === 'MANUAL' && (
        <details>
          <summary>调整支出</summary>
          <Manual id={id} expense={e} />
        </details>
      )}
      {adjust && (
        <Action
          id={id}
          title="作废应付"
          confirm="确认作废该应付单？已有付款的单据请先核对冲正。"
          run={(_, r) => expensesControllerVoid(item, r)}
        />
      )}
      <ActionError error={history.error} />
      {history.data?.map((h) => (
        <small key={h.id}>
          {h.createdAt.slice(0, 10)} · {h.action} · {h.reason}
        </small>
      ))}
    </>
  );
}
/** 付款计划和工单跳转保留公寓、合同及当前筛选条件。 */
export default function Expenses({ id }: { id: string }) {
  const { can } = useScope();
  const [params, set] = useSearchParams();
  const contract = params.get('contract') || undefined;
  const [view, filter] = useState<ExpensesControllerListView>('ALL');
  const [page, go] = useState(1);
  const [item, select] = useState(params.get('item'));
  const [tab, choose] = useState('应付计划');
  const list = useRead(
    id,
    ['expenses', page, view, contract],
    (r) =>
      expensesControllerList(
        { page, pageSize: 20, view, masterLeaseId: contract },
        r,
      ),
    tab === '应付计划',
  );
  const flows = useRead(
    id,
    ['outgoing', page],
    (r) => disbursementsControllerList({ page, pageSize: 20 }, r),
    tab === '付款流水',
  );
  const errors = useRead(
    id,
    ['expenseFailures'],
    expensesControllerFailures,
    tab === '出账异常',
  );
  function close() {
    select(null);
    params.delete('item');
    set(params, { replace: true });
  }
  return (
    <>
      <div className="line">
        {['应付计划', '付款流水', '出账异常'].map((t) => (
          <Button
            variant="link"
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              choose(t);
              go(1);
            }}
          >
            {t}
          </Button>
        ))}
        {can(id, 'expense:manage') && (
          <Button onClick={() => select('new')}>其他支出</Button>
        )}
      </div>
      {contract && (
        <Button
          variant="link"
          onClick={() => {
            set({ apt: id });
            go(1);
          }}
        >
          取消拿房合同筛选
        </Button>
      )}
      <ActionError error={list.error ?? flows.error ?? errors.error} />
      {tab === '应付计划' ? (
        <>
          <div className="line">
            {(
              [
                ['ALL', '全部应付'],
                ['TODO', '待办'],
                ['PAID', '已付'],
                ['VOID', '已作废'],
              ] as const
            ).map(([v, name]) => (
              <Button
                variant="link"
                key={v}
                aria-pressed={view === v}
                onClick={() => {
                  filter(v);
                  go(1);
                }}
              >
                {name}
              </Button>
            ))}
          </div>
          <CardGrid>
            {list.data?.items.map((e) => (
              <Card stack key={e.id}>
                <h3>
                  {title(e)} · {status[e.status]}
                </h3>
                <span>
                  {e.dueDate.slice(0, 10)} 到期 ·{' '}
                  {e.payee ?? e.masterLease?.landlord?.name}
                </span>
                <strong>
                  应付 {money(e.totalAmount)} · 已付 {money(e.paidAmount)}
                </strong>
                <Button variant="link" onClick={() => select(e.id)}>
                  应付详情
                </Button>
              </Card>
            ))}
          </CardGrid>
          {list.data && <Pager page={page} set={go} total={list.data.total} />}
        </>
      ) : tab === '付款流水' ? (
        <>
          {flows.data?.items.map((d) => (
            <Card key={d.id}>
              <Paid id={id} row={d} />
              <Button variant="link" onClick={() => select(d.expenseId)}>
                查看原应付
              </Button>
            </Card>
          ))}
          {flows.data && (
            <Pager page={page} set={go} total={flows.data.total} />
          )}
        </>
      ) : errors.data?.length ? (
        errors.data.map((e) => (
          <Card key={e.id}>
            {e.throughDate} · {e.error}
            {can(id, 'expense:manage') && (
              <Action
                id={id}
                title="重试应付出账"
                run={(_, r) => expensesControllerRetryFailure(e.id, r)}
              />
            )}
          </Card>
        ))
      ) : (
        <Notice message={errors.isPending ? '读取中…' : '暂无异常'} />
      )}
      {item && (
        <Drawer
          title={item === 'new' ? '其他支出' : '应付详情'}
          onClose={close}
        >
          {item === 'new' ? (
            <Manual id={id} done={select} />
          ) : (
            <ExpenseDetail id={id} key={item} item={item} inspect={select} />
          )}
        </Drawer>
      )}
    </>
  );
}
