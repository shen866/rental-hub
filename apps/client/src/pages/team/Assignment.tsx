import {
  type ApartmentRoleDto,
  type AssignedRolesDto,
  type TeamMemberDto,
} from '@rental-hub/api-client';
import { useState, type FormEvent } from 'react';
import {
  DrawerFooter,
  Button,
  Card,
  FormItem,
  FieldStack,
  Choice,
  FormStack,
  TextInput,
} from '../../components/ui';
import { permissionName } from './permissions';

/** 只展示可分配岗位。合伙人必须单独任职，兼任权限按并集预览。 */
export default function Assignment({
  roles,
  member,
  save,
}: {
  roles: ApartmentRoleDto[];
  member?: TeamMemberDto;
  save: (assignment: AssignedRolesDto, phone: string) => void;
}) {
  const [primary, setPrimary] = useState(member?.roleId ?? '');
  const [extra, setExtra] = useState(member?.additionalRoleIds ?? []);
  const choices = roles.filter((r) => r.assignable);
  const main = choices.find((r) => r.id === primary);
  const others =
    main && main.code !== 'partner'
      ? choices.filter((r) => r.code !== 'partner' && r.id !== primary)
      : [];
  const additional = others.filter((r) => extra.includes(r.id));
  const permissions = [
    ...new Set([
      ...(main?.permissions ?? []),
      ...additional.flatMap((r) => r.permissions),
    ]),
  ];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!main) return;
    save(
      { roleId: main.id, additionalRoleIds: additional.map((r) => r.id) },
      new FormData(event.currentTarget).get('phone') as string,
    );
  }
  return (
    <FormStack onSubmit={submit}>
      {member?.canManageMembers && (
        <small>调整岗位会同时收回成员管理委派。</small>
      )}
      {!member && (
        <TextInput
          label="成员手机号"
          type="tel"
          name="phone"
          required
          maxLength={11}
          pattern="1[3-9][0-9]{9}"
          autoComplete="off"
        />
      )}
      <FormItem label="主岗位">
        <Choice
          label="主岗位"
          required
          value={primary}
          onChange={(next) => {
            const id = next;
            setPrimary(id);
            setExtra(
              choices.find((r) => r.id === id)?.code === 'partner'
                ? []
                : extra.filter((item) => item !== id),
            );
          }}
          options={[
            { value: '', label: '请选择岗位' },
            ...choices.map((r) => ({ value: r.id, label: r.name })),
          ]}
        />
      </FormItem>
      {others.length > 0 && (
        <FieldStack variant="compact">
          <legend>兼任岗位</legend>
          {others.map((r) => (
            <TextInput
              key={r.id}
              label={r.name}
              type="checkbox"
              checked={extra.includes(r.id)}
              onChange={(e) =>
                setExtra(
                  e.target.checked
                    ? [...extra, r.id]
                    : extra.filter((id) => id !== r.id),
                )
              }
            />
          ))}
        </FieldStack>
      )}
      {main && (
        <Card as="section">
          <h3>生效权限 · {permissions.length} 项</h3>
          <p>{permissions.map(permissionName).join('、') || '暂无业务权限'}</p>
        </Card>
      )}
      {!member && <small>重新邀请同一账号会使之前的邀请失效。</small>}
      <DrawerFooter>
        <Button type="submit" disabled={!main}>
          {member ? '保存岗位' : '生成邀请凭证'}
        </Button>
      </DrawerFooter>
    </FormStack>
  );
}
