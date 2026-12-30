import { read } from '../../lib/read';
import {
  type Landlord,
  landlordsControllerList,
  masterLeasesControllerSign,
  type Apartment,
  type SignMasterLeaseDto,
} from '@rental-hub/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import {
  DrawerFooter,
  Card,
  Grid,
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

import { OwnerEditor } from '../master-leases/OwnerEditor';
import { ConfirmTakeover } from '../master-leases/ConfirmTakeover';
/** 房东建档和拿房签约分开确认，已有合同只办理接管。 */
export default function Takeover({
  apartment: a,
  replaceExpired = false,
  onClose,
}: {
  apartment: Apartment;
  replaceExpired?: boolean;
  onClose: () => void;
}) {
  const { scope, can, refresh } = useScope();
  const askUser = useConfirmation();
  const [keyword, search] = useState('');
  const [landlord, setLandlord] = useState('');
  const [dates, setDates] = useState({
    start: '',
    end: '',
    rent: '',
    deposit: '0',
  });
  const [takeOver, setTakeOver] = useState(true);
  const [adding, add] = useState(false);
  const [created, remember] = useState<Landlord>();
  const existing = !replaceExpired && a.currentMasterLeaseId;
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
  const contract = useMutation({
    mutationFn: async (input: SignMasterLeaseDto) => {
      const { request } = await scope.enter(a.id);
      await masterLeasesControllerSign(input, request);
    },
    onSuccess: () => {
      onClose();
      refresh();
    },
  });
  const busy = contract.isPending;
  /** 拿房会产生房东应付，提交前核对租期和金额。 */
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    const startDate = read(fields, 'start'),
      endDate = read(fields, 'end'),
      rentAmount = Number(read(fields, 'rent')),
      depositAmount = Number(read(fields, 'deposit'));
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
          (takeOver
            ? ' 元。确认签约并接管，产生应付？'
            : ' 元。确认仅签约，暂不接管？'),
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
        confirmTakeover: takeOver,
      });
  }
  if (existing)
    return <ConfirmTakeover id={a.id} item={existing} close={onClose} />;
  if (adding && can(a.id, 'landlord:manage'))
    return (
      <OwnerEditor
        id={a.id}
        close={onClose}
        back={() => add(false)}
        done={(o) => {
          remember(o);
          search('');
          setLandlord(o.id);
          add(false);
        }}
      />
    );
  return (
    <Drawer grouped busy={busy} title="拿房接管" onClose={onClose}>
      <OperationError error={contract.error} />
      <FormStack onSubmit={(e) => void submit(e)}>
        <FieldStack disabled={busy}>
          <Card stack>
            <h2>{a.name}</h2>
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
                  ...(created &&
                  !list.data?.items.some((l) => l.id === created.id)
                    ? [
                        {
                          value: created.id,
                          label: created.name + ' · ' + created.phone.slice(-4),
                        },
                      ]
                    : []),
                ]}
              />
            </FormItem>
            {can(a.id, 'landlord:manage') && (
              <Button
                appearance="soft"
                icon="PersonAdd"
                type="button"
                onClick={() => add(true)}
              >
                新增房东
              </Button>
            )}
          </Card>
          <Card stack>
            <h3>拿房合同</h3>
            <Grid columns={2}>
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
            </Grid>
            <TextInput
              label="同时确认已实际接管"
              type="checkbox"
              checked={takeOver}
              onChange={(e) => setTakeOver(e.target.checked)}
            />
            <small>按月支付，从合同开始日计租。暂不接管时房间不能出租。</small>
          </Card>{' '}
          <DrawerFooter>
            <Button type="submit">
              {takeOver ? '签约并确认接管' : '仅签约，暂不接管'}
            </Button>
          </DrawerFooter>
        </FieldStack>
      </FormStack>
    </Drawer>
  );
}
