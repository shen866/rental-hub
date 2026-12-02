import {
  Card,
  Button,
  Dialog,
  ImageUploader,
  Toast,
  type ImageUploadItem,
} from 'antd-mobile';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import {
  getLeaseContractsControllerGetFileQueryKey,
  getLeasesControllerGetByIdQueryKey,
  useLeaseContractsControllerRemove,
  useLeaseContractsControllerUpload,
  type LeaseContractResponseDto,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import { loadContractPhoto, readPhoto } from './contract-photo';
import cardStyles from '../../styles/card.module.css';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';

const MAX_CONTRACT_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_CONTRACT_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

/** 租客合同使用图片上传组件统一展示缩略图、全屏预览和删除入口。 */
export default function LeaseContractsSection({
  leaseId,
  contracts,
  canManage,
}: {
  leaseId: string;
  contracts: LeaseContractResponseDto[];
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const tenantContracts = contracts.filter(
    (contract) => contract.side === 'TENANT',
  );
  const photos = useQueries({
    queries: tenantContracts.map((contract) => ({
      queryKey: [
        ...getLeaseContractsControllerGetFileQueryKey(leaseId, contract.id),
        'preview',
      ],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        loadContractPhoto(leaseId, contract.id, signal),
      staleTime: Infinity,
    })),
  });
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: getLeasesControllerGetByIdQueryKey(leaseId),
    });
  };
  const showError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  const upload = useLeaseContractsControllerUpload();
  const remove = useLeaseContractsControllerRemove();
  const files = tenantContracts.map((contract, index) => ({
    key: contract.id,
    url: photos[index].data ?? '',
  }));

  /** 拒绝超大或不支持的图片，保留上传组件的失败重试能力。 */
  const beforeUpload = (file: File) => {
    if (
      !ACCEPTED_CONTRACT_EXTENSIONS.some((extension) =>
        file.name.toLowerCase().endsWith(extension),
      )
    ) {
      Toast.show({ icon: 'fail', content: '仅支持 JPG、PNG 或 WEBP 图片' });
      return null;
    }
    if (file.size > MAX_CONTRACT_FILE_SIZE) {
      Toast.show({ icon: 'fail', content: '照片大小不能超过 10 MB' });
      return null;
    }
    return file;
  };

  /** 上传租客合同并缓存本地预览，随后同步服务端照片列表。 */
  const uploadPhoto = async (file: File) => {
    const url = await readPhoto(file);
    const result = await upload.mutateAsync({
      leaseId,
      data: { file },
      params: { side: 'TENANT' },
    });
    if (!result.data) throw new Error('上传未返回合同照片，请刷新后重试');
    queryClient.setQueryData(
      [
        ...getLeaseContractsControllerGetFileQueryKey(leaseId, result.data.id),
        'preview',
      ],
      url,
    );
    await refresh();
    return { key: result.data.id, url };
  };

  /** 删除前确认，失败时保留照片并显示接口错误。 */
  const deletePhoto = async (item: ImageUploadItem) => {
    if (remove.isPending || upload.isPending) return false;
    if (!(await Dialog.confirm({ content: '确认删除这张合同照片？' })))
      return false;
    try {
      await remove.mutateAsync({ leaseId, contractId: String(item.key) });
      await refresh();
      return true;
    } catch (error) {
      showError(error);
      return false;
    }
  };

  return (
    <Card
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>合同照片</h2>}
    >
      <ImageUploader
        value={files}
        columns={3}
        accept={ACCEPTED_CONTRACT_EXTENSIONS.join(',')}
        showUpload={canManage}
        disableUpload={upload.isPending || remove.isPending}
        deletable={canManage && !upload.isPending && !remove.isPending}
        beforeUpload={beforeUpload}
        upload={uploadPhoto}
        onDelete={deletePhoto}
      />
      {!tenantContracts.length && (
        <p className={layoutStyles.emptyHint}>
          暂无合同照片{canManage ? '，点击上方添加图片' : ''}
        </p>
      )}
      {canManage && (
        <p className={metricStyles.metricLabel}>
          支持 JPG、PNG、WEBP，每张不超过 10 MB
        </p>
      )}
      {photos.some((photo) => photo.isError) && (
        <Button
          size="small"
          onClick={() => {
            photos
              .filter((photo) => photo.isError)
              .forEach((photo) => void photo.refetch());
          }}
        >
          照片加载失败，点击重试
        </Button>
      )}
    </Card>
  );
}
