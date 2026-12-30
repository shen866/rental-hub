import type { ListOptionsRoomOptionDto } from '@rental-hub/api-client';
import { useRef } from 'react';
import { ReadingFields } from '../../components/business';
import {
  FieldStack,
  DrawerFooter,
  useConfirmation,
  Button,
  DateField,
  FormItem,
  Card,
  Info,
  Pager,
  TextInput,
  LoadingState,
} from '../../components/ui';
import { money } from '../../lib/money';
import { RentalPicker } from './RentalPicker';
/** 选择目标房间并填写预约交接信息。 */
export function TransferSchedule({
  selected,
  select,
  day,
  setDay,
  page,
  setPage,
  earliest,
  end,
  choosing,
  previous,
  edit,
  today,
  rooms,
  pending,
}: {
  selected: string;
  select: (id: string) => void;
  day: string;
  setDay: (v: string) => void;
  page: number;
  setPage: (p: number) => void;
  earliest: string;
  end?: string;
  choosing: boolean;
  previous: () => void;
  edit: () => void;
  today: string;
  rooms: { isLoading: boolean; data?: ListOptionsRoomOptionDto };
  pending: boolean;
}) {
  const ask = useConfirmation();
  const entered = useRef(false);
  async function pick(id: string) {
    if (selected !== id && entered.current) {
      const ok = await ask('更换房间会清空原目标房间的底数和交接说明。', {
        title: '改选其他房间？',
        action: '更换房间',
      });
      if (!ok) return;
      entered.current = false;
    }
    select(id);
  }
  const choice = rooms.data?.items.find((r) => r.id === selected);
  return (
    <>
      <div
        hidden={!choosing}
        className="tw:grid tw:gap-card-gap tw:when-hidden:hidden"
      >
        <small>仅可换入本公寓空房。跨公寓请分别办理退房与新签。</small>
        <FormItem label="换房日期">
          <DateField
            label="换房日期"

            min={earliest}
            max={end}
            value={day}
            onChange={(next) => {
              edit();
              setDay(next);
              setPage(1);
            }}
            required
          />
        </FormItem>
        {rooms.isLoading ? (
          <LoadingState>正在查找可换房间…</LoadingState>
        ) : (
          rooms.data && (
            <>
              <RentalPicker
                selected={selected ? [selected] : []}
                singleApartment
                onSelect={([id]) => void pick(id)}
                items={rooms.data.items.map((r) => ({
                  id: r.id,
                  no: r.roomNo,
                  apartmentId: r.apartmentId,
                  apartment: r.apartmentName,
                  floor: String(r.floor ?? '未分层'),
                  rent: r.targetRent ?? undefined,
                  area: r.area ?? undefined,
                }))}
              />
              {rooms.data.total > 100 && (
                <Pager
                  page={page}
                  total={rooms.data.total}
                  size={100}
                  onPageChange={setPage}
                />
              )}
            </>
          )
        )}
      </div>
      {selected && (
        <FieldStack
          key={selected}
          hidden={choosing}
          disabled={choosing}
          onChangeCapture={() => {
            entered.current = true;
            edit();
          }}
          className="tw:when-hidden:hidden"
        >
          <input type="hidden" name="target" value={selected} />
          <Card stack>
            <Info label="换入房间">{choice?.roomNo ?? '不可用'}</Info>
            <Info label="换房日期">{day}</Info>
            <Info label="换入房间挂牌月租">
              {choice?.targetRent != null
                ? money(choice.targetRent)
                : '交接时填写'}
            </Info>
            <small>提交后将预留换入房间，完成交接后才会结束原租约。</small>
          </Card>
          <Card stack>
            <h3>新房底数（选填）</h3>
            <ReadingFields
              water="planWater"
              power="planPower"
              required={false}
              suffix="底数"
            />
            <small>可在实际交接时补录。</small>
          </Card>
          <TextInput label="交接说明" name="planNote" />
          {!choosing && (
            <DrawerFooter>
              <div className="tw:grid tw:grid-cols-[auto_minmax(0,1fr)] tw:gap-sm">
                <Button
                  type="button"
                  appearance="soft"
                  disabled={pending}
                  onClick={previous}
                >
                  上一步
                </Button>

                <Button type="submit" disabled={pending || !choice}>
                  {day === today ? '预留并办理换房' : '预约换房'}
                </Button>
              </div>
            </DrawerFooter>
          )}
        </FieldStack>
      )}
    </>
  );
}
