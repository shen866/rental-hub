import {
  pendingCash,
  type OperatingApartmentDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { methods, OperationError } from '../../components/business';
import {
  Button,
  Card,
  Disclosure,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';
import { money } from '../../lib/money';

/**
 * 原交易核对。收付款后未能确认结果。
 * 传原公寓成员 member，在原范围核对交易，重试时沿用原请求标识。
 * 仅在原会员的公寓中核对。查无记录时不创建新请求号。
 *
 * @example
 * ```tsx
 * <CashRecovery member={member} />
 * ```
 */
export default function CashRecovery({
  member,
}: {
  member: OperatingApartmentDto;
}) {
  const { scope, refresh, can, label } = useScope();
  const { membershipId, apartmentId } = member;
  const success = useSuccess();
  function resolved() {
    success('已核对原交易');
    refresh();
  }
  const check = useMutation({
    onSuccess: ({ matched }) => {
      if (matched) resolved();
    },
    mutationFn: async () => {
      const target = await scope.enter(apartmentId);
      return target.cash.reconcile();
    },
  });
  const retry = useMutation({
    onSuccess: resolved,
    mutationFn: async () => {
      const target = await scope.enter(apartmentId);
      const { receipt, matched } = await target.cash.reconcile();
      if (matched) return;
      if (
        receipt.kind === 'collection' &&
        check.data?.receipt.kind === 'collection' &&
        receipt.requestId === check.data.receipt.requestId
      )
        await target.cash.collect(receipt);
      else throw Error('交易已变化');
    },
  });
  const reopen = useMutation({
    mutationFn: async (attempt: string) => {
      const target = await scope.enter(apartmentId);
      await target.cash.reopen(attempt);
    },
    onSuccess: refresh,
  });
  useDrawerBusy(check.isPending || retry.isPending || reopen.isPending);
  const pending = pendingCash(membershipId);
  if (!pending) return null;
  const { receipt } = pending;
  return (
    <Card as="section" stack role="alert">
      <strong>
        {label(member.apartmentId, member.name)} ·{' '}
        {
          {
            posting: receipt.kind === 'posting' ? receipt.operation : '',
            collection: '收款',
            booking: '预订定金',
            transfer: '换房',
            settlement: '退房结算',
          }[receipt.kind]
        }
        结果待核对
      </strong>
      <span>
        {money(receipt.amount)}{' '}
        {'method' in receipt && receipt.method && methods[receipt.method]}
      </span>
      <Disclosure
        key={'requestId' in receipt ? receipt.requestId : receipt.leaseId}
        summary="查看核对编号"
        summaryVariant="compact"
      >
        <small className="tw:wrap-anywhere tw:select-all">
          {'requestId' in receipt
            ? '请求号 ' + receipt.requestId
            : '租约 ' + receipt.leaseId}
        </small>
      </Disclosure>
      <Button
        appearance="link"
        disabled={check.isPending || retry.isPending || reopen.isPending}
        onClick={() => check.mutate()}
      >
        核对原交易
      </Button>
      {check.data && !check.data.matched && (
        <>
          <small>尚未查到对应记录，请确认原交易状态，不要重复收付。</small>
          {receipt.kind === 'posting' && (
            <small>请回到原单，按原金额和方式重试。</small>
          )}
          {receipt.kind === 'booking' && (
            <small>在房源中选择原房间，按原资料和金额重新预订。</small>
          )}
          {'attempt' in receipt && can(apartmentId, 'lease:manage') && (
            <Button
              appearance="link"
              disabled={reopen.isPending || check.isPending}
              onClick={() => reopen.mutate(receipt.attempt)}
            >
              核实租约并重新准备结算
            </Button>
          )}
          {receipt.kind === 'collection' &&
            can(apartmentId, 'payment:collect') && (
              <Button
                appearance="link"
                disabled={retry.isPending || check.isPending}
                onClick={() => retry.mutate()}
              >
                重试原收款
              </Button>
            )}
        </>
      )}
      <OperationError error={check.error ?? retry.error ?? reopen.error} />
    </Card>
  );
}
