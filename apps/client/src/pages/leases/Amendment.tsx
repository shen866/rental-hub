import {
  leasesControllerAmendRent,
  leasesControllerPreviewAmendment,
  type LeaseAmendmentDto,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Brief, OperationError } from '../../components/business';
import {
  DrawerFooter,
  Button,
  DateField,
  FieldStack,
  FormItem,
  FormStack,
  Info,
  Note,
  TextInput,
  useDrawerBusy,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { read } from '@rental-hub/frontend/read';
import { useDrawerStep } from '../../components/business';

/** 先校验实际生效日期，再携带该日期确认变更。 */
export function Amendment({
  lease,
  monthlyRent,
  title,
  apartmentId,
  today,
  done,
}: {
  lease: LeaseDetailResponseDto;
  monthlyRent: number;
  title: string;
  apartmentId: string;
  today: string;
  done: () => void;
}) {
  const { scope } = useScope();
  const { id } = lease;
  const end = lease.endDate?.slice(0, 10);
  const months = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[lease.rentCycle];
  const [requestedDay, requestDay] = useState(today);
  const [rentInput, setRent] = useState(String(monthlyRent));
  const [nextEnd, setEnd] = useState(end ?? '');
  const changeRent = Number(rentInput) !== monthlyRent;
  const changed = changeRent || nextEnd !== (end ?? '');
  const preview = useMutation({
    mutationFn: async (input: LeaseAmendmentDto) => {
      const { data } = await leasesControllerPreviewAmendment(
        id,
        input,
        (await scope.enter(apartmentId)).request,
      );
      return { ...input, expectedEffectiveDate: data.effectiveDate };
    },
  });
  const save = useMutation({
    mutationFn: async (input: LeaseAmendmentDto) =>
      leasesControllerAmendRent(
        id,
        input,
        (await scope.enter(apartmentId)).request,
      ),
    onSuccess: done,
  });
  useDrawerBusy(preview.isPending || save.isPending);
  const draft = preview.data;
  useDrawerStep(draft ? 1 : undefined);
  /** 月租转成合同周期金额，试算和提交使用同一版本。 */
  function calculate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const rent = Number(rentInput);
    if (!changed || preview.isPending || save.isPending) return;
    preview.mutate({
      effectiveDate: changeRent ? read(form, 'date') : today,
      rentAmount: changeRent
        ? (Math.round(rent * 100) * months) / 100
        : undefined,
      endDate: nextEnd && nextEnd !== end ? nextEnd : undefined,
      reason: read(form, 'reason'),
      leaseRevision: lease.updatedAt,
      cancelCheckoutDate: lease.checkoutPlan?.terminateDate,
    });
  }
  return (
    <>
      <OperationError error={preview.error ?? save.error} />
      <Brief
        title={title}
        detail={'原月租 ' + money(monthlyRent) + ' · 到期 ' + (end ?? '不定期')}
      />
      {lease.checkoutPlan && (
        <Note>
          确认变更将取消 {lease.checkoutPlan.terminateDate} 的退房预约。
        </Note>
      )}
      {draft && (
        <>
          <div>
            <Info label={draft.rentAmount ? '月租生效日期' : '租期生效日期'}>
              {draft.expectedEffectiveDate}
            </Info>
            <Info label="变更后月租">
              {money(
                draft.rentAmount ? draft.rentAmount / months : monthlyRent,
              )}
            </Info>
            <Info label="变更后到期日">{draft.endDate ?? end ?? '不定期'}</Info>
            {draft.endDate && draft.rentAmount != null && (
              <Info label="租期生效时间">确认后立即生效</Info>
            )}
            <Info label="变更原因">{draft.reason}</Info>
          </div>
          <DrawerFooter>
            <strong>
              月租差额{' '}
              {money(
                draft.rentAmount ? draft.rentAmount / months - monthlyRent : 0,
              )}
            </strong>
            <Button
              disabled={save.isPending}
              onClick={() => save.mutate(draft)}
            >
              确认变更
            </Button>
            <Button
              appearance="link"
              disabled={save.isPending}
              onClick={() => {
                preview.reset();
                save.reset();
              }}
            >
              返回修改
            </Button>
          </DrawerFooter>
        </>
      )}
      <FormStack
        step
        className="tw:mt-md"
        hidden={!!draft}
        onSubmit={calculate}
      >
        <FieldStack disabled={preview.isPending}>
          <TextInput
            decimal
            label="变更后月租"
            name="rent"
            min={0.01}
            value={rentInput}
            onChange={(e) => setRent(e.target.value)}
            required
          />
          {changeRent && (
            <FormItem
              label="月租约定变更日"
              help="从约定日或之后首个未出账的完整账期起执行，试算后显示实际生效日。"
            >
              <DateField
                name="date"
                label="月租约定变更日"
                value={requestedDay}
                onChange={requestDay}
                min={today}
                required
              />
            </FormItem>
          )}
          <FormItem
            label="变更后到期日"
            help="确认后立即更新租期，已出账费用不变。"
          >
            <DateField
              name="end"
              label="变更后到期日"
              value={nextEnd}
              onChange={setEnd}
              min={today}
              required={!!end}
            />
          </FormItem>
          <TextInput
            label="变更原因"
            name="reason"
            pattern=".*\S.*"
            required
            maxLength={500}
          />
          {!changed && <small role="status">请修改月租或到期日</small>}
          <DrawerFooter>
            <Button type="submit" disabled={!changed}>
              试算变更
            </Button>
          </DrawerFooter>
        </FieldStack>
      </FormStack>
    </>
  );
}
