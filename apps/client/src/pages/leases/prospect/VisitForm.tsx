import { visitsControllerCreate } from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { ContactFields } from '../../../components/business/ContactFields';
import { useScope } from '../../../auth/useScope';
import { OperationError } from '../../../components/business';
import {
  DrawerFooter,
  Button,
  DateField,
  FormItem,
  FormStack,
  Note,
  shiftDay,
  useDrawerBusy,
} from '../../../components/ui';
import { SelectedRoom } from '../SelectedRoom';
import { read } from '../../../lib/read';
import {
  localTime,
  type ProspectProps,
  useProspectRoom,
  updateVisit,
} from './prospectData';

/** 安排或调整带看，展示同房间的其他预约。 */
export function VisitForm({
  room,
  changeRoom,
  profile,
  visits = [],
  visit,
  today,
  finish,
}: Pick<
  ProspectProps,
  'room' | 'profile' | 'visits' | 'visit' | 'today' | 'finish'
> & { changeRoom?: () => void }) {
  const { scope } = useScope();
  const { title } = useProspectRoom(room, profile);
  const free = room.days[0].signing === 'DIRECT';
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const { request } = await scope.enter(room.apartmentId);
      const input = {
        contactName: read(f, 'name') || visit?.contactName,
        phone: read(f, 'phone') || visit?.phone,
        startsAt: new Date(read(f, 'time') + ':00+08:00').toISOString(),
      };
      if (visit) await updateVisit(room.roomId, visit, request, input);
      else
        await visitsControllerCreate(
          { ...input, roomId: room.roomId, note: '' },
          request,
        );
      return '已保存带看安排';
    },
    onSuccess: finish,
  });
  useDrawerBusy(save.isPending);
  const others = visits.filter((v) => v.id !== visit?.id);
  return (
    <>
      <FormStack
        step
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
      >
        <SelectedRoom change={changeRoom} title={title} profile={profile} />
        {!free && <Note>在租，请与在租租客确认时间。</Note>}
        {!!others.length && (
          <Note>
            已约时段 ·{' '}
            {others
              .map((v) => localTime(v.startsAt).replace('T', ' '))
              .join('、')}
          </Note>
        )}
        <ContactFields
          label="意向租客"
          name={visit?.contactName}
          phone={visit?.phone}
        />
        <FormItem label="带看时间">
          <DateField
            label="带看时间"
            name="time"
            withTime
            presets={['09:00', '10:30', '14:00', '16:30']}
            required
            defaultValue={
              visit
                ? localTime(visit.startsAt)
                : (localTime(new Date().toISOString()) >= today + 'T14:00'
                    ? shiftDay(today, 1)
                    : today) + 'T14:00'
            }
          />
        </FormItem>
        <DrawerFooter>
          <Button type="submit" disabled={save.isPending}>
            保存安排
          </Button>
        </DrawerFooter>
      </FormStack>
      <OperationError error={save.error} />
    </>
  );
}
