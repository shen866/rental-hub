import { depositEntry } from './depositEntry';
import { paymentMethod } from '../../components/business/payment';
import { type LeasePanel } from './leasePanels';
import {
  leaseChargesControllerIssue,
  leaseChargesControllerManageDeposit,
  leaseChargesControllerReturnKeys,
  leaseChargesControllerSummary,
  type LeaseDetailResponseDto,
  type PaymentMethod,
  type RoomDepositSummaryDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { businessDay } from '../../lib/today';
import { useScope } from '../../auth/useScope';
import {
  PaymentMethodField,
  methods,
  Notice,
  OperationError,
} from '../../components/business';
import {
  DrawerFooter,
  Button,
  Card,
  Flex,
  FormStack,
  ActionGrid,
  type Action,
  TextInput,
  useDrawerBusy,
  useSuccess,
  Empty,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { read } from '@rental-hub/frontend/read';
import { useRead } from '../../auth/useRead';
import { labels, depositKinds, type Kind } from './depositPanels';

type Draft = {
  kind: Kind;
  requestId: string;
  amount: number;
  quantity: number;
  method?: PaymentMethod;
  note: string;
  expectedBalance: number;
  expectedDueAmount: number;
};
/** 核对时冻结金额和请求号，重试使用同一笔指令。 */
export default function Deposits({
  lease,
  panel,
  open,
  apartmentId,
  summary,
  changed,
}: {
  lease: LeaseDetailResponseDto;
  panel: LeasePanel;
  open: (panel: LeasePanel) => void;
  apartmentId: string;
  summary?: RoomDepositSummaryDto;
  changed: () => Promise<void>;
}) {
  const { can, scope, label } = useScope();
  const { id } = lease;
  const apartment = label(
    apartmentId,
    scope.apartments.find((a) => a.apartmentId === apartmentId)?.name ?? '',
  );
  const manage =
    lease.canSettle &&
    can(apartmentId, 'lease:manage') &&
    can(apartmentId, 'bill:manage');
  const collect = manage && can(apartmentId, 'payment:collect');
  const refund = manage && can(apartmentId, 'payment:refund');
  const keys = useRead(
    apartmentId,
    ['keys', id],
    (r) => leaseChargesControllerSummary(id, r),
    can(apartmentId, 'bill:view'),
  );
  const kind = depositKinds.find((k) => k === panel);
  const [draft, review] = useState<Draft>();

  const success = useSuccess();
  const save = useMutation({
    mutationFn: async (input: Draft) => {
      const { request } = await scope.enter(apartmentId);
      const {
        kind,
        requestId,
        quantity,
        amount,
        method,
        note,
        expectedBalance,
        expectedDueAmount,
      } = input;
      const cash = { amount, requestId, method, note };
      if (kind === 'ISSUE' || kind === 'RETURN') {
        const post =
          kind === 'ISSUE'
            ? leaseChargesControllerIssue
            : leaseChargesControllerReturnKeys;
        await post(id, { ...cash, quantity }, request);
      } else
        await leaseChargesControllerManageDeposit(
          id,
          { ...cash, type: kind, expectedBalance, expectedDueAmount },
          request,
        );
    },
    onSuccess: async (_, input) => {
      success(labels[input.kind] + '已登记 · ' + money(input.amount));
      await changed();
      await keys.refetch();
      open('deposit');
    },
  });
  useDrawerBusy(save.isPending);
  const balance = summary?.balance ?? 0;
  const unpaid = summary?.unpaidAmount ?? 0;
  const keyBalance = keys.data?.keyDepositBalance ?? 0;
  const holding = keys.data?.keyHolding;
  const canReturnKeys = refund && (holding !== 0 || keyBalance > 0);
  const key = kind === 'ISSUE' || kind === 'RETURN';
  const limit =
    kind === 'REFUND'
      ? balance
      : kind === 'DEDUCT'
        ? Math.min(balance, unpaid)
        : kind === 'RETURN'
          ? keyBalance
          : undefined;
  const due = summary?.depositDueAmount ?? 0;
  const deductible = Math.min(balance, unpaid);
  const context =
    apartment +
    ' · ' +
    lease.room.roomNo +
    ' · ' +
    (lease.tenant.name ?? '未登记姓名');
  const available = {
    CHARGE: collect,
    REFUND: refund && balance > 0,
    DEDUCT: refund && deductible > 0,
    ISSUE: collect && !!keys.data,
    RETURN: canReturnKeys && !!keys.data,
  };
  const icons = {
    CHARGE: 'Charge',
    REFUND: 'Outgo',
    DEDUCT: 'Bill',
    ISSUE: 'Key',
    RETURN: 'Handover',
  } as const;
  const actions: Action[] = summary
    ? depositKinds
        .filter((k) => available[k])
        .map((k) => ({
          id: k,
          icon: icons[k],
          danger: k === 'REFUND' || k === 'DEDUCT',
          label:
            k === 'CHARGE' ? '收押金' : k === 'REFUND' ? '退押金' : labels[k],
          onClick: () => open(k),
        }))
    : [];
  actions.push({
    id: 'history',
    icon: 'History',
    label: '押金记录',
    onClick: () => open('depositHistory'),
  });
  const canSubmit = kind && available[kind] && !!summary;
  return (
    <>
      {keys.error && (
        <Notice
          error={keys.error}
          busy={keys.isFetching}
          retry={() => void keys.refetch()}
        />
      )}
      <OperationError error={save.error} />
      {draft && (
        <Card as="section" stack>
          <h3>核对金额</h3>
          <p>{context}</p>
          <strong>
            {labels[draft.kind]} {money(draft.amount)}
          </strong>
          {draft.quantity > 0 && <p>钥匙 {draft.quantity} 把</p>}
          {draft.method && <p>{methods[draft.method]}</p>}
          {draft.kind === 'DEDUCT' && (
            <p>按到期顺序抵扣待收费用，不产生现金流水。</p>
          )}
          <p>
            办理后{key ? '钥匙' : '房租'}押金余额{' '}
            {money(
              (key ? keyBalance : draft.expectedBalance) +
                (draft.kind === 'CHARGE' || draft.kind === 'ISSUE'
                  ? draft.amount
                  : -draft.amount),
            )}
          </p>
          <p>{draft.note}</p>
          <DrawerFooter>
            <Button
              disabled={save.isPending || !canSubmit}
              onClick={() => save.mutate(draft)}
            >
              确认{labels[draft.kind]}
            </Button>
            <Button
              appearance="link"
              disabled={save.isPending}
              onClick={() => {
                review(undefined);
                save.reset();
                void changed();
                void keys.refetch();
              }}
            >
              返回修改
            </Button>
          </DrawerFooter>
        </Card>
      )}
      {kind && canSubmit && summary && (
        <div hidden={!!draft}>
          <Card stack>
            <p className="tw:text-caption tw:text-secondary tw:wrap-anywhere">
              {context}
            </p>
            <p>
              {key ? '钥匙' : '房租'}押金余额{' '}
              {money(key ? keyBalance : balance)}
            </p>
            {kind === 'CHARGE' && (
              <p>押金账单待收 {money(due)}，超出部分将新增押金账单。</p>
            )}
            {kind === 'REFUND' && (
              <p>将实际退款给租客，最多可退 {money(balance)}。</p>
            )}
            {key && (
              <p>
                登记{kind === 'ISSUE' ? '发给租客' : '从租客收回'}
                的钥匙数量，无押金收付时金额填 0。
              </p>
            )}
            <FormStack
              hidden={!!draft}
              key={kind}
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const amount = Number(form.get('amount'));
                review({
                  kind,
                  amount,
                  requestId: crypto.randomUUID(),
                  quantity: Number(form.get('quantity')),
                  method:
                    amount && kind !== 'DEDUCT'
                      ? paymentMethod(form)
                      : undefined,
                  note: read(form, 'note').trim(),
                  expectedBalance: balance,
                  expectedDueAmount:
                    kind === 'CHARGE'
                      ? (summary.depositDueAmount ?? 0)
                      : unpaid,
                });
              }}
            >
              {key && (
                <TextInput
                  label="钥匙数量"
                  type="number"
                  name="quantity"
                  min={kind === 'ISSUE' ? 1 : 0}
                  max={kind === 'RETURN' ? (holding ?? undefined) : undefined}
                  required
                  defaultValue={kind === 'RETURN' ? (holding ?? 0) : 1}
                />
              )}
              <TextInput
                decimal
                label={
                  {
                    CHARGE: '实收押金（元）',
                    REFUND: '实退押金（元）',
                    DEDUCT: '抵扣金额（元）',
                    ISSUE: '收取钥匙押金（元）',
                    RETURN: '退还钥匙押金（元）',
                  }[kind]
                }
                name="amount"
                min={key ? 0 : 0.01}
                max={limit}
                step={0.01}
                required
                defaultValue={
                  limit ??
                  (kind === 'CHARGE'
                    ? summary.depositDueAmount || undefined
                    : undefined)
                }
              />
              {kind === 'DEDUCT' ? (
                <small>
                  最多抵扣 {money(limit ?? 0)} · 按到期顺序抵扣，不含押金账单
                </small>
              ) : (
                <PaymentMethodField
                  label={
                    kind === 'CHARGE' || kind === 'ISSUE'
                      ? '收款方式'
                      : '退款方式'
                  }
                />
              )}
              <TextInput label="说明" name="note" maxLength={300} />
              <DrawerFooter>
                <Button type="submit">核对金额</Button>
              </DrawerFooter>
            </FormStack>
          </Card>
        </div>
      )}
      {kind && !canSubmit && !draft && (
        <DrawerFooter>
          <Button onClick={() => open('deposit')}>返回押金详情</Button>
        </DrawerFooter>
      )}
      {panel === 'deposit' && (
        <>
          {summary ? (
            <section
              data-drawer-surface=""
              className="tw:bg-fin tw:rounded-card tw:p-card-pad tw:text-inverse tw:tabular-nums tw:wrap-anywhere"
            >
              <Flex align="center" justify="space-between" gap="sm" wrap>
                <h2 className="tw:text-xl tw:font-semibold">
                  {lease.tenant.name ?? '未登记姓名'}
                </h2>
                <span className="tw:text-caption tw:text-inverse/85">
                  {lease.ref}
                </span>
              </Flex>
              <p className="tw:text-caption tw:text-inverse/85">
                {apartment} · {lease.room.roomNo}
              </p>
              <div className="tw:grid tw:grid-cols-2 tw:gap-sm tw:my-md tw:py-md tw:border-y tw:border-inverse/20">
                <div>
                  <p className="tw:text-caption tw:text-inverse/85">
                    房租押金余额
                  </p>
                  <strong className="tw:text-lg">{money(balance)}</strong>
                </div>
                <div>
                  <p className="tw:text-caption tw:text-inverse/85">
                    房租押金待收
                  </p>
                  <strong className="tw:text-lg">{money(due)}</strong>
                </div>
              </div>
              <Flex direction="column" gap="sm">
                <Flex justify="space-between">
                  <span>约定房租押金</span>
                  <b>{money(lease.depositAmount)}</b>
                </Flex>
                {deductible > 0 && (
                  <Flex justify="space-between">
                    <span>可抵扣账单</span>
                    <b>{money(deductible)}</b>
                  </Flex>
                )}
                {keys.data && (
                  <>
                    <Flex justify="space-between">
                      <span>钥匙押金余额</span>
                      <b>{money(keyBalance)}</b>
                    </Flex>
                    <Flex justify="space-between">
                      <span>租客持有钥匙</span>
                      <b>{holding == null ? '数量未知' : holding + ' 把'}</b>
                    </Flex>
                  </>
                )}
              </Flex>
            </section>
          ) : (
            <p role="status">暂未获取押金余额</p>
          )}
          <ActionGrid items={actions} />
        </>
      )}
      {panel === 'depositHistory' && (
        <Flex direction="column" gap="card-gap">
          <Card stack>
            <h3>{context}</h3>
            {!lease.deposits.length && <Empty>暂无押金记录</Empty>}
            {lease.deposits.map((d) => (
              <Flex
                direction="column"
                gap="sm"
                className="tw:mt-md tw:wrap-anywhere"
                key={d.id}
              >
                <strong>{d.type === 'ROOM' ? '房租押金' : '钥匙押金'}</strong>
                <small>
                  已收 {money(d.paidAmount)} · 抵扣 {money(d.deductedAmount)} ·
                  已退 {money(d.refundedAmount)}
                </small>
                {d.transactions?.map((t) => {
                  const entry = depositEntry(t);
                  return (
                    <p key={t.id}>
                      {new Date(t.createdAt).toLocaleDateString('zh-CN', {
                        timeZone: 'Asia/Shanghai',
                      })}{' '}
                      · {entry.action} {money(entry.amount)}{' '}
                      {t.method && methods[t.method]} {t.note}
                    </p>
                  );
                })}
              </Flex>
            ))}
          </Card>
          {keys.data && keys.data.keyRecords.length > 0 && (
            <Card stack>
              <h3>钥匙交接记录</h3>
              {keys.data.keyRecords.map((r) => (
                <p key={r.id}>
                  {businessDay(r.createdAt)} ·{' '}
                  {r.action === 'ISSUE' ? '发放' : '收回'} {r.quantity} 把 ·{' '}
                  {money(r.amount)} {r.reversed ? '已冲回' : r.note}
                </p>
              ))}
            </Card>
          )}
        </Flex>
      )}
    </>
  );
}
