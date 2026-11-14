import { Button, Dialog, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import {
  getLeasesControllerGetByIdQueryKey,
  useLeaseContractsControllerRemove,
  useLeaseContractsControllerUpload,
  type LeaseContractResponseDto,
  type LeaseContractResponseDtoSide,
} from '@rental-hub/api-client';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';
import ContractPhoto from './ContractPhoto';

const MAX_CONTRACT_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_CONTRACT_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

/** 租约附件管理：租客侧/房东侧照片分别上传、预览和删除。 */
export default function LeaseContractsSection({
  leaseId,
  contracts,
  canManage,
}: {
  leaseId: string;
  contracts: LeaseContractResponseDto[];
  canManage: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploadSide, setUploadSide] =
    useState<LeaseContractResponseDtoSide>('TENANT');
  const queryClient = useQueryClient();
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: getLeasesControllerGetByIdQueryKey(leaseId),
    });
  };
  const showError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  const upload = useLeaseContractsControllerUpload({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '合同照片已上传' });
        await refresh();
      },
      onError: showError,
    },
  });
  const remove = useLeaseContractsControllerRemove({
    mutation: {
      onSuccess: refresh,
      onError: showError,
    },
  });
  const chooseFile = (file?: File) => {
    if (!file) return;
    const filename = file.name.toLowerCase();
    if (
      !ACCEPTED_CONTRACT_EXTENSIONS.some((extension) =>
        filename.endsWith(extension),
      )
    ) {
      Toast.show({ icon: 'fail', content: '仅支持 JPG、PNG 或 WEBP 图片' });
      return;
    }
    if (file.size > MAX_CONTRACT_FILE_SIZE) {
      Toast.show({ icon: 'fail', content: '照片大小不能超过 10 MB' });
      return;
    }
    upload.mutate({ leaseId, data: { file }, params: { side: uploadSide } });
  };
  const askRemove = async (contractId: string) => {
    if (!(await Dialog.confirm({ content: '确认删除这张合同照片？' }))) return;
    remove.mutate({ leaseId, contractId });
  };
  const sideContracts = (side: LeaseContractResponseDtoSide) =>
    contracts.filter((contract) => contract.side === side);
  const openPicker = (side: LeaseContractResponseDtoSide) => {
    setUploadSide(side);
    inputRef.current?.click();
  };

  return (
    <Section title="合同照片">
      {canManage && (
        <div className="inline-actions">
          <Button
            color="primary"
            loading={upload.isPending && uploadSide === 'TENANT'}
            disabled={upload.isPending}
            onClick={() => openPicker('TENANT')}
          >
            上传租客合同
          </Button>
          <Button
            color="primary"
            fill="outline"
            loading={upload.isPending && uploadSide === 'LANDLORD'}
            disabled={upload.isPending}
            onClick={() => openPicker('LANDLORD')}
          >
            上传房东合同
          </Button>
        </div>
      )}
      <input
        ref={inputRef}
        hidden
        type="file"
        accept={ACCEPTED_CONTRACT_EXTENSIONS.join(',')}
        onChange={(event) => {
          chooseFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <div className="record-list">
        {(['TENANT', 'LANDLORD'] as const).map((side) => {
          const sideLabel = side === 'TENANT' ? '租客侧' : '房东侧';
          const photos = sideContracts(side);
          return (
            <div key={side}>
              <h3>
                {sideLabel} · {photos.length} 张
              </h3>
              {photos.length ? (
                photos.map((contract) => (
                  <ContractPhoto
                    key={contract.id}
                    leaseId={leaseId}
                    contract={contract}
                    canManage={canManage}
                    removing={remove.isPending}
                    onRemove={() => void askRemove(contract.id)}
                  />
                ))
              ) : (
                <p className="empty-hint">暂未上传{sideLabel}合同照片</p>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}
