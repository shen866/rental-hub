import { visitsControllerCreate } from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { ContactFields } from '../../../components/business/ContactFields';

import { OperationError } from '../../../components/business';
import {
  DrawerFooter,
  Button,
  DateField,
  FormItem,
  FormStack,
  TextInput,
  shiftDay,
  useDrawerBusy,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { localTime, updateVisit, type Lead } from './prospectData';

export function VisitForm({
  lead,
  today,
  finish,
  onEdit,
}: {
  lead?: Lead;
  today: string;
  finish: (message: string) => void;
  onEdit: () => void;
}) {
  const visit = lead?.visit;
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const rent = (key: string) =>
        read(f, key) ? Number(read(f, key)) : undefined;
      const input = {
        region: read(f, 'region'),
        layout: read(f, 'layout'),
        minRent: rent('minRent'),
        maxRent: rent('maxRent'),
        contactName: read(f, 'name') || visit?.contactName,
        phone: read(f, 'phone') || visit?.phone,
        startsAt: new Date(read(f, 'time') + ':00+08:00').toISOString(),
      };
      if (visit) await updateVisit(visit, input);
      else await visitsControllerCreate({ ...input, note: '' });
      return '已保存预约意向';
    },
    onSuccess: finish,
  });
  useDrawerBusy(save.isPending);
  return (
    <>
      <FormStack
        onEdit={onEdit}
        step
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
      >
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
        <TextInput
          name="region"
          label="意向区域"
          maxLength={100}
          defaultValue={visit?.region ?? ''}
          placeholder="公寓名或地址关键词，不填不限"
        />
        <TextInput
          name="layout"
          label="意向房型"
          maxLength={100}
          defaultValue={visit?.layout ?? ''}
          placeholder="如 2室，不填不限"
        />
        <div className="tw:grid tw:grid-cols-2 tw:gap-sm">
          <TextInput
            name="minRent"
            type="number"
            min={0}
            max={2147483647}
            label="最低月租（元）"
            defaultValue={visit?.minRent ?? ''}
            placeholder="不限"
          />
          <TextInput
            name="maxRent"
            type="number"
            min={0}
            max={2147483647}
            label="最高月租（元）"
            defaultValue={visit?.maxRent ?? ''}
            placeholder="不限"
          />
        </div>
        <DrawerFooter>
          <Button type="submit" disabled={save.isPending}>
            保存预约
          </Button>
        </DrawerFooter>
      </FormStack>
      <OperationError error={save.error} />
    </>
  );
}
