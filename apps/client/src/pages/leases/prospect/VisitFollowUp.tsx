import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../../auth/useScope';
import { OperationError, Notice } from '../../../components/business';
import {
  DrawerFooter,
  Button,
  Choice,
  FormItem,
  FormStack,
  TextInput,
  useDrawerBusy,
} from '../../../components/ui';
import { read } from '../../../lib/read';
import {
  type ProspectProps,
  useProspectRoom,
  updateVisit,
} from './prospectData';

/** 仅更新带看意向和跟进备注。 */
export function VisitFollowUp({
  room,
  visit,
  finish,
  onEdit,
}: Pick<ProspectProps, 'room' | 'visit' | 'finish'> & { onEdit: () => void }) {
  const { scope } = useScope();
  const { title } = useProspectRoom(room);
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const { request } = await scope.enter(room.apartmentId);
      await updateVisit(room.roomId, visit, request, {
        note: read(f, 'intent') + ' · ' + read(f, 'note'),
      });
      return '已保存跟进';
    },
    onSuccess: finish,
  });
  useDrawerBusy(save.isPending);
  if (!visit) return <Notice message="记录已变化，请重新选择。" />;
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
        <div className="tw:bg-prospect tw:rounded-card tw:text-inverse tw:p-card-pad">
          <h3>{visit.contactName}</h3>
          <small className="tw:text-inverse/85">{title}</small>
        </div>
        <FormItem label="意向">
          <Choice
            label="意向"
            name="intent"
            defaultValue={visit.note?.split(' · ')[0] || '有意向'}
            options={[
              ...['有意向', '考虑中', '无意向'].map((v) => ({
                value: v,
                label: v,
              })),
            ]}
          />
        </FormItem>
        <TextInput
          multiline
          label="反馈与后续安排"
          name="note"
          maxLength={490}
          defaultValue={visit.note?.split(' · ').slice(1).join(' · ')}
        />
        <DrawerFooter>
          <Button type="submit" disabled={save.isPending}>
            保存跟进
          </Button>
        </DrawerFooter>
      </FormStack>
      <OperationError error={save.error} />
    </>
  );
}
