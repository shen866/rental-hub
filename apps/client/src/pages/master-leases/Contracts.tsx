import { useConfirmation } from '../../components/ui/Confirmation';
import { FormDate } from '../../components/ui/FormPanels';
import { CardGrid, Card } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Controls';
import { SearchBar, TextInput } from '../../components/ui/Inputs';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  masterLeasesControllerList,
  masterLeasesControllerGetById,
  masterLeasesControllerExit,
  masterLeasesControllerGetDeposit,
  masterLeasesControllerPreviewAmendment,
  masterLeasesControllerAmend,
  landlordsControllerList,
  landlordsControllerCreate,
  landlordsControllerUpdate,
  apartmentsControllerGetById,
  type Landlord,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import {
  Action,
  Amount,
  Pager,
  Reason,
  read,
  useRead,
  today,
} from '../operations/forms';
import Drawer from '../../components/ui/Drawer';
import ActionError from '../../components/business/ActionError';
import Takeover from '../apartments/Takeover';

/** 房东资料修改沿用同一房东，不替换合同归属。 */
export function Owners({ id }: { id: string }) {
  const { can } = useScope();
  const [page, go] = useState(1);
  const [keyword, search] = useState('');
  const [editing, edit] = useState<Landlord | 'new'>();
  const list = useRead(id, ['owners', keyword, page], (r) =>
    landlordsControllerList(
      { page, pageSize: 20, keyword: keyword || undefined },
      r,
    ),
  );
  const owner = editing === 'new' ? undefined : editing;
  return (
    <>
      <SearchBar
        aria-label="搜索房东"
        placeholder="搜索房东"
        value={keyword}
        onChange={(e) => {
          search(e.target.value);
          go(1);
        }}
      />
      {can(id, 'landlord:manage') && (
        <Button variant="link" onClick={() => edit('new')}>
          新建房东
        </Button>
      )}
      <ActionError error={list.error} />
      <CardGrid>
        {list.data?.items.map((o) => (
          <Card stack key={o.id}>
            <h3>
              {o.name} · {o.phone}
            </h3>
            <span>
              {o.bankName} {o.bankAccount} {o.note}
            </span>
            {can(id, 'landlord:manage') && (
              <Button variant="link" onClick={() => edit(o)}>
                编辑档案
              </Button>
            )}
          </Card>
        ))}
      </CardGrid>
      {list.data && <Pager page={page} total={list.data.total} set={go} />}
      {editing && (
        <Drawer title="房东档案" onClose={() => edit(undefined)}>
          <Action
            id={id}
            title="保存房东"
            done={() => edit(undefined)}
            run={(f, r) => {
              const data = {
                name: read(f, 'name'),
                phone: read(f, 'phone'),
                idNumber: read(f, 'idNumber'),
                bankName: read(f, 'bankName'),
                bankAccount: read(f, 'bankAccount'),
                note: read(f, 'note'),
              };
              return owner
                ? landlordsControllerUpdate(owner.id, data, r)
                : landlordsControllerCreate(data, r);
            }}
          >
            {(
              [
                ['name', '姓名'],
                ['phone', '手机'],
                ['idNumber', '证件号码'],
                ['bankName', '开户行'],
                ['bankAccount', '银行账号'],
                ['note', '备注'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <TextInput
                  name={key}
                  required={key === 'name' || key === 'phone'}
                  defaultValue={owner?.[key] ?? ''}
                />
              </label>
            ))}
          </Action>
        </Drawer>
      )}
    </>
  );
}
/** 从合同回看房东押金流水和退出结算。退出涉及整栋及所有在履租约。 */
export function ContractDetail({ id, item }: { id: string; item: string }) {
  const askUser = useConfirmation();

  const { can } = useScope();
  const query = useRead(id, ['master', item], (r) =>
    masterLeasesControllerGetById(item, r),
  );
  const m = query.data;
  const deposit = useRead(
    id,
    ['masterDeposit', item],
    (r) => masterLeasesControllerGetDeposit(item, r),
    m?.depositAmount > 0,
  );
  const d = deposit.data;
  if (!m) return <ActionError error={query.error} />;
  return (
    <>
      <h3>
        {m.apartment?.name} · {m.landlord?.name}
      </h3>
      <small>{m.id}</small>
      <span>
        {m.startDate.slice(0, 10)} 至 {m.endDate?.slice(0, 10) ?? '不定期'} ·{' '}
        {{ MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' }[m.rentCycle]}{' '}
        {money(m.rentAmount)}
      </span>
      <span>
        付款日 {m.paymentDay} · 下次出账{' '}
        {m.nextBillingDate?.slice(0, 10) ?? '—'}
      </span>
      <h3>房东押金 · {money(m.depositAmount)}</h3>
      <ActionError error={deposit.error} />
      {d && (
        <>
          <p>
            已付 {money(d.paidAmount)} · 已收回 {money(d.refundedAmount)} · 抵扣{' '}
            {money(d.deductedAmount)}
          </p>
          {d.transactions.map((t) => (
            <small key={t.id}>
              {t.paidAt.slice(0, 10)} ·{' '}
              {{ PAY: '支付', DEDUCT: '抵扣', RECOVER: '收回' }[t.type]}{' '}
              {money(t.amount)} · {t.note}
            </small>
          ))}
        </>
      )}
      {can(id, 'expense:view') && (
        <Link to={'/expenses?apt=' + id + '&contract=' + item}>
          查看合同应付计划
        </Link>
      )}
      {m.performanceStatus === 'OPERATING' &&
        can(id, 'master_lease:manage') && (
          <details>
            <summary>协商变更租金</summary>
            <Action
              id={id}
              title="试算并核对"
              run={async (f, r) => {
                const input = {
                  effectiveDate: read(f, 'date'),
                  rentAmount: Number(read(f, 'amount')),
                  reason: read(f, 'reason'),
                };
                const { data } = await masterLeasesControllerPreviewAmendment(
                  item,
                  input,
                  r,
                );
                if (
                  !(await askUser(
                    '确认从 ' +
                      data.effectiveDate +
                      ' 起调整为 ' +
                      money(input.rentAmount) +
                      '？',
                  ))
                )
                  return false;
                await masterLeasesControllerAmend(
                  item,
                  { ...input, expectedEffectiveDate: data.effectiveDate },
                  r,
                );
              }}
            >
              <div className="controlField">
                协商日
                <FormDate
                  fieldTitle="协商日"
                  type="date"
                  name="date"
                  required
                  defaultValue={today()}
                />
              </div>
              <Amount label="新租金" value={m.rentAmount} />
              <Reason />
            </Action>
          </details>
        )}
      {m.performanceStatus === 'ENDED' ? (
        <p>
          已退出 · 收入 {money(m.exitIncome ?? 0)} · 支出{' '}
          {money(m.exitExpense ?? 0)}
        </p>
      ) : (
        can(id, 'master_lease:exit') && (
          <details>
            <summary>拿房退租</summary>
            <Action
              id={id}
              title="确认整栋退出"
              confirm={
                '确定退出 ' +
                m.apartment?.name +
                '？将终止所有在履租约，释放占用并停止经营。原欠款、押金及预收余额仍保留。'
              }
              run={(f, r) =>
                masterLeasesControllerExit(
                  item,
                  {
                    exitedAt: new Date(
                      read(f, 'exitedAt') + ':00+08:00',
                    ).toISOString(),
                    income: Number(read(f, 'income')),
                    expense: Number(read(f, 'expense')),
                  },
                  r,
                )
              }
            >
              <div className="controlField">
                实际退出时间（北京时间）
                <FormDate
                  fieldTitle="实际退出时间（北京时间）"
                  name="exitedAt"
                  type="datetime-local"
                  required
                />
              </div>
              <Amount name="income" label="退出结算收入" min={0} />
              <Amount name="expense" label="退出结算支出" min={0} />
            </Action>
          </details>
        )
      )}
    </>
  );
}
/** 新签和接管共用公寓开业入口。 */
export function Contracts({ id }: { id: string }) {
  const { can } = useScope();
  const [page, go] = useState(1);
  const [item, choose] = useState('');
  const list = useRead(id, ['contracts', page], (r) =>
    masterLeasesControllerList({ page, pageSize: 20 }, r),
  );
  const apt = useRead(
    id,
    ['profile'],
    (r) => apartmentsControllerGetById(id, r),
    can(id, 'apartment:view') && can(id, 'master_lease:manage'),
  );
  return (
    <>
      <ActionError error={list.error ?? apt.error} />
      {apt.data &&
        (!apt.data.currentMasterLeaseId ||
          list.data?.items.some(
            (m) => m.performanceStatus === 'AWAITING_TAKEOVER',
          )) &&
        can(id, 'landlord:view') && (
          <Button variant="link" onClick={() => choose('new')}>
            签约与接管
          </Button>
        )}
      <CardGrid>
        {list.data?.items.map((m) => (
          <Card stack key={m.id}>
            <h3>
              {m.landlord?.name} ·{' '}
              {
                {
                  OPERATING: '经营中',
                  AWAITING_TAKEOVER: '待接管',
                  ENDED: '已结束',
                }[m.performanceStatus]
              }
            </h3>
            <span>
              {m.startDate.slice(0, 10)} 至 {m.endDate?.slice(0, 10)} ·{' '}
              {money(m.rentAmount)}
            </span>
            <Button variant="link" onClick={() => choose(m.id)}>
              合同与押金
            </Button>
          </Card>
        ))}
      </CardGrid>
      {list.data && <Pager page={page} set={go} total={list.data.total} />}
      {item === 'new' ? (
        <Takeover apartment={apt.data} onClose={() => choose('')} />
      ) : (
        item && (
          <Drawer title="拿房合同" onClose={() => choose('')}>
            <ContractDetail id={id} item={item} />
          </Drawer>
        )
      )}
    </>
  );
}
