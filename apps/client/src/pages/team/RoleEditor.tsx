import { read } from '@rental-hub/frontend/read';
import {
  includePermissionRequirements,
  type ApartmentRoleDto,
  type CreateRoleDto,
} from '@rental-hub/api-client';
import { useState, type FormEvent } from 'react';
import {
  DrawerFooter,
  Button,
  Card,
  FormStack,
  TextInput,
} from '@rental-hub/ui';
import { permissionName, permissionGroups } from './permissions';

/** 依赖的权限自动勾选，移除依赖项前提示先取消上层权限。 */
export default function RoleEditor({
  role,
  catalog,
  save,
}: {
  role?: ApartmentRoleDto;
  catalog: string[];
  save: (input: CreateRoleDto) => void;
}) {
  const [codes, setCodes] = useState(role?.permissions ?? []);
  const effective = includePermissionRequirements(codes);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save({
      name: read(new FormData(event.currentTarget), 'name'),
      permissions: effective,
    });
  }
  return (
    <FormStack onSubmit={submit}>
      <TextInput
        label="岗位名称"
        name="name"
        defaultValue={role?.name}
        maxLength={50}
        required
        pattern=".*\S.*"
      />
      {role && <small>修改会影响已有成员，并使关联的待接受邀请失效。</small>}
      <h3>授权范围 · {effective.length} 项</h3>
      {permissionGroups(catalog).map(({ title, items }) => (
        <Card as="div" key={title}>
          <h3>
            {title} · {items.filter((code) => effective.includes(code)).length}/
            {items.length}
          </h3>
          {items.map((code) => {
            const without = codes.filter((p) => p !== code);
            const required =
              includePermissionRequirements(without).includes(code);
            return (
              <TextInput
                key={code}
                label={
                  <>
                    {permissionName(code)}
                    {required && <small>其他权限依赖</small>}
                  </>
                }
                type="checkbox"
                checked={effective.includes(code)}
                disabled={required}
                onChange={(e) =>
                  setCodes(e.target.checked ? [...codes, code] : without)
                }
              />
            );
          })}
        </Card>
      ))}
      <DrawerFooter>
        <Button type="submit">保存岗位</Button>
      </DrawerFooter>
    </FormStack>
  );
}
