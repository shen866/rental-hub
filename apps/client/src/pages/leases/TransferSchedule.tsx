import type { ListOptionsRoomOptionDto } from '@rental-hub/api-client';
import { type LeaseDetailResponseDto } from '@rental-hub/api-client';
import { Brief } from '../../components/business';
import {
  DrawerFooter,
  Button,
  DateField,
  FormItem,
  Grid,
  Info,
  Pager,
  TextInput,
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
  title,
  today,
  lease,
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
  title: string;
  today: string;
  lease: LeaseDetailResponseDto;
  rooms: { isLoading: boolean; data?: ListOptionsRoomOptionDto };
  pending: boolean;
}) {
  const choice = rooms.data?.items.find((r) => r.id === selected);
  return (
    <>
      {!selected ? (
        <>
          <Brief
            title={title}
            detail="仅可换入本公寓空房。跨公寓请分别办理退房与新签。"
          />
          <FormItem label="换房日期">
            <DateField
              label="换房日期"

              min={earliest}
              max={end}
              value={day}
              onChange={(next) => {
                setDay(next);
                setPage(1);
              }}
              required
            />
          </FormItem>
          {rooms.isLoading ? (
            <p>正在查找可换房间…</p>
          ) : (
            rooms.data && (
              <>
                <RentalPicker
                  selected={[]}
                  singleApartment
                  onSelect={(ids) => select(ids[0])}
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
        </>
      ) : (
        <>
          <input type="hidden" name="target" value={selected} />
          <Brief
            title={title + ' → ' + (choice?.roomNo ?? '目标房间')}
            detail={
              day === today ? '当日换房，核对原房后交接' : '未来日期将预约'
            }
          />
          <div>
            <Info label="租客">{lease.tenant.name}</Info>
            <Info label="换房日期">{day}</Info>
            <Info label="新月租">
              {choice?.targetRent ? money(choice.targetRent) : '待填写'}
            </Info>
            <Info label="到期日">{end ?? '不定期'}</Info>
          </div>

          <Grid columns={2}>
            <TextInput
              label="新房水表底数"
              name="planWater"
              type="number"
              min="0"
              step=".01"
            />
            <TextInput
              label="新房电表底数"
              name="planPower"
              type="number"
              min="0"
              step=".01"
            />
          </Grid>
          <TextInput label="交接说明" name="planNote" />
          <DrawerFooter>
            <Button type="button" appearance="soft" onClick={() => select('')}>
              重新选择房间
            </Button>

            <Button type="submit" disabled={pending || !choice}>
              {day === today ? '预留并办理换房' : '预约换房'}
            </Button>
          </DrawerFooter>
        </>
      )}
    </>
  );
}
