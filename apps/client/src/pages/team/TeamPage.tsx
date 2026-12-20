import { FormChoice } from '../../components/ui/FormPanels';
import { useState } from 'react';
import { useQuery, useIsMutating } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import Notice from '../../components/ui/Notice';
import Team from './Team';

/** 同一时间只操作一栋公寓，切换时卸载旧表单，独立换取成员管理凭证。 */
export default function TeamPage() {
  const { scope, label, refresh, can } = useScope();
  const busy = useIsMutating() > 0;
  const [selected, setSelected] = useState('');
  const choices = scope.apartments.filter((a) =>
    can(a.apartmentId, 'user:manage'),
  );
  const id = selected || choices[0]?.apartmentId;
  const target = useQuery({
    queryKey: [...scope.queryKey, id, 'team-session'],
    queryFn: () => scope.enter(id),
    enabled: !!id,
    staleTime: Infinity,
  });
  if (!id)
    return (
      <Notice message="当前经营范围内没有可管理成员的公寓，请切换范围或联系所有者。" />
    );
  return (
    <div className="stack">
      <div className="controlField">
        管理公寓
        <FormChoice
          fieldTitle="管理公寓"
          disabled={busy}
          value={id}
          onChange={(e) => setSelected(e.target.value)}
        >
          {choices.map((a) => (
            <option value={a.apartmentId} key={a.apartmentId}>
              {label(a.apartmentId, a.name)}
            </option>
          ))}
        </FormChoice>
      </div>
      {target.error ? (
        <Notice error={target.error} retry={refresh} />
      ) : !target.data ? (
        <Notice message="正在验证管理权限…" />
      ) : (
        <Team
          key={id}
          target={target.data}
          owner={can(id, 'ownership:transfer')}
        />
      )}
    </div>
  );
}
