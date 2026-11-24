import ActionButton from '../../components/ActionButton';
import { EditSOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { Button, List, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMeterReadingsControllerListQueryKey,
  meterReadingsControllerList,
  useMasterMeterReadingsControllerCorrect,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import useCardList from '../../hooks/useCardList';
import Section from '../../components/Section';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import { getErrorMessage } from '../../lib/format';
import MasterMeterCorrectionForm from './MasterMeterCorrectionForm';

const PAGE_SIZE = 20;

/** 按合同浏览全部总表读数，需要时更正其中一条。 */
export default function MasterMeterHistory({
  id,
  canManage,
}: {
  id: string;
  canManage: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<MeterReadingResponseDto | null>(null);
  const client = useQueryClient();
  const list = useCardList(
    meterReadingsControllerList,
    getMeterReadingsControllerListQueryKey,
    { masterLeaseId: id, meterScope: 'APARTMENT', pageSize: PAGE_SIZE },
    { query: { enabled: open } },
  );
  const correct = useMasterMeterReadingsControllerCorrect({
    mutation: {
      onSuccess: async () => {
        setEditing(null);
        Toast.show('总表读数已更正');
        await client.invalidateQueries();
      },
      onError: (error) => {
        Toast.show(getErrorMessage(error));
      },
    },
  });
  return (
    <Section
      title="总表历史"
      extra={
        <Button size="small" onClick={() => setOpen(!open)}>
          {open ? '收起' : '查看读数'}
        </Button>
      }
    >
      {open && (
        <AsyncContent
          loading={list.isLoading}
          error={list.error}
          empty={!list.data?.data.items.length}
          onRetry={() => void list.refetch()}
        >
          <List>
            {list.data?.data.items.map((reading) => (
              <List.Item
                key={reading.id}
                description={reading.correctionNote ?? reading.note}
                extra={
                  canManage && (
                    <ActionButton
                      icon={<EditSOutline />}
                      size="small"
                      onClick={() => setEditing(reading)}
                    >
                      更正
                    </ActionButton>
                  )
                }
              >
                {reading.month.slice(0, 7)} ·{' '}
                {reading.meterType === 'WATER' ? '水表' : '电表'} ·{' '}
                {reading.value}
              </List.Item>
            ))}
          </List>
          <CardListLoader query={list} />
        </AsyncContent>
      )}
      {editing && (
        <MasterMeterCorrectionForm
          reading={editing}
          pending={correct.isPending}
          onClose={() => setEditing(null)}
          onSubmit={(data) => correct.mutate({ readingId: editing.id, data })}
        />
      )}
    </Section>
  );
}
