import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import {
  getLeaseContractsControllerGetFileUrl,
  leaseContractsControllerRemove,
  readAuthenticatedFile,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../../auth/useScope';
import { Notice } from '../../../components/business';
import {
  Button,
  Card,
  Flex,
  useConfirmation,
  useDrawerBusy,
} from '@rental-hub/ui';
import { Photo } from '../Photo';
import type { useLeaseWrite } from './useLeaseWrite';
import { MAX_FILES } from './contractFilesLimit';

/** 在合同信息内管理租客侧附件，和房东侧附件。 */
export function ContractFiles({
  lease,
  landlord = false,
  openRelated,
  files,
  apartmentId,
  write,
  busy,
}: {
  lease: LeaseDetailResponseDto;
  landlord?: boolean;
  openRelated: (id: string) => void;
  files: LeaseDetailResponseDto['contracts'];
  apartmentId: string;
  write: ReturnType<typeof useLeaseWrite>;
  busy: boolean;
}) {
  const { can, scope } = useScope();
  const askUser = useConfirmation();
  const id = lease.id;
  const photo = useMutation({
    mutationFn: async (fileId: string) =>
      readAuthenticatedFile(
        getLeaseContractsControllerGetFileUrl(id, fileId),
        (blob) => Promise.resolve(blob),
        undefined,
        (await scope.enter(apartmentId)).request,
      ),
  });
  useDrawerBusy(photo.isPending);
  return (
    <Card stack>
      <h3 className="tw:font-semibold">
        {landlord ? '房东合同附件' : '合同附件'}{' '}
        <span className="tw:text-secondary tw:text-caption">
          {files.length} / {MAX_FILES}
        </span>
      </h3>
      {photo.error && <Notice error={photo.error} />}
      {!files.length && (
        <p className="tw:text-secondary tw:text-caption">暂无附件</p>
      )}
      {!landlord && lease.transferFromLeaseId && (
        <Button
          appearance="link"
          onClick={() => openRelated(lease.transferFromLeaseId)}
        >
          查看换房前合同与照片
        </Button>
      )}
      {files.map((file) => (
        <Flex
          align="center"
          justify="space-between"
          gap="sm"
          wrap
          key={file.id}
        >
          <Button
            appearance="link"
            className="tw:min-w-0 tw:max-w-full"
            disabled={photo.isPending || busy}
            onClick={() => photo.mutate(file.id)}
          >
            <span className="tw:truncate">{file.originalName}</span>
          </Button>
          {can(apartmentId, 'contract_photo:delete') &&
            (!landlord || can(apartmentId, 'master_lease:manage')) && (
              <Button
                appearance="plain"
                tone="danger"
                disabled={busy || photo.isPending}
                onClick={() => {
                  void askUser(`删除附件「${file.originalName}」？`, {
                    danger: true,
                  }).then((ok) => {
                    if (ok) {
                      photo.reset();
                      write.mutate((req) =>
                        leaseContractsControllerRemove(id, file.id, req),
                      );
                    }
                  });
                }}
              >
                删除
              </Button>
            )}
        </Flex>
      ))}
      {photo.data && (
        <Photo
          key={photo.variables}
          blob={photo.data}
          name={files.find((f) => f.id === photo.variables)?.originalName}
        />
      )}
    </Card>
  );
}
