import { useConfirmation } from '../../components/ui/Confirmation';
import { FormChoice, FormDate } from '../../components/ui/FormPanels';
import { TextInput, SearchBar, AmountInput } from '../../components/ui/Inputs';
import { Button } from '../../components/ui/Controls';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  landlordsControllerList,
  landlordsControllerCreate,
  masterLeasesControllerSign,
  masterLeasesControllerTakeOver,
  type Apartment,
  type SignMasterLeaseDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/ui/Drawer';
import Notice from '../../components/ui/Notice';
import ActionError from '../../components/business/ActionError';

/** 房东建档和拿房签约分开确认，已有合同只办理接管。 */
export default function Takeover({
  apartment: a,
  onClose,
}: {
  apartment: Apartment;
  onClose: () => void;
}) {
  const askUser = useConfirmation();

  const { scope, can, refresh } = useScope();
  const [keyword, search] = useState('');
  const [landlord, setLandlord] = useState('');
  const [dates, setDates] = useState({
    start: '',
    end: '',
    rent: '',
    deposit: '0',
  });
  const [adding, add] = useState(false);
  const existing = a.currentMasterLeaseId;
  const list = useQuery({
    queryKey: [...scope.queryKey, a.id, 'landlords', keyword],
    enabled: !existing,
    queryFn: async ({ signal }) =>
      (
        await landlordsControllerList(
          { keyword: keyword || undefined, pageSize: 100 },
          { ...(await scope.enter(a.id)).request, signal },
        )
      ).data,
  });
  const create = useMutation({
    mutationFn: async (input: { name: string; phone: string }) => {
      const saved = (
        await landlordsControllerCreate(
          input,
          (await scope.enter(a.id)).request,
        )
      ).data;
      if (!saved) throw new Error('未收到房东信息');
      return saved;
    },
    onSuccess: async (data) => {
      search('');
      setLandlord(data.id);
      add(false);
      await list.refetch();
    },
  });
  const contract = useMutation({
    mutationFn: async (input?: SignMasterLeaseDto) => {
      const { request } = await scope.enter(a.id);
      if (existing) await masterLeasesControllerTakeOver(existing, request);
      else await masterLeasesControllerSign(input, request);
    },
    onSuccess: refresh,
  });
  const busy = create.isPending || contract.isPending;
  /** 拿房会产生房东应付，提交前核对租期和金额。 */
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    const read = (key: string) => (fields.get(key) as string).trim();
    if (adding) {
      create.mutate({ name: read('name'), phone: read('phone') });
      return;
    }
    const startDate = read('start'),
      endDate = read('end'),
      rentAmount = Number(read('rent')),
      depositAmount = Number(read('deposit'));
    if (
      await askUser(
        a.name +
          ' · ' +
          startDate +
          ' 至 ' +
          endDate +
          '，月租 ' +
          rentAmount +
          ' 元，押金 ' +
          depositAmount +
          ' 元。确认签约并产生应付？',
      )
    )
      contract.mutate({
        apartmentId: a.id,
        landlordId: landlord,
        startDate,
        endDate,
        rentCycle: 'MONTHLY',
        rentAmount,
        depositAmount,
        confirmTakeover: true,
      });
  }
  return (
    <Drawer title={a.name + ' · 拿房接管'} onClose={onClose}>
      <ActionError error={contract.error || create.error} />
      {existing ? (
        <Button
          disabled={busy}
          onClick={() => {
            void askUser('确认已实际接管 ' + a.name + '？').then((ok) => {
              if (ok) contract.mutate(undefined);
            });
          }}
        >
          确认已接管
        </Button>
      ) : (
        <form key={String(adding)} onSubmit={(e) => void submit(e)}>
          <fieldset disabled={busy} className="stack">
            {adding ? (
              <>
                <label>
                  房东姓名
                  <TextInput name="name" required pattern=".*\S.*" />
                </label>
                <label>
                  房东手机号
                  <TextInput name="phone" required pattern="1[0-9]{10}" />
                </label>
                <Button type="submit">保存房东</Button>
                <Button
                  variant="link"
                  type="button"
                  onClick={() => {
                    create.reset();
                    add(false);
                  }}
                >
                  返回
                </Button>
              </>
            ) : (
              <>
                <SearchBar
                  type="search"
                  aria-label="搜索房东"
                  placeholder="搜索房东"
                  value={keyword}
                  onChange={(e) => {
                    search(e.target.value);
                    setLandlord('');
                  }}
                />
                {list.error && (
                  <Notice
                    error={list.error}
                    retry={() => void list.refetch()}
                  />
                )}
                {list.data && list.data.total > list.data.items.length && (
                  <small>
                    当前显示前 {list.data.items.length}{' '}
                    位，请搜索姓名或手机号缩小范围。
                  </small>
                )}
                <div className="controlField">
                  房东
                  <FormChoice
                    fieldTitle="房东"
                    required
                    value={landlord}
                    onChange={(e) => setLandlord(e.target.value)}
                  >
                    <option value="">选择房东</option>
                    {list.data?.items.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} · {l.phone.slice(-4)}
                      </option>
                    ))}
                    {create.data &&
                      !list.data?.items.some(
                        (l) => l.id === create.data?.id,
                      ) && (
                        <option value={create.data.id}>
                          {create.data.name}
                        </option>
                      )}
                  </FormChoice>
                </div>
                {can(a.id, 'landlord:manage') && (
                  <Button
                    variant="link"
                    type="button"
                    onClick={() => add(true)}
                  >
                    新增房东
                  </Button>
                )}
                <div className="controlField">
                  合同开始日
                  <FormDate
                    fieldTitle="合同开始日"
                    type="date"
                    name="start"
                    value={dates.start}
                    onChange={(e) =>
                      setDates({ ...dates, start: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="controlField">
                  合同结束日
                  <FormDate
                    fieldTitle="合同结束日"
                    type="date"
                    name="end"
                    min={dates.start}
                    value={dates.end}
                    onChange={(e) =>
                      setDates({ ...dates, end: e.target.value })
                    }
                    required
                  />
                </div>
                <label>
                  整栋月租（元）
                  <AmountInput
                    type="number"
                    name="rent"
                    value={dates.rent}
                    onChange={(e) =>
                      setDates({ ...dates, rent: e.target.value })
                    }
                    min="1"
                    step="0.01"
                    required
                  />
                </label>
                <label>
                  房东押金（元）
                  <AmountInput
                    type="number"
                    name="deposit"
                    value={dates.deposit}
                    onChange={(e) =>
                      setDates({ ...dates, deposit: e.target.value })
                    }
                    min="0"
                    step="0.01"

                    required
                  />
                </label>
                <small>
                  按月支付，从合同开始日计租。仅在已实际接管后确认。
                </small>
                <Button type="submit">签约并确认接管</Button>
              </>
            )}
          </fieldset>
        </form>
      )}
    </Drawer>
  );
}
