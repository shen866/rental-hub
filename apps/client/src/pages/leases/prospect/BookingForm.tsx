import type { RoomReselection } from '../useRecruitSelection';
import type { useTaskDraft } from '../../../components/business/useTaskDraft';
import { paymentMethod } from '../../../components/business/payment';
import {
  bookingsControllerChange,
  bookingsControllerReserve,
  pendingCash,
  type PaymentMethod,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { ContactFields } from '../../../components/business/ContactFields';
import { useScope } from '../../../auth/useScope';
import {
  PaymentMethodField,
  OperationError,
  useDrawerStep,
} from '../../../components/business';
import {
  DrawerFooter,
  Button,
  DateField,
  FormItem,
  FormStack,
  Info,
  shiftDay,
  TextInput,
  useDrawerBusy,
} from '../../../components/ui';
import { money } from '../../../lib/money';
import { read } from '../../../lib/read';
import { SelectedRoom } from '../SelectedRoom';
import { RoomBrief } from '../RoomBrief';
import { type ProspectProps, useProspectRoom } from './prospectData';

/** 新增预订需核对定金，修改时使用原预订版本。 */
export function BookingForm({
  room,
  reselect,
  taskDraft,
  profile,
  booking,
  visit,
  today,
  finish,
}: Pick<
  ProspectProps,
  'room' | 'profile' | 'booking' | 'visit' | 'today' | 'finish'
> & {
  reselect?: RoomReselection;
  taskDraft: ReturnType<typeof useTaskDraft>;
}) {
  const { scope, can } = useScope();
  const { roomId, apartmentId: id } = room;
  const { title, roomDescription, rent } = useProspectRoom(room, profile);
  const member = scope.apartments.find((a) => a.apartmentId === id);
  const [requestId] = useState(() => crypto.randomUUID());
  const [draft, review] = useState<FormData>();
  const [method, setMethod] = useState<PaymentMethod>();
  const person = booking ?? visit;
  const initial = person ?? reselect?.contact;
  const { previous } = taskDraft;
  useLayoutEffect(() => {
    if (!draft) return;
    previous.current = () => review(undefined);
    return () => {
      previous.current = null;
    };
  }, [draft, previous]);
  useDrawerStep(draft ? 'last' : undefined);
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const target = await scope.enter(id);
      const r = target.request;
      const contactName = read(f, 'name') || person?.contactName;
      const phone = read(f, 'phone') || person?.phone;
      const input = {
        contactName,
        phone,
        checkInDate: read(f, 'date'),
        note: read(f, 'note'),
      };
      if (booking) {
        await bookingsControllerChange(
          booking.id,
          { ...input, revision: booking.revision },
          r,
        );
        return '已修改预订';
      }
      const data = { ...input, roomId, visitId: visit?.id, requestId };
      const depositAmount = Number(f.get('amount'));
      if (depositAmount) {
        if (pendingCash(member.membershipId)) throw new PendingBookingPayment();
        await target.cash.book({
          ...data,
          depositAmount,
          depositMethod: paymentMethod(f),
        });
      } else await bookingsControllerReserve(data, r);
      return '已新增预订';
    },
    onSuccess: finish,
  });
  useDrawerBusy(save.isPending);
  return (
    <>
      {reselect?.picker}
      <FormStack
        onEdit={taskDraft.edit}
        onChange={reselect?.update}
        hidden={!!reselect?.picker || !!draft}
        step
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          if (!booking) review(data);
          else save.mutate(data);
        }}
      >
        <SelectedRoom
          change={reselect?.change}
          title={title}
          profile={profile}
        />
        <ContactFields
          label="联系人"
          name={initial?.contactName}
          phone={initial?.phone}
        />
        <FormItem label="预计入住">
          <DateField
            label="预计入住"
            name="date"
            required
            min={today}
            defaultValue={booking?.checkInDate ?? shiftDay(today, 6)}
          />
        </FormItem>
        {booking ? (
          <Info label="已收定金">{money(booking.depositAmount ?? 0)}</Info>
        ) : (
          <TextInput
            label="应收定金（元）"
            name="amount"
            onChange={() => setMethod(undefined)}
            required
            type="number"
            min="0"
            max={can(id, 'payment:collect') ? 9999999999.99 : 0}
            defaultValue="0"
            step="0.01"
          />
        )}
        <TextInput
          multiline
          rows={2}
          label="预订备注"
          name="note"
          maxLength={500}
          defaultValue={booking?.note ?? ''}
        />
        <DrawerFooter>
          <Button type="submit" disabled={save.isPending}>
            {booking ? '保存预订' : '核对预订'}
          </Button>
        </DrawerFooter>
      </FormStack>
      {draft && (
        <FormStack
          step
          onSubmit={(e) => {
            e.preventDefault();
            draft.set('method', read(new FormData(e.currentTarget), 'method'));
            save.mutate(draft);
          }}
        >
          <RoomBrief
            title={title}
            description={roomDescription + ' · 挂牌月租 ' + rent}
          />
          <div>
            {[
              ['联系人', 'name'],
              ['手机号', 'phone'],
              ['预计入住', 'date'],
              ['预订备注', 'note'],
            ].map(([k, n]) => (
              <Info key={n} label={k}>
                {read(draft, n) || '—'}
              </Info>
            ))}
            <Info label="应收定金">{money(Number(draft.get('amount')))}</Info>
          </div>
          {Number(draft.get('amount')) > 0 && (
            <PaymentMethodField
              label="收款方式"
              defaultValue={method}
              onChange={setMethod}
            />
          )}
          <DrawerFooter>
            <Button
              type="button"
              appearance="link"
              onClick={() => review(undefined)}
              disabled={save.isPending}
            >
              返回修改
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {Number(draft.get('amount')) > 0
                ? '确认已收定金并预订'
                : '确认预订'}
            </Button>
          </DrawerFooter>
        </FormStack>
      )}
      {!reselect?.picker &&
        (save.error instanceof PendingBookingPayment ? (
          <p role="alert">请先核对上次收款结果，再收取新的定金。</p>
        ) : (
          <OperationError error={save.error} />
        ))}
    </>
  );
}
class PendingBookingPayment extends Error {}
