import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LeaseContractResponseDto } from '../dto/lease-contract.dto';
import { decodeMultipartFileName } from '../../../common/utils/file-name.util';
import {
  LeaseContract,
  LeaseContractSide,
} from '../entities/lease-contract.entity';
import { Lease } from '../entities/lease.entity';

/** 单张照片大小上限（与 FileInterceptor limits 一致，双保险） */
export const MAX_CONTRACT_FILE_SIZE = 10 * 1024 * 1024;

/** 同一租约同一归属侧最多保存的照片数 */
export const MAX_CONTRACTS_PER_SIDE = 9;

/** 支持的图片 MIME 与魔数前缀（声明的 contentType 须与真实内容一致） */
const IMAGE_SIGNATURES: ReadonlyArray<{
  contentType: string;
  extension: string;
  magic: (buffer: Buffer) => boolean;
}> = [
  {
    contentType: 'image/jpeg',
    extension: 'jpg/jpeg',
    magic: (b) =>
      b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    contentType: 'image/png',
    extension: 'png',
    magic: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47,
  },
  {
    contentType: 'image/webp',
    extension: 'webp',
    magic: (b) =>
      b.length >= 12 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP',
  },
];

/** 依据魔数识别真实图片类型，与声明的 contentType 比对，防止伪造类型上传 */
export function sniffImageContentType(buffer: Buffer): string | null {
  return IMAGE_SIGNATURES.find((s) => s.magic(buffer))?.contentType ?? null;
}

@Injectable()
export class LeaseContractsService {
  constructor(
    @InjectRepository(LeaseContract)
    private readonly contractsRepository: Repository<LeaseContract>,
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  /** 租约合同照片列表（不含文件内容，按上传时间升序） */
  async list(
    leaseId: string,
    includeLandlord = true,
  ): Promise<LeaseContractResponseDto[]> {
    await this.assertLeaseExists(leaseId);
    const contracts = await this.contractsRepository.find({
      where: {
        leaseId,
        ...(!includeLandlord && { side: LeaseContractSide.TENANT }),
      },
      order: { createdAt: 'ASC' },
    });
    return contracts.map((contract) => this.toResponseDto(contract));
  }

  /**
   * 上传合同照片：校验租约存在、文件非空、大小、真实图片类型（魔数）、
   * 声明类型与真实类型一致、单侧数量上限。
   */
  async upload(
    leaseId: string,
    side: LeaseContractSide,
    file: Express.Multer.File,
  ): Promise<LeaseContractResponseDto> {
    this.assertFileValid(file);
    return this.leasesRepository.manager.transaction(async (manager) => {
      const lease = await manager.getRepository(Lease).findOne({
        where: { id: leaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease) throw new NotFoundException('租约不存在');
      const contracts = manager.getRepository(LeaseContract);
      const count = await contracts.countBy({ leaseId, side });
      if (count >= MAX_CONTRACTS_PER_SIDE) {
        throw new BadRequestException(
          `同一归属侧最多保存 ${MAX_CONTRACTS_PER_SIDE} 张照片，请先删除多余照片`,
        );
      }
      const contract = await contracts.save(
        contracts.create({
          leaseId,
          side,
          originalName: decodeMultipartFileName(file.originalname),
          contentType: sniffImageContentType(file.buffer)!,
          data: file.buffer,
        }),
      );
      contract.size = file.buffer.length;
      return this.toResponseDto(contract);
    });
  }

  /** 取照片文件内容（预览/下载端点用；显式加回 select: false 的 data 列） */
  async getFile(
    leaseId: string,
    contractId: string,
    includeLandlord = true,
  ): Promise<
    Pick<LeaseContract, 'contentType' | 'originalName' | 'size' | 'data'>
  > {
    const query = this.contractsRepository
      .createQueryBuilder('contract')
      .addSelect('contract.data')
      .where('contract.id = :contractId', { contractId })
      .andWhere('contract.leaseId = :leaseId', { leaseId });
    if (!includeLandlord)
      query.andWhere('contract.side = :side', {
        side: LeaseContractSide.TENANT,
      });
    const contract = await query.getOne();
    if (!contract) throw new NotFoundException('合同照片不存在');
    return contract;
  }

  /** 删除照片 */
  async remove(
    leaseId: string,
    contractId: string,
    includeLandlord = true,
  ): Promise<void> {
    const result = await this.contractsRepository.delete({
      id: contractId,
      leaseId,
      ...(!includeLandlord && { side: LeaseContractSide.TENANT }),
    });
    if (!result.affected) throw new NotFoundException('合同照片不存在');
  }

  private async assertLeaseExists(leaseId: string): Promise<void> {
    const exists = await this.leasesRepository.exists({
      where: { id: leaseId },
    });
    if (!exists) throw new NotFoundException('租约不存在');
  }

  private assertFileValid(file: Express.Multer.File): void {
    if (!file?.buffer?.length) {
      throw new BadRequestException('请选择要上传的合同照片');
    }
    if (file.buffer.length > MAX_CONTRACT_FILE_SIZE) {
      throw new BadRequestException('照片大小不能超过 10 MB');
    }
    const sniffed = sniffImageContentType(file.buffer);
    if (!sniffed) {
      throw new BadRequestException('仅支持 jpg、png、webp 格式的图片');
    }
    if (file.mimetype !== sniffed) {
      throw new BadRequestException('图片类型与文件内容不符');
    }
  }

  private toResponseDto(contract: LeaseContract): LeaseContractResponseDto {
    return {
      id: contract.id,
      leaseId: contract.leaseId,
      side: contract.side,
      originalName: contract.originalName,
      contentType: contract.contentType,
      size: contract.size,
      createdAt: contract.createdAt,
    };
  }
}
