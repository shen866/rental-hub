import {
  masterLeasesControllerExit,
  masterLeasesControllerGetById,
  masterLeasesControllerGetDeposit,
  masterLeasesControllerTakeOver,
} from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { apartmentHeaderClasses } from '../../components/business/styles';
import {
  Amount,
  OperatingAction,
  OperationError,
} from '../../components/business';
import {
  ActionGrid,
  Drawer,
  type Action,
  Card,
  DateField,
  FormItem,
  Info,
  LoadingState,
} from '../../components/ui';
import { money } from '../../lib/money';
import { read, useRead } from '../../lib/operations';
import { ContractTerms, type TermsTask } from './ContractTerms';

type Task = Pick<Action, 'icon' | 'label'> & {
  render: (close: () => void) => ReactNode;
};

/** 从合同回看房东押金流水和退出结算。退出涉及整栋及所有在履租约。 */
export function ContractDetail({ id, item }: { id: string; item: string }) {
  const navigate = useNavigate();
  const { can } = useScope();
  const [openTask, setOpenTask] = useState<string>();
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
  if (query.isPending) return <LoadingState>正在加载合同…</LoadingState>;
  if (!m) return <OperationError error={query.error} />;
  const tasks: Task[] = [];
  const links: Action[] = [];
  const manage = can(id, 'master_lease:manage');
  const ended = m.performanceStatus === 'ENDED';
  const operating =
    m.performanceStatus === 'OPERATING' && m.status === 'ACTIVE';
  const terms = (task: TermsTask, icon: Action['icon']) =>
    tasks.push({
      label: task,
      icon,
      render: (close) => (
        <ContractTerms id={id} m={m} task={task} done={close} />
      ),
    });
  if (manage && operating) {
    terms('协商变更', 'Terms');
    terms('续签', 'Loop');
  }
  if (manage && !ended && can(id, 'expense:manage')) terms('编辑合同', 'EditS');
  if (manage && m.performanceStatus === 'AWAITING_TAKEOVER')
    tasks.push({
      label: '确认接管',
      icon: 'Handover',
      render: (close) => (
        <OperatingAction
          id={id}
          title="确认已接管"
          confirm={'确认已实际接管 ' + m.apartment.name + '？'}
          run={(_, r) => masterLeasesControllerTakeOver(item, r)}
          done={close}
        />
      ),
    });
  tasks.push(
    {
      label: '房东押金',
      icon: 'Bankcard',
      render: () => (
        <>
          <h3>房东押金 · {money(m.depositAmount)}</h3>
          <OperationError error={deposit.error} />
          {d && (
            <>
              <p>
                已付 {money(d.paidAmount)} · 已收回 {money(d.refundedAmount)} ·
                抵扣 {money(d.deductedAmount)}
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
        </>
      ),
    },
    {
      label: '办理记录',
      icon: 'History',
      render: () => (
        <Card stack>
          <h3>办理记录</h3>
          <small>{m.createdAt?.slice(0, 10)} 签订合同</small>
          {m.takenOverAt && (
            <small>{m.takenOverAt.slice(0, 10)} 确认接管</small>
          )}
          {m.rentChanges?.map((c) => (
            <small key={c.id}>
              {c.effectiveDate}{' '}
              {c.cancelledAt ? '已撤销' : c.correctedAt ? '已修订' : '协商变更'}{' '}
              · {c.reason} {c.endDate && '到期 ' + c.endDate}
              {c.rentAmount != null && ' 租金 ' + money(c.rentAmount)}
            </small>
          ))}
          {m.rentCorrections?.map((c, i) => (
            <small key={i}>
              {c.createdAt.slice(0, 10)} 录入更正 · {c.reason} ·{' '}
              {money(c.before)} → {money(c.after)}
            </small>
          ))}
          {m.terminatedAt && (
            <small>{m.terminatedAt.slice(0, 10)} 退出经营</small>
          )}
        </Card>
      ),
    },
  );
  if (!ended && can(id, 'master_lease:exit'))
    tasks.push({
      label: '退出经营',
      icon: 'End',
      render: (close) => (
        <OperatingAction
          done={close}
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
          <FormItem label="实际退出时间（北京时间）">
            <DateField
              label="实际退出时间（北京时间）"
              name="exitedAt"
              withTime
              presets={['09:00', '10:30', '14:00', '16:30']}
              required
            />
          </FormItem>
          <Amount name="income" label="退出结算收入" min={0} />
          <Amount name="expense" label="退出结算支出" min={0} />
        </OperatingAction>
      ),
    });
  if (can(id, 'expense:view')) {
    const path = '/expenses?apt=' + id + '&contract=' + item;
    links.push({
      id: 'plan',
      label: '应付计划',
      icon: 'Bill',
      onClick: () => void navigate(path),
    });
    if (can(id, 'expense:manage'))
      links.push({
        id: 'new',
        label: '登记支出',
        icon: 'Outgo',
        onClick: () => void navigate(path + '&item=new'),
      });
  }
  const current = tasks.find((task) => task.label === openTask);
  const close = () => setOpenTask(undefined);
  const subject = (
    <>
      {m.apartment?.name} · {m.landlord?.name} · {m.startDate.slice(0, 10)} 至{' '}
      {m.endDate?.slice(0, 10)}
    </>
  );
  return (
    <>
      <section className={apartmentHeaderClasses}>
        <h2>{m.apartment?.name}</h2>
        <p>
          {m.startDate.slice(0, 10)} 至 {m.endDate?.slice(0, 10)}
        </p>
      </section>
      <Card>
        <Info label="实际接管">{m.takenOverAt?.slice(0, 10) ?? '待确认'}</Info>
        <Info label="房东">{m.landlord?.name}</Info>
        <Info label="每期租金">
          {{ MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' }[m.rentCycle]}{' '}
          {money(m.rentAmount)}
        </Info>
        <Info label="付款日">
          {m.paymentDay} 日 · 下次出账 {m.nextBillingDate?.slice(0, 10) ?? '—'}
        </Info>
        <Info label="递增">
          {m.escalations
            ?.map(
              (e) =>
                '第 ' +
                e.startCycle +
                ' 期起 +' +
                (e.type === 'RATE'
                  ? Number((e.value * 100).toFixed(4)) + '%'
                  : money(e.value)),
            )
            .join('，') || '无递增'}
        </Info>
        <Info label="房东押金">{money(m.depositAmount)}</Info>
        {ended && (
          <Info label="已退出">
            收入 {money(m.exitIncome ?? 0)} · 支出 {money(m.exitExpense ?? 0)}
          </Info>
        )}
      </Card>
      <ActionGrid
        items={[
          ...tasks.map(({ icon, label }) => ({
            id: label,
            icon,
            label,
            onClick: () => setOpenTask(label),
          })),
          ...links,
        ]}
      />
      {current &&
        createPortal(
          <Drawer title={current.label} onBack={close} onClose={close}>
            <div className="tw:grid tw:gap-md tw:wrap-anywhere">
              <div className="tw:text-caption tw:text-secondary">{subject}</div>
              {current.render(close)}
            </div>
          </Drawer>,
          document.body,
        )}
    </>
  );
}
