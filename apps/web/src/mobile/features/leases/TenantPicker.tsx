import { Button } from 'antd-mobile';
import type { ButtonRef } from 'antd-mobile/es/components/button';
import { RightOutline } from 'antd-mobile-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTenantsControllerList } from '@rental-hub/api-client';
import SelectionPopup from '../../components/SelectionPopup';
import { useRentalData } from '../../data/RentalDataContext';

const SEARCH_DEBOUNCE_MS = 250;
const CANDIDATE_PAGE_SIZE = 50;

export default function TenantPicker({
  value = '',
  onChange,
  onCreateNew,
}: {
  value?: string;
  onChange?: (value: string) => void;
  onCreateNew: () => void;
}) {
  const { tenants } = useRentalData();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const triggerRef = useRef<ButtonRef>(null);
  const close = useCallback(() => setOpen(false), []);
  const query = useTenantsControllerList(
    {
      page: 1,
      pageSize: CANDIDATE_PAGE_SIZE,
      keyword: debouncedKeyword || undefined,
    },
    { query: { enabled: open } },
  );
  const selected = tenants.find((tenant) => tenant.id === value);
  const candidates = query.data?.data;
  const options = (candidates?.items ?? []).map((tenant) => ({
    value: tenant.id,
    title: `${tenant.name} · ${tenant.phone}`,
    description: tenant.currentRooms.length
      ? `当前房间：${tenant.currentRooms
          .map((room) => `${room.apartmentName} · ${room.roomNo}`)
          .join('、')}`
      : '当前无在租房间，可作为新租约租客',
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
      <div className="tenant-picker-actions">
        <Button block color="primary" onClick={onCreateNew}>
          新建租客
        </Button>
        <Button
          ref={triggerRef}
          fill="none"
          className="tenant-picker-trigger"
          aria-haspopup="dialog"
          aria-label={
            selected
              ? `当前租客 ${selected.name}，${selected.phone}，点击更换`
              : '选择已有租客'
          }
          onClick={() => setOpen(true)}
        >
          <span
            className={
              selected ? 'tenant-picker-value' : 'tenant-picker-placeholder'
            }
          >
            {selected ? `${selected.name} · ${selected.phone}` : '选择已有租客'}
          </span>
          <RightOutline />
        </Button>
      </div>
      <SelectionPopup
        open={open}
        title="选择已有租客"
        value={value}
        options={options}
        total={candidates?.total}
        keyword={keyword}
        loading={query.isLoading}
        searching={query.isFetching || keyword.trim() !== debouncedKeyword}
        error={query.error}
        searchPlaceholder="搜索姓名或手机号"
        emptyText={
          keyword ? '没有匹配的租客，请检查姓名或手机号' : '暂无可选租客'
        }
        onKeywordChange={setKeyword}
        onRetry={() => void query.refetch()}
        onConfirm={(nextValue) => onChange?.(nextValue)}
        onClose={close}
        onAfterClose={() => triggerRef.current?.nativeElement?.focus()}
      />
    </>
  );
}
