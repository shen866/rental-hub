import { sniffFileContentType } from '../../../common/utils/file-signature';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  LeaseContract,
  LeaseContractSide,
} from '../entities/lease-contract.entity';
import { Lease } from '../entities/lease.entity';
import {
  LeaseContractsService,
  MAX_CONTRACT_FILE_SIZE,
  MAX_CONTRACTS_PER_SIDE,
} from './lease-contracts.service';

/** 1x1 透明 PNG 的最小字节（魔数 + IHDR 结构） */
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngFile(size = 64): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: '合同.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size,
    buffer: Buffer.concat([PNG_MAGIC, Buffer.alloc(size - PNG_MAGIC.length)]),
    stream: undefined as never,
    destination: '',
    filename: '',
    path: '',
  } as Express.Multer.File;
}

describe('LeaseContractsService', () => {
  let service: LeaseContractsService;
  let contractsRepository: {
    find: jest.Mock;
    countBy: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let leasesRepository: {
    exists: jest.Mock;
    findOne: jest.Mock;
    manager: { transaction: jest.Mock };
  };

  beforeEach(async () => {
    contractsRepository = {
      find: jest.fn().mockResolvedValue([]),
      countBy: jest.fn().mockResolvedValue(0),
      save: jest.fn((entity) => Promise.resolve({ id: 'c1', ...entity })),
      create: jest.fn((entity) => entity),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(),
    };
    leasesRepository = {
      exists: jest.fn().mockResolvedValue(true),
      findOne: jest.fn().mockResolvedValue({ id: 'lease1' }),
      manager: {
        transaction: jest.fn((callback) =>
          callback({
            getRepository: (entity: unknown) =>
              entity === Lease ? leasesRepository : contractsRepository,
          }),
        ),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaseContractsService,
        {
          provide: getRepositoryToken(LeaseContract),
          useValue: contractsRepository,
        },
        { provide: getRepositoryToken(Lease), useValue: leasesRepository },
      ],
    }).compile();
    service = module.get(LeaseContractsService);
  });

  it('校验 PDF 首尾标记与声明类型', async () => {
    const buffer = Buffer.from('%PDF-1.7\n%%EOF');
    expect(sniffFileContentType(buffer)).toBe('application/pdf');
    expect(sniffFileContentType(buffer.subarray(0, 8))).toBeNull();
    await expect(
      service.upload('lease1', LeaseContractSide.TENANT, false, {
        ...pngFile(),
        buffer,
        size: buffer.length,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('sniffFileContentType：识别 png/jpeg/webp，拒绝纯文本', () => {
    expect(sniffFileContentType(PNG_MAGIC)).toBe('image/png');
    expect(sniffFileContentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'image/jpeg',
    );
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.alloc(4),
      Buffer.from('WEBP'),
      Buffer.alloc(4),
    ]);
    expect(sniffFileContentType(webp)).toBe('image/webp');
    expect(sniffFileContentType(Buffer.from('plain text'))).toBeNull();
  });

  it('上传房东合同前先检查拿房权限', async () => {
    await expect(
      service.upload('lease1', LeaseContractSide.LANDLORD, false, pngFile()),
    ).rejects.toThrow('需要拿房合同管理权限');
  });
  it('上传：保存文件并返回不含 data 的响应', async () => {
    const result = await service.upload(
      'lease1',
      LeaseContractSide.TENANT,
      false,
      pngFile(),
    );

    expect(leasesRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'lease1' },
      lock: { mode: 'pessimistic_write' },
    });
    expect(contractsRepository.save).toHaveBeenCalled();
    expect(result).toMatchObject({
      leaseId: 'lease1',
      side: LeaseContractSide.TENANT,
      contentType: 'image/png',
    });
    expect('data' in result).toBe(false);
  });

  it('上传：租约不存在抛 NotFound', async () => {
    leasesRepository.findOne.mockResolvedValue(null);
    await expect(
      service.upload('missing', LeaseContractSide.TENANT, false, pngFile()),
    ).rejects.toThrow(NotFoundException);
  });

  it('上传：空文件抛 BadRequest', async () => {
    await expect(
      service.upload('lease1', LeaseContractSide.TENANT, false, {
        ...pngFile(),
        buffer: Buffer.alloc(0),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('上传：超过大小上限抛 BadRequest', async () => {
    await expect(
      service.upload('lease1', LeaseContractSide.LANDLORD, true, {
        ...pngFile(MAX_CONTRACT_FILE_SIZE + 1),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('上传：声明类型与真实内容不符抛 BadRequest', async () => {
    await expect(
      service.upload('lease1', LeaseContractSide.TENANT, false, {
        ...pngFile(),
        mimetype: 'image/jpeg',
      }),
    ).rejects.toThrow('图片类型与文件内容不符');
  });

  it('上传：单侧数量达到上限抛 BadRequest', async () => {
    contractsRepository.countBy.mockResolvedValue(MAX_CONTRACTS_PER_SIDE);
    await expect(
      service.upload('lease1', LeaseContractSide.TENANT, false, pngFile()),
    ).rejects.toThrow(BadRequestException);
  });

  it('删除：不存在抛 NotFound，存在则删除', async () => {
    contractsRepository.delete.mockResolvedValue({ affected: 0 });
    await expect(service.remove('lease1', 'c1')).rejects.toThrow(
      NotFoundException,
    );
    contractsRepository.delete.mockResolvedValue({ affected: 1 });
    await expect(service.remove('lease1', 'c1')).resolves.toBeUndefined();
    expect(contractsRepository.delete).toHaveBeenCalledWith({
      id: 'c1',
      leaseId: 'lease1',
    });
  });

  it('列表：租约不存在抛 NotFound', async () => {
    leasesRepository.exists.mockResolvedValue(false);
    await expect(service.list('missing')).rejects.toThrow(NotFoundException);
  });
});
