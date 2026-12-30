import { masterLeasesControllerRemove } from '@rental-hub/api-client';
import { DeleteRecord, PendingRentChange } from '../../components/business';
import { ApartmentExit } from './ApartmentExit';
import { UtilityMeter } from '../expenses/UtilityMeter';
import {
  masterLeasesControllerGetById,
  masterLeasesControllerGetDeposit,
} from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { businessDay, today } from '../../lib/today';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useApartmentLabel } from '../../auth/useApartmentLabel';
import { useScope } from '../../auth/useScope';
import { apartmentHeaderClasses } from '../../components/business/styles';
import { Notice } from '../../components/business';
import {
  ActionGrid,
  Drawer,
  type Action,
  Card,
  Info,
  LoadingState,
} from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { ConfirmTakeover } from './ConfirmTakeover';
import { termTitles, ContractTerms, type TermsTask } from './ContractTerms';

type TaskId =
  | `correct-${string}`
  | `cancel-${string}`
  | 'amend'
  | 'edit'
  | 'renew'
  | 'takeover'
  | 'exit'
  | 'meter'
  | 'deposit'
  | 'history';
type Task = Pick<Action, 'icon' | 'label'> & {
  id: TaskId;
  render: (close: () => void) => ReactNode;
};

/** 从合同回看房东押金流水和退出结算。退出涉及整栋及所有在履租约。 */
export function ContractDetail({
  id,
  item,
  removed,
}: {
  id: string;
  item: string;
  removed?: () => void;
}) {
  const navigate = useNavigate();
  const { can } = useScope();
  const apartmentName = useApartmentLabel(id);
  const [openTask, setOpenTask] = useState<TaskId>();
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
  if (!m)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  const tasks: Task[] = [];
  const links: Action[] = [];
  const manage = can(id, 'master_lease:manage');
  const ended = m.performanceStatus === 'ENDED';
  const operating =
    m.performanceStatus === 'OPERATING' && m.status === 'ACTIVE';
  const terms = (task: TermsTask, icon: Action['icon']) =>
    tasks.push({
      id: task,
      label: termTitles[task],
      icon,
      render: (close) => (
        <ContractTerms id={id} m={m} task={task} done={close} />
      ),
    });
  const pending = (m.rentChanges ?? []).filter(
    (c) =>
      !c.cancelledAt &&
      c.effectiveDate > today() &&
      (!m.nextBillingDate || c.effectiveDate >= m.nextBillingDate.slice(0, 10)),
  );
  if (manage && operating) {
    for (const change of pending) {
      for (const cancel of [false, true]) {
        if (!cancel && change.rentCycle && change.rentCycle !== 'MONTHLY')
          continue;
        tasks.push({
          id: cancel ? `cancel-${change.id}` : `correct-${change.id}`,
          label:
            (cancel ? '撤销变更' : '更正变更') +
            (pending.length > 1 ? ' · ' + change.effectiveDate : ''),
          icon: cancel ? 'Cancel' : 'EditS',
          render: (close) => (
            <PendingRentChange
              kind="landlord"
              change={change}
              apartmentId={id}
              contractId={item}
              cycle={m.rentCycle}
              cancel={cancel}
              done={close}
            />
          ),
        });
      }
    }
    terms('amend', 'Terms');
    terms('renew', 'Loop');
  }
  if (manage && !ended && can(id, 'expense:manage')) terms('edit', 'EditS');
  if (manage && m.performanceStatus === 'AWAITING_TAKEOVER')
    links.push({
      id: 'takeover',
      label: '确认接管',
      primary: true,
      icon: 'Handover',
      onClick: () => setOpenTask('takeover'),
    });
  tasks.push(
    {
      id: 'deposit',
      label: '房东押金',
      icon: 'Bankcard',
      render: () => (
        <>
          <h3>房东押金 · {money(m.depositAmount)}</h3>
          {deposit.error && (
            <Notice
              error={deposit.error}
              busy={deposit.isFetching}
              retry={() => void deposit.refetch()}
            />
          )}
          {deposit.isLoading && <LoadingState>正在读取房东押金…</LoadingState>}
          {d && (
            <>
              <p>
                已付 {money(d.paidAmount)} · 已收回 {money(d.refundedAmount)} ·
                抵扣 {money(d.deductedAmount)}
              </p>
              {d.transactions.map((t) => (
                <small key={t.id}>
                  {businessDay(t.paidAt)} ·{' '}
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
      id: 'history',
      label: '办理记录',
      icon: 'History',
      render: () => (
        <Card stack>
          <h3>办理记录</h3>
          <small>{m.createdAt && businessDay(m.createdAt)} 签订合同</small>
          {m.takenOverAt && (
            <small>{businessDay(m.takenOverAt)} 确认接管</small>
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
              {businessDay(c.createdAt)} 录入更正 · {c.reason} ·{' '}
              {money(c.before)} → {money(c.after)}
            </small>
          ))}
          {m.terminatedAt && (
            <small>{businessDay(m.terminatedAt)} 退出经营</small>
          )}
        </Card>
      ),
    },
  );
  if (!ended && can(id, 'master_lease:exit')) {
    if (openTask === 'exit')
      return createPortal(
        <ApartmentExit
          id={id}
          contract={item}
          close={() => setOpenTask(undefined)}
        />,
        document.body,
      );
    links.push({
      id: 'exit',
      label: '退出经营',
      danger: true,
      icon: 'End',
      onClick: () => setOpenTask('exit'),
    });
  }
  if (can(id, 'expense:view')) {
    links.push({
      id: 'meter',
      label: '公寓总表',
      icon: 'Meter',
      onClick: () => setOpenTask('meter'),
    });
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
  if (can(id, 'expense:view') && openTask === 'meter')
    return (
      <UtilityMeter
        id={id}
        contract={item}
        close={() => setOpenTask(undefined)}
      />
    );
  const current = tasks.find((task) => task.id === openTask);
  const close = () => setOpenTask(undefined);
  const subject = (
    <>
      {apartmentName} · {m.landlord?.name ?? '房东未登记'} ·{' '}
      {m.startDate.slice(0, 10)} 至 {m.endDate?.slice(0, 10)}
    </>
  );
  return (
    <>
      <section className={apartmentHeaderClasses}>
        <h2>{apartmentName}</h2>
        <p>
          {m.startDate.slice(0, 10)} 至 {m.endDate?.slice(0, 10)}
        </p>
      </section>
      <Card className="tw:mt-card-gap">
        <Info label="实际接管">
          {m.takenOverAt ? businessDay(m.takenOverAt) : '待确认'}
        </Info>
        <Info label="房东">{m.landlord?.name ?? '房东未登记'}</Info>
        <Info label="每期租金">
          {{ MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' }[m.rentCycle]}{' '}
          {money(m.rentAmount)}
        </Info>
        {pending.map((change) => (
          <Info key={change.id} label="待生效变更">
            {change.effectiveDate} · {change.reason}
          </Info>
        ))}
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
          ...tasks.map(({ id: taskId, icon, label }) => ({
            id: taskId,
            danger: taskId.startsWith('cancel-'),
            icon,
            label,
            onClick: () => setOpenTask(taskId),
          })),
          ...links,
        ]}
      >
        {' '}
        {removed && (
          <DeleteRecord
            trigger="grid"
            apartmentId={id}
            title="删除拿房合同"
            subject={
              (m.landlord?.name ?? '房东') +
              ' · ' +
              m.startDate.slice(0, 10) +
              ' 起'
            }
            target={item}
            impact="将清除合同、接管记录、房东押金、应付及付款、关联租约和后续续租换房合同及账务，可能改变整栋经营状态。房东档案保留。"
            remove={(r) => masterLeasesControllerRemove(item, r)}
            done={removed}
          />
        )}
      </ActionGrid>
      {manage &&
        openTask === 'takeover' &&
        createPortal(
          <ConfirmTakeover id={id} item={item} close={close} />,
          document.body,
        )}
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
