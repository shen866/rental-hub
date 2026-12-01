import { usePermission } from '../../auth/AuthContext';
import { App, Button, Flex, Popconfirm, Space, Typography, Upload } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  useLeaseContractsControllerRemove,
  useLeaseContractsControllerUpload,
  type LeaseContractResponseDto,
  type LeaseContractResponseDtoSide,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { enumLabel, LEASE_CONTRACT_SIDE } from '../../constants/enums';
import { formatDateTime } from '../../lib/format';
import ContractImage from './ContractImage';

/** 与后端 FileInterceptor / 服务校验一致的前端预检上限 */
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

interface ContractSideSectionProps {
  leaseId: string;
  side: LeaseContractResponseDtoSide;
  contracts: LeaseContractResponseDto[];
  canManage: boolean;
  onChanged: () => void;
}

/** 单个归属侧（租客侧/房东侧）的合同照片区：上传 + 预览网格 + 删除 */
export default function ContractSideSection({
  leaseId,
  side,
  contracts,
  canManage,
  onChanged,
}: ContractSideSectionProps) {
  const canDelete = usePermission()('contract_photo:delete');
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const sideLabel = enumLabel(LEASE_CONTRACT_SIDE, side);

  const uploadMutation = useLeaseContractsControllerUpload({
    mutation: {
      onSuccess: () => {
        message.success(`${sideLabel}合同照片已上传`);
        onChanged();
      },
      onError: showError,
    },
  });
  const removeMutation = useLeaseContractsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('照片已删除');
        onChanged();
      },
      onError: showError,
    },
  });

  /** 前端预检类型与大小（后端仍有魔数 + 大小的权威校验） */
  const chooseFile = (file: File) => {
    const lowerName = file.name.toLowerCase();
    if (!ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
      message.error('仅支持 jpg、png、webp 格式的图片');
      return Upload.LIST_IGNORE;
    }
    if (file.size > MAX_FILE_SIZE) {
      message.error('照片大小不能超过 10 MB');
      return Upload.LIST_IGNORE;
    }
    uploadMutation.mutate({
      leaseId,
      data: { file },
      params: { side },
    });
    return Upload.LIST_IGNORE;
  };

  return (
    <section>
      <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          {sideLabel}合同
          <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
            {contracts.length} 张
          </Typography.Text>
        </Typography.Title>
        {canManage && (
          <Upload
            accept={ACCEPTED_EXTENSIONS.join(',')}
            showUploadList={false}
            beforeUpload={chooseFile}
            disabled={uploadMutation.isPending || removeMutation.isPending}
          >
            <Button
              type="primary"
              ghost
              icon={<PlusOutlined />}
              loading={uploadMutation.isPending}
            >
              上传照片
            </Button>
          </Upload>
        )}
      </Flex>
      {contracts.length === 0 ? (
        <Typography.Text type="secondary">
          暂未上传{sideLabel}合同照片
        </Typography.Text>
      ) : (
        <Flex wrap gap={16}>
          {contracts.map((contract) => (
            <div key={contract.id} style={{ width: 120 }}>
              <ContractImage leaseId={leaseId} contract={contract} />
              <Space
                direction="vertical"
                size={0}
                style={{ width: '100%', marginTop: 4 }}
              >
                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 12 }}
                  ellipsis={{ tooltip: contract.originalName }}
                >
                  {contract.originalName}
                </Typography.Text>
                <Flex justify="space-between" align="center">
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {formatDateTime(contract.createdAt)}
                  </Typography.Text>
                  {canDelete && (
                    <Popconfirm
                      title="删除这张照片？"
                      onConfirm={() =>
                        removeMutation.mutate({
                          leaseId,
                          contractId: contract.id,
                        })
                      }
                    >
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        aria-label={`删除 ${contract.originalName}`}
                      />
                    </Popconfirm>
                  )}
                </Flex>
              </Space>
            </div>
          ))}
        </Flex>
      )}
    </section>
  );
}
