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
} from '@rental-hub/ui';
import { permissionName } from './permissions';
import { PermissionSummary } from './PermissionSummary';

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
  const partner = main?.code.startsWith('partner');
  const participations: Record<string, string> = {
    partner: '查看经营 · 合伙人',
    administrator: '共同管理 · 管理员',
    operator: '协助日常 · 租房管家',
  };
  const options = choices.filter((r) => !r.code.startsWith('partner_'));
  const others =
    main && !partner
      ? options.filter((r) => r.code !== 'partner' && r.id !== primary)
      : [];
  const additional = others.filter((r) => extra.includes(r.id));
  const permissions = [
    ...new Set([
      ...(main?.permissions ?? []),
      ...additional.flatMap((r) => r.permissions),
    ]),
  ];
  const prior = member
    ? [
        ...new Set(
          roles
            .filter((r) =>
              [member.roleId, ...member.additionalRoleIds].includes(r.id),
            )
            .flatMap((r) => r.permissions),
        ),
      ]
    : [];
  const removed = prior.filter((p) => !permissions.includes(p));
  const added = permissions.filter((p) => !prior.includes(p));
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
          value={
            partner
              ? (choices.find((r) => r.code === 'partner')?.id ?? '')
              : primary
          }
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
            ...options.map((r) => ({
              value: r.id,
              label: participations[r.code] ?? r.name,
            })),
          ]}
        />
      </FormItem>
      {partner && main && (
        <FieldStack variant="compact">
          <legend>查看经营 · 月报已包含</legend>
          {[
            ['r', '房间经营'],
            ['e', '收支依据'],
            ['c', '凭证副本'],
          ].map(([flag, title]) => {
            const current = main.code.split('_')[1] ?? '';
            const enabled = current.includes(flag);
            const next = ['r', 'e', 'c']
              .filter((f) =>
                f === flag
                  ? !enabled
                  : current.includes(f) &&
                    !(flag === 'e' && enabled && f === 'c'),
              )
              .join('');
            const target = choices.find(
              (r) => r.code === (next ? 'partner_' + next : 'partner'),
            );
            return (
              <TextInput
                key={flag}
                type="checkbox"
                label={title}
                checked={enabled}
                disabled={!target || (flag === 'c' && !current.includes('e'))}
                onChange={() => target && setPrimary(target.id)}
              />
            );
          })}
          <small>
            包含本栋历史记录。凭证副本需先开放收支依据，仅所有者可授予。不能修改经营数据。
          </small>
        </FieldStack>
      )}
      {main?.code === 'administrator' && (
        <small>管理员可退款、付款及办理整栋退出经营。</small>
      )}
      {main?.code === 'operator' && (
        <small>租房管家还可以办理租约并登记收款。</small>
      )}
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
        <Card stack as="section">
          <h3>生效权限</h3>
          {member && added.length > 0 && (
            <p>新增：{added.map(permissionName).join('、')}</p>
          )}
          {member && removed.length > 0 && (
            <p>收回：{removed.map(permissionName).join('、')}</p>
          )}
          <PermissionSummary codes={permissions} />{' '}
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
