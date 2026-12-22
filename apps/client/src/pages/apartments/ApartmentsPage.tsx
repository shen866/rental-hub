import {
  apartmentsControllerGetById,
  useAccountAccessControllerChoices,
  useApartmentGroupsControllerList,
} from '@rental-hub/api-client';
import { useQuery } from '@tanstack/react-query';
import { useContext, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Entry } from '../../auth/entry';
import { useScope } from '../../auth/useScope';
import { apartmentHeaderClasses } from '../../components/business/styles';
import { Notice } from '../../components/business';
import { Button, Card, Drawer, Flex, Grid, ListRow } from '../../components/ui';
import { ApartmentEditor } from './ApartmentEditor';
import { OptionLink } from './OptionLink';
import Takeover from './Takeover';

/** 档案按公寓单独读取，更新名称后重新解析所选范围。 */
export default function ApartmentsPage() {
  const { scope, can, refresh } = useScope();
  const open = useContext(Entry);
  const choices = useAccountAccessControllerChoices();
  const items = choices.data?.data;
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(
    () =>
      scope.apartments.find((a) => a.apartmentId === params.get('apt'))
        ?.apartmentId ?? '',
  );
  const [task, setTask] = useState<'edit' | 'takeover'>();
  const id = selected;
  const detail = useQuery({
    queryKey: [...scope.queryKey, id, 'profile'],
    enabled: !!id,
    queryFn: async ({ signal }) => {
      const target = await scope.enter(id);
      return (
        await apartmentsControllerGetById(id, { ...target.request, signal })
      ).data;
    },
  });
  const a = detail.data;
  const groups = useApartmentGroupsControllerList();
  const memberships = groups.data?.data.filter((group) =>
    group.apartments.some((item) => item.apartmentId === id),
  );
  return (
    <Flex direction="column" gap="card-gap">
      <section className={apartmentHeaderClasses}>
        <h2>我的公寓</h2>
        {items && (
          <p>
            拥有 {items.filter((a) => a.isOwner).length} 栋 · 加入{' '}
            {items.filter((a) => !a.isOwner).length} 栋
          </p>
        )}
      </section>
      <Grid columns={2}>
        <Button onClick={() => open('create')}>新建公寓</Button>
        <Button appearance="soft" onClick={() => open('join')}>
          加入公寓
        </Button>
      </Grid>
      <Flex align="center" justify="space-between">
        <h3>全部公寓</h3>
        <Button appearance="link" onClick={() => open('groups')}>
          管理组合
        </Button>
      </Flex>
      {choices.error && (
        <Notice
          error={choices.error}
          busy={choices.isFetching}
          retry={() => void choices.refetch()}
        />
      )}
      {!id ? (
        <Card>
          {items?.map((a) => (
            <ListRow
              icon="Building"
              title={a.name}
              key={a.apartmentId}
              tail={a.isOwner ? '所有者' : a.role}
              description={a.address}
              onClick={() =>
                scope.apartments.some((m) => m.apartmentId === a.apartmentId)
                  ? setSelected(a.apartmentId)
                  : open('scope')
              }
            />
          ))}
        </Card>
      ) : (
        <Button appearance="link" onClick={() => setSelected('')}>
          返回公寓档案
        </Button>
      )}
      {!id && scope.apartments.length ? (
        <small>请选择当前范围内的公寓查看档案</small>
      ) : !id ? (
        <Notice message="当前范围没有可查看的公寓档案" />
      ) : (
        <>
          {detail.error ? (
            <Notice error={detail.error} retry={refresh} />
          ) : !a ? (
            <Notice message="正在读取档案…" />
          ) : (
            <>
              <Card stack>
                <Flex align="center" justify="space-between" gap="sm" wrap>
                  <h2>{a.name}</h2>
                  <small>
                    {
                      {
                        OPERATING: '运营中',
                        PREPARING: '筹备中',
                        CLOSED: '已关闭',
                      }[a.status]
                    }
                  </small>
                </Flex>
                <p>{a.address}</p>
                {groups.error ? (
                  <Notice
                    error={groups.error}
                    busy={groups.isFetching}
                    retry={() => void groups.refetch()}
                  />
                ) : (
                  memberships && (
                    <small>
                      所属组合 ·{' '}
                      {memberships.map((g) => g.name).join('、') ||
                        '未加入组合'}
                    </small>
                  )
                )}
                <Button appearance="option" onClick={() => open('groups')}>
                  管理所属组合
                </Button>
                <Grid columns={2}>
                  <div>
                    水费（元/吨）<h3>{a.defaultWaterUnitPrice ?? '未设置'}</h3>
                  </div>
                  <div>
                    电费（元/度）<h3>{a.defaultPowerUnitPrice ?? '未设置'}</h3>
                  </div>
                </Grid>
                {can(id, 'apartment:manage') && a.status !== 'CLOSED' && (
                  <Button
                    appearance="option"

                    onClick={() => setTask('edit')}
                  >
                    编辑档案
                  </Button>
                )}
                {can(id, 'settings:manage') && (
                  <OptionLink to={'/preferences?apt=' + id}>
                    经营设置 ›
                  </OptionLink>
                )}
                {can(id, 'room:view') && (
                  <OptionLink to={'/rooms?apt=' + id}>房间速览 ›</OptionLink>
                )}
                {can(id, 'room:manage') && a.status !== 'CLOSED' && (
                  <OptionLink to={'/rooms?view=new&apt=' + id}>
                    新增房间 ›
                  </OptionLink>
                )}
                {a.status === 'PREPARING' && (
                  <>
                    <small>确认接管并进入运营后才能出租房间。</small>
                    {can(id, 'master_lease:manage') &&
                      (a.currentMasterLeaseId || can(id, 'landlord:view')) && (
                        <Button onClick={() => setTask('takeover')}>
                          {a.currentMasterLeaseId
                            ? '确认接管'
                            : '签拿房合同并接管'}
                        </Button>
                      )}
                  </>
                )}
              </Card>
              {task === 'takeover' && (
                <Takeover apartment={a} onClose={() => setTask(undefined)} />
              )}
              {task === 'edit' && (
                <Drawer title="编辑档案" onClose={() => setTask(undefined)}>
                  <ApartmentEditor id={id} apartment={a} />
                </Drawer>
              )}
            </>
          )}
        </>
      )}
    </Flex>
  );
}
