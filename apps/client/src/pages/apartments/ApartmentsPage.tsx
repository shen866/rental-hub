import { ApartmentData } from './ApartmentData';
import { UtilityMeter } from '../expenses/UtilityMeter';
import {
  apartmentsControllerGetById,
  useAccountAccessControllerChoices,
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

/** 账号公寓列表包含全部有效成员关系，完整档案按目标公寓授权读取。 */
export default function ApartmentsPage() {
  const { scope, can } = useScope();
  const open = useContext(Entry);
  const [params, setParams] = useSearchParams();
  const [task, setTask] = useState<'edit' | 'takeover' | 'data' | 'meter'>();
  const choices = useAccountAccessControllerChoices();
  const items = choices.data?.data;
  const id = params.get('apt') ?? '';
  const selected = items?.find((item) => item.apartmentId === id);
  const canRead = !!selected && can(id, 'apartment:view');
  const detail = useQuery({
    queryKey: [...scope.queryKey, id, 'profile'],
    enabled: canRead,
    queryFn: async ({ signal }) => {
      const target = await scope.enter(id);
      return (
        await apartmentsControllerGetById(id, { ...target.request, signal })
      ).data;
    },
  });
  const a = detail.data;
  if (choices.error)
    return (
      <Notice
        error={choices.error}
        busy={choices.isFetching}
        retry={() => void choices.refetch()}
      />
    );
  if (!items) return <Notice message="正在读取公寓…" />;
  if (!id)
    return (
      <Flex direction="column" gap="card-gap">
        <section className={apartmentHeaderClasses}>
          <h2>我的公寓</h2>
          <p>
            拥有 {items.filter((a) => a.isOwner).length} 栋 · 加入{' '}
            {items.filter((a) => !a.isOwner).length} 栋
          </p>
        </section>
        <Grid columns={2}>
          <Button onClick={() => open('create')}>新建公寓</Button>
          <Button appearance="soft" onClick={() => open('join')}>
            加入公寓
          </Button>
        </Grid>

        <h3>全部公寓</h3>
        {items.length ? (
          <Card>
            {items.map((item) => (
              <ListRow
                icon="Building"
                key={item.apartmentId}
                title={item.name}
                description={item.address}
                tail={item.isOwner ? '所有者' : item.role}
                onClick={() =>
                  setParams(
                    { apt: item.apartmentId },
                    { state: { fromApartmentList: true } },
                  )
                }
              />
            ))}
          </Card>
        ) : (
          <Notice message="暂无公寓，可新建公寓或接受邀请加入公寓。" />
        )}
      </Flex>
    );
  if (!selected) return <Notice message="该公寓已不可用" />;
  if (!canRead)
    return (
      <Card stack>
        <h2>{selected.name}</h2>
        <p>{selected.address}</p>
        <small>当前岗位「{selected.role}」无权查看完整公寓档案。</small>
      </Card>
    );
  if (detail.error)
    return <Notice error={detail.error} retry={() => void detail.refetch()} />;
  if (!a) return <Notice message="正在读取档案…" />;
  return (
    <Flex direction="column" gap="card-gap">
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
        {a.currentMasterLeaseId && can(id, 'expense:view') && (
          <Button appearance="option" onClick={() => setTask('meter')}>
            公寓总表
          </Button>
        )}
        {can(id, 'apartment:manage') && (
          <Button appearance="option" onClick={() => setTask('data')}>
            公寓数据管理
          </Button>
        )}
        {task === 'data' && can(id, 'apartment:manage') && (
          <ApartmentData key={id} id={id} close={() => setTask(undefined)} />
        )}
        {task === 'meter' &&
          a.currentMasterLeaseId &&
          can(id, 'expense:view') && (
            <UtilityMeter
              key={id}
              id={id}
              contract={a.currentMasterLeaseId}
              close={() => setTask(undefined)}
            />
          )}
        {can(id, 'settings:manage') && (
          <OptionLink to={'/preferences?apt=' + id}>经营设置 ›</OptionLink>
        )}
        {can(id, 'room:view') && (
          <OptionLink to={'/rooms?apt=' + id}>房间速览 ›</OptionLink>
        )}
        {can(id, 'room:manage') && a.status !== 'CLOSED' && (
          <OptionLink to={'/rooms?view=new&apt=' + id}>新增房间 ›</OptionLink>
        )}
        {a.status === 'PREPARING' && (
          <>
            <small>确认接管并进入运营后才能出租房间。</small>
            {can(id, 'master_lease:manage') &&
              (a.currentMasterLeaseId || can(id, 'landlord:view')) && (
                <Button onClick={() => setTask('takeover')}>
                  {a.currentMasterLeaseId ? '确认接管' : '签拿房合同并接管'}
                </Button>
              )}
          </>
        )}
      </Card>
      {can(id, 'user:manage') && (
        <OptionLink
          to={'/apartments/' + id + '/team'}
          state={{ fromApartmentDetail: true }}
        >
          成员与岗位 ›
        </OptionLink>
      )}
      {task === 'takeover' && (
        <Takeover apartment={a} onClose={() => setTask(undefined)} />
      )}
      {task === 'edit' && (
        <Drawer grouped title="编辑档案" onClose={() => setTask(undefined)}>
          <ApartmentEditor id={id} apartment={a} />
        </Drawer>
      )}
    </Flex>
  );
}
