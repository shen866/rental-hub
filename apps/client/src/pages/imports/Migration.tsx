import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApartmentLabel } from '../../auth/useApartmentLabel';
import { useScope } from '../../auth/useScope';
import { Notice, TaskDrawer } from '../../components/business';
import { ApartmentChoices } from '../../components/business/ApartmentChoices';
import { Card } from '../../components/ui';
import { MigrationExport } from './MigrationExport';
import { MigrationReview } from './MigrationReview';
import { MigrationUpload } from './MigrationUpload';

/** 选择单栋再读取批次，深链接必须在当前授权列表内。 */
export default function Migration() {
  const { scope, can } = useScope();
  const [params, set] = useSearchParams(),
    nav = useNavigate();
  const overview = useQuery({
    queryKey: [...scope.queryKey, 'summary'],
    enabled: !params.has('batch'),
    queryFn: async ({ signal }) =>
      (await scope.workspace.summary({}, signal)).data,
  });

  const available = scope.apartments.filter((a) =>
    can(a.apartmentId, 'import:manage'),
  );
  const apt = available.find((a) => a.apartmentId === params.get('apt'));
  const fromDetail = params.get('from') === 'apartment';
  const batch = params.get('batch');
  const id = apt?.apartmentId;
  const apartmentName = useApartmentLabel(id ?? '');
  const [mapping, show] = useState(false);
  const back = () => {
    if (mapping) show(false);
    else if (id && batch && fromDetail) {
      params.delete('batch');
      set(params, { replace: true });
    } else if (id && fromDetail) void nav(-1);
    else if (id) set(batch ? { apt: id } : {});
    else void nav('/');
  };
  return (
    <TaskDrawer
      grouped
      title="数据迁移"
      onClose={() => void nav('/')}
      onBack={id ? back : undefined}
      progress={{
        steps: [
          { id: 'apartment', label: '选择公寓' },
          { id: 'upload', label: '导入台账' },
          { id: 'mapping', label: '匹配字段' },
          { id: 'review', label: '核对数据' },
        ],
        current: !id ? 0 : !batch ? 1 : mapping ? 2 : 3,
      }}
    >
      {!id ? (
        <>
          <Card>
            <h3>选择公寓</h3>
            {!available.length && (
              <Notice message="当前公寓组合没有可管理迁移的公寓" />
            )}
            <ApartmentChoices
              items={available}
              onSelect={(apt) => set({ apt })}
              tail={(id) => {
                const count = overview.data?.apartments.find(
                  (a) => a.apartmentId === id,
                )?.rooms;
                return count == null ? undefined : count + ' 间';
              }}
            />
          </Card>
          <MigrationExport key={JSON.stringify(scope.queryKey)} />
        </>
      ) : (
        <>
          <strong className="tw:wrap-anywhere">
            办理公寓 · {apartmentName}
          </strong>
          {batch ? (
            <MigrationReview
              key={id + batch}
              id={id}
              batch={batch}
              mapping={mapping}
              show={show}
              back={back}
            />
          ) : (
            <MigrationUpload
              key={id}
              id={id}
              open={(b) => {
                show(false);
                params.set('batch', b);
                set(params, { replace: fromDetail });
              }}
            />
          )}
        </>
      )}
    </TaskDrawer>
  );
}
