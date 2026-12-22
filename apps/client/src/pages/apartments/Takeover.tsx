import {
  landlordsControllerCreate,
  landlordsControllerList,
  masterLeasesControllerSign,
  masterLeasesControllerTakeOver,
  type Apartment,
  type SignMasterLeaseDto,
} from '@rental-hub/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import {
  DrawerFooter,
  Button,
  Choice,
  DateField,
  Drawer,
  FieldStack,
  FormItem,
  FormStack,
  SearchField,
  TextInput,
  useConfirmation,
} from '../../components/ui';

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
    <Drawer
      busy={create.isPending || contract.isPending}
      title={a.name + ' · 拿房接管'}
      onClose={onClose}
    >
      <OperationError error={contract.error || create.error} />
      {existing ? (
        <DrawerFooter>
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
        </DrawerFooter>
      ) : (
        <FormStack
          className=""
          key={String(adding)}
          onSubmit={(e) => void submit(e)}
        >
          <FieldStack disabled={busy}>
            {adding ? (
              <>
                <TextInput
                  label="房东姓名"
                  name="name"
                  required
                  pattern=".*\S.*"
                />
                <TextInput
                  label="房东手机号"
                  name="phone"
                  required
                  pattern="1[0-9]{10}"
                />
                <DrawerFooter>
                  <Button type="submit">保存房东</Button>
                  <Button
                    appearance="link"
                    type="button"
                    onClick={() => {
                      create.reset();
                      add(false);
                    }}
                  >
                    返回
                  </Button>
                </DrawerFooter>
              </>
            ) : (
              <>
                <SearchField
                  aria-label="搜索房东"
                  placeholder="搜索房东"
                  value={keyword}
                  onChange={(value) => {
                    search(value);
                    setLandlord('');
                  }}
                />
                {list.error && (
                  <Notice
                    error={list.error}
                    busy={list.isFetching}
                    retry={() => void list.refetch()}
                  />
                )}
                {list.data && list.data.total > list.data.items.length && (
                  <small>
                    当前显示前 {list.data.items.length}{' '}
                    位，请搜索姓名或手机号缩小范围。
                  </small>
                )}
                <FormItem label="房东">
                  <Choice
                    label="房东"
                    required
                    value={landlord}
                    onChange={(next) => setLandlord(next)}
                    options={[
                      { value: '', label: '选择房东' },
                      ...(list.data?.items.map((l) => ({
                        value: l.id,
                        label: l.name + ' · ' + l.phone.slice(-4),
                      })) ?? []),
                      ...(create.data &&
                      !list.data?.items.some((l) => l.id === create.data?.id)
                        ? [{ value: create.data.id, label: create.data.name }]
                        : []),
                    ]}
                  />
                </FormItem>
                {can(a.id, 'landlord:manage') && (
                  <Button
                    appearance="link"
                    type="button"
                    onClick={() => add(true)}
                  >
                    新增房东
                  </Button>
                )}
                <FormItem label="合同开始日">
                  <DateField
                    label="合同开始日"

                    name="start"
                    value={dates.start}
                    onChange={(next) => setDates({ ...dates, start: next })}
                    required
                  />
                </FormItem>
                <FormItem label="合同结束日">
                  <DateField
                    label="合同结束日"

                    name="end"
                    min={dates.start}
                    value={dates.end}
                    onChange={(next) => setDates({ ...dates, end: next })}
                    required
                  />
                </FormItem>
                <TextInput
                  decimal
                  label="整栋月租（元）"
                  name="rent"
                  value={dates.rent}
                  onChange={(e) => setDates({ ...dates, rent: e.target.value })}
                  min="1"
                  required
                />
                <TextInput
                  decimal
                  label="房东押金（元）"
                  name="deposit"
                  value={dates.deposit}
                  onChange={(e) =>
                    setDates({ ...dates, deposit: e.target.value })
                  }
                  min="0"

                  required
                />
                <small>
                  按月支付，从合同开始日计租。仅在已实际接管后确认。
                </small>
                <DrawerFooter>
                  <Button type="submit">签约并确认接管</Button>
                </DrawerFooter>
              </>
            )}
          </FieldStack>
        </FormStack>
      )}
    </Drawer>
  );
}
