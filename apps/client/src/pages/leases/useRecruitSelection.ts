import { read } from '@rental-hub/frontend/read';
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import type { useTaskDraft } from '../../components/business/useTaskDraft';
import type { RoomSelection } from './RecruitRooms';
import type { RecruitUnit } from './recruitmentRules';
import type { ProspectRow } from './prospect/prospectData';

type Contact = { contactName: string; phone: string };
export type RoomReselection = {
  picker: ReactNode;
  change: () => void;
  contact?: Contact;
  update: (event: ChangeEvent<HTMLFormElement>) => void;
};

/** 同房继续使用原表单。换房只跨表单传递同一公寓的联系人。 */
export function useRecruitSelection(draft: ReturnType<typeof useTaskDraft>) {
  const [previous, remember] = useState<RoomSelection>();
  const [choosing, choose] = useState(false);
  const [contact, carry] = useState<Contact>();
  const latest = useRef<Contact | undefined>(undefined);
  function reset() {
    remember(undefined);
    choose(false);
    carry(undefined);
    latest.current = undefined;
  }
  function update({ target, currentTarget }: ChangeEvent<HTMLFormElement>) {
    if (target.name !== 'name' && target.name !== 'phone') return;
    const fields = new FormData(currentTarget);
    latest.current = {
      contactName: read(fields, 'name'),
      phone: read(fields, 'phone'),
    };
  }
  function pick(
    row: ProspectRow | undefined,
    unit: RecruitUnit,
    value: RoomSelection,
    apply: () => void,
  ) {
    function select() {
      remember(value);
      choose(false);
      apply();
    }
    if (!row || previous?.selected === unit.id) return select();
    const same = row.room.apartmentId === unit.apartmentId;
    draft.discard(
      () => {
        if (!same) latest.current = undefined;
        carry(latest.current);
        if (latest.current?.contactName || latest.current?.phone) draft.edit();
        select();
      },
      same ? '更换房间？' : '切换公寓？',
      same
        ? '仅保留姓名和手机号，其他信息将按新房间重新填写。'
        : '将清空联系人和其他已填信息，请为新公寓重新填写。',
      same ? '更换房间' : '切换公寓',
    );
  }
  return { previous, choosing, choose, contact, update, pick, reset };
}
