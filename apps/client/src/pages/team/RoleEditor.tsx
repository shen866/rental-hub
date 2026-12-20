import { Button } from '../../components/ui/Controls';
import { Card } from '../../components/ui/Layout';
import { TextInput } from '../../components/ui/Inputs';
import { useState, type FormEvent } from 'react';
import {
  includePermissionRequirements,
  type ApartmentRoleDto,
  type CreateRoleDto,
} from '@rental-hub/api-client';
import { permissionName } from './permissions';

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
      name: (new FormData(event.currentTarget).get('name') as string).trim(),
      permissions: effective,
    });
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label>
        岗位名称
        <TextInput
          name="name"
          defaultValue={role?.name}
          maxLength={50}
          required
          pattern=".*\S.*"
        />
      </label>
      {role && <small>修改会影响已有成员，并使关联的待接受邀请失效。</small>}
      <h3>授权范围 · {effective.length} 项</h3>
      <Card as="div">
        {catalog.map((code) => {
          const without = codes.filter((p) => p !== code);
          const required =
            includePermissionRequirements(without).includes(code);
          return (
            <label key={code} className="check">
              <input
                type="checkbox"
                checked={effective.includes(code)}
                disabled={required}
                onChange={(e) =>
                  setCodes(e.target.checked ? [...codes, code] : without)
                }
              />
              {permissionName(code)}
              {required && <small>其他权限依赖</small>}
            </label>
          );
        })}
      </Card>
      <Button type="submit">保存岗位</Button>
    </form>
  );
}
