import { Button } from 'antd-mobile';
import type { ButtonRef } from 'antd-mobile/es/components/button';
import { RightOutline } from 'antd-mobile-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRoomsControllerListOptions } from '@rental-hub/api-client';
import SelectionPopup from '../../components/SelectionPopup';
import { useRentalData } from '../../data/RentalDataContext';
import { money } from '../../lib/format';

const SEARCH_DEBOUNCE_MS = 250;
const CANDIDATE_PAGE_SIZE = 50;

export default function RoomPicker({
  value = '',
  onChange,
}: {
  value?: string;
  onChange?: (value: string) => void;
}) {
  const { vacantRooms } = useRentalData();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const triggerRef = useRef<ButtonRef>(null);
  const close = useCallback(() => setOpen(false), []);
  const query = useRoomsControllerListOptions(
    {
      page: 1,
      pageSize: CANDIDATE_PAGE_SIZE,
      status: 'VACANT',
      keyword: debouncedKeyword || undefined,
    },
    { query: { enabled: open } },
  );
  const selected = vacantRooms.find((room) => room.id === value);
  const candidates = query.data?.data;
  const options = (candidates?.items ?? []).map((room) => ({
    value: room.id,
    title: `${room.apartmentName} · ${room.roomNo}`,
    description: `${room.floor ? `${room.floor} 层` : '楼层未设置'} · ${
      room.area ? `${room.area}㎡` : '面积未设置'
    } · 挂牌 ${money(room.targetRent ?? 0)}/月`,
  }));

  useEffect(() => {
    if (open) {
      setKeyword('');
      setDebouncedKeyword('');
    }
  }, [open]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedKeyword(keyword.trim()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [keyword]);

  return (
    <>
      <Button
        ref={triggerRef}
        fill="none"
        className="tenant-picker-trigger"
        aria-haspopup="dialog"
        aria-label={
          selected
            ? `当前房源 ${selected.apartmentName}，${selected.roomNo}，点击更换`
            : '请选择可出租单元'
        }
        onClick={() => setOpen(true)}
      >
        <span
          className={
            selected ? 'tenant-picker-value' : 'tenant-picker-placeholder'
          }
        >
          {selected
            ? `${selected.apartmentName} · ${selected.roomNo}`
            : '请选择可出租单元'}
        </span>
        <RightOutline />
      </Button>
      <SelectionPopup
        open={open}
        title="选择可出租单元"
        value={value}
        options={options}
        total={candidates?.total}
        keyword={keyword}
        loading={query.isLoading}
        searching={query.isFetching || keyword.trim() !== debouncedKeyword}
        error={query.error}
        searchPlaceholder="搜索房间号"
        emptyText={keyword ? '没有匹配的可出租单元' : '当前没有可出租单元'}
        onKeywordChange={setKeyword}
        onRetry={() => void query.refetch()}
        onConfirm={(nextValue) => onChange?.(nextValue)}
        onClose={close}
        onAfterClose={() => triggerRef.current?.nativeElement?.focus()}
      />
    </>
  );
}
