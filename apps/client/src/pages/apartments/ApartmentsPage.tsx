import { FormChoice } from '../../components/ui/FormPanels';
import { TextInput, AmountInput } from '../../components/ui/Inputs';
import { Button } from '../../components/ui/Controls';
import { FieldPair, Card } from '../../components/ui/Layout';
import { useContext, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  apartmentsControllerGetById,
  apartmentsControllerUpdate,
  getAccountAccessControllerChoicesQueryKey,
  getApartmentGroupsControllerListQueryKey,
  type UpdateApartmentDto,
} from '@rental-hub/api-client';
import { Entry } from '../../auth/entry';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/ui/Drawer';
import Notice from '../../components/ui/Notice';
import ActionError from '../../components/business/ActionError';
import Takeover from './Takeover';

/** 档案按公寓单独读取，更新名称后重新解析所选范围。 */
export default function ApartmentsPage() {
  const { scope, can, label, refresh, rename } = useScope();
  const open = useContext(Entry);
  const client = useQueryClient();
  const [selected, setSelected] = useState('');
  const [task, setTask] = useState<'edit' | 'takeover'>();
  const id = selected || scope.apartments[0]?.apartmentId;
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
  const update = useMutation({
    mutationFn: async (input: UpdateApartmentDto) =>
      apartmentsControllerUpdate(id, input, (await scope.enter(id)).request),
    onSuccess: (_, input) => {
      for (const queryKey of [
        getAccountAccessControllerChoicesQueryKey(),
        getApartmentGroupsControllerListQueryKey(),
      ])
        void client.invalidateQueries({ queryKey });
      rename(id, input.name);
    },
  });
  const a = detail.data;
  /** 清空默认单价时显式传 null，仅影响后续新签。 */
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (update.isPending) return;
    const fields = new FormData(e.currentTarget);
    update.mutate({
      name: (fields.get('name') as string).trim(),
      address: (fields.get('address') as string).trim(),
      defaultWaterUnitPrice: Number(fields.get('water')) || null,
      defaultPowerUnitPrice: Number(fields.get('power')) || null,
    });
  }
  return (
    <div className="stack">
      <FieldPair>
        <Button onClick={() => open('create')}>新建公寓</Button>
        <Button variant="option" onClick={() => open('join')}>
          加入公寓
        </Button>
      </FieldPair>
      {!id ? (
        <Notice message="当前范围没有可查看的公寓档案" />
      ) : (
        <>
          <div className="controlField">
            选择档案
            <FormChoice
              fieldTitle="选择档案"
              value={id}
              onChange={(e) => setSelected(e.target.value)}
            >
              {scope.apartments.map((item) => (
                <option key={item.apartmentId} value={item.apartmentId}>
                  {label(item.apartmentId, item.name)}
                </option>
              ))}
            </FormChoice>
          </div>
          {detail.error ? (
            <Notice error={detail.error} retry={refresh} />
          ) : !a ? (
            <Notice message="正在读取档案…" />
          ) : (
            <>
              <Card stack>
                <div className="line">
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
                </div>
                <p>{a.address}</p>
                <FieldPair>
                  <div>
                    水费（元/吨）<h3>{a.defaultWaterUnitPrice ?? '未设置'}</h3>
                  </div>
                  <div>
                    电费（元/度）<h3>{a.defaultPowerUnitPrice ?? '未设置'}</h3>
                  </div>
                </FieldPair>
                {can(id, 'apartment:manage') && a.status !== 'CLOSED' && (
                  <Button
                    variant="option"

                    onClick={() => {
                      update.reset();
                      setTask('edit');
                    }}
                  >
                    编辑档案
                  </Button>
                )}
                {can(id, 'room:view') && (
                  <Link className="option" to={'/rooms?apt=' + id}>
                    房间速览 ›
                  </Link>
                )}
                {can(id, 'room:manage') && a.status !== 'CLOSED' && (
                  <Link className="option" to={'/rooms?view=new&apt=' + id}>
                    新增房间 ›
                  </Link>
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
                  <form onSubmit={submit}>
                    <fieldset disabled={update.isPending} className="stack">
                      <label>
                        公寓名称
                        <TextInput
                          name="name"
                          defaultValue={a.name}
                          required
                          maxLength={100}
                          pattern=".*\S.*"
                        />
                      </label>
                      <label>
                        详细地址
                        <TextInput
                          name="address"
                          defaultValue={a.address}
                          required
                          maxLength={200}
                          pattern=".*\S.*"
                        />
                      </label>
                      <label>
                        水费（元/吨）
                        <AmountInput
                          name="water"
                          type="number"
                          min="0.01"
                          max="99999999.99"
                          step="0.01"
                          defaultValue={a.defaultWaterUnitPrice ?? ''}
                        />
                      </label>
                      <label>
                        电费（元/度）
                        <AmountInput
                          name="power"
                          type="number"
                          min="0.01"
                          max="99999999.99"
                          step="0.01"
                          defaultValue={a.defaultPowerUnitPrice ?? ''}
                        />
                      </label>
                      <ActionError error={update.error} />
                      <Button type="submit">保存档案</Button>
                    </fieldset>
                  </form>
                </Drawer>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
