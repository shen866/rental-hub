import { Card } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Controls';
import { useMutation } from '@tanstack/react-query';
import {
  pendingCash,
  type OperatingApartmentDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import ActionError from '../../components/business/ActionError';
import { methods } from './MethodField';

/** 仅在原会员的公寓中核对。查无记录时不创建新请求号。 */
export default function CashRecovery({
  member,
}: {
  member: OperatingApartmentDto;
}) {
  const { scope, refresh, can, label } = useScope();
  const { membershipId, apartmentId } = member;
  const check = useMutation({
    mutationFn: async () => {
      const target = await scope.enter(apartmentId);
      return target.cash.reconcile();
    },
  });
  const retry = useMutation({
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
  const pending = pendingCash(membershipId);
  if (check.data?.matched || retry.isSuccess)
    return (
      <div role="status">
        已核对原交易
        <Button variant="link" onClick={refresh}>
          完成
        </Button>
      </div>
    );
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
      <small>
        {'requestId' in receipt
          ? '请求号 ' + receipt.requestId
          : '租约 ' + receipt.leaseId}
      </small>
      <Button
        variant="link"
        disabled={check.isPending || retry.isPending || reopen.isPending}
        onClick={() => check.mutate()}
      >
        核对原交易
      </Button>
      {check.data && !check.data.matched && (
        <>
          <small>尚未查到对应记录，请确认原交易状态，不要重复收付。</small>
          {receipt.kind === 'posting' && (
            <small>
              请在原单 {receipt.targetId} 按原金额和方式重试，沿用原交易标识。
            </small>
          )}
          {receipt.kind === 'booking' && (
            <small>
              在招租页选择原房间，按原资料和金额重新预订，将复用原请求号。
            </small>
          )}
          {'attempt' in receipt && can(apartmentId, 'lease:manage') && (
            <Button
              variant="link"
              disabled={reopen.isPending || check.isPending}
              onClick={() => reopen.mutate(receipt.attempt)}
            >
              核实租约并重新准备结算
            </Button>
          )}
          {receipt.kind === 'collection' &&
            can(apartmentId, 'payment:collect') && (
              <Button
                variant="link"
                disabled={retry.isPending || check.isPending}
                onClick={() => retry.mutate()}
              >
                使用原请求号重试
              </Button>
            )}
        </>
      )}
      <ActionError error={check.error ?? retry.error ?? reopen.error} />
    </Card>
  );
}
