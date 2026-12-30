import { type LeasePanel } from '../leasePanels';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { moveInControllerRecord } from '@rental-hub/api-client';
import { OperationError } from '../../../components/business';
import {
  DrawerFooter,
  Button,
  FormStack,
  Note,
  TextInput,
} from '../../../components/ui';
import { useLeaseWrite } from './useLeaseWrite';
/** 办理入住页签使用当前租约的详情快照。 */
export function MoveIn({
  lease,
  title,
  canMoveIn,
  setPanel,
  apartmentId,
  changed,
  loading,
}: {
  lease: LeaseDetailResponseDto;
  title: string;
  canMoveIn: boolean;
  setPanel: (name: LeasePanel) => void;
  apartmentId: string;
  changed: () => Promise<void>;
  loading: boolean;
}) {
  const id = lease.id;
  const { tenant } = lease;
  const write = useLeaseWrite(apartmentId, changed);
  const busy = write.isPending || loading;
  return (
    <>
      <OperationError error={write.error} />
      <>
        <Note>
          {title} · {tenant.name ?? '未登记姓名'}
        </Note>
        {canMoveIn ? (
          <FormStack
            onSubmit={(e) => {
              e.preventDefault();
              const note = new FormData(e.currentTarget).get('note') as string;
              write.mutate((req) => moveInControllerRecord(id, { note }, req), {
                onSuccess: () => setPanel('history'),
              });
            }}
          >
            <TextInput label="交房备注" name="note" maxLength={500} required />
            <DrawerFooter>
              <Button type="submit" disabled={busy}>
                确认入住交接
              </Button>
            </DrawerFooter>
          </FormStack>
        ) : (
          <small>当前租约无需办理入住</small>
        )}
      </>
    </>
  );
}
