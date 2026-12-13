import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsRelations,
  ILike,
  In,
  IsNull,
  LessThanOrEqual,
  Raw,
  Repository,
} from 'typeorm';
import { Lease } from '../entities/lease.entity';

@Injectable()
export class LeaseQueryService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  findById(
    id: string,
    relations?: FindOptionsRelations<Lease>,
  ): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: {
        id,
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations,
    });
  }

  /** 补抄续租首期时批量加载上期租约，沿用单条查询的迁入可见范围。 */
  findReadingOwners(ids: string[]) {
    return this.leasesRepository.find({
      where: {
        id: In(ids),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations: { room: { apartment: true } },
    });
  }

  /** 批量查询当前页租客占用的房间，包含到期未退的租约。 */
  findEffectiveByTenantIds(tenantIds: string[]): Promise<Lease[]> {
    if (tenantIds.length === 0) return Promise.resolve([]);
    return this.leasesRepository.find({
      where: {
        tenantId: In(tenantIds),
        occupiesRoom: true,
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations: { room: { apartment: true } },
      order: { startDate: 'DESC', id: 'ASC' },
    });
  }

  /** 查询全部在管的生效租约，可按公寓和房间号缩小抄表范围。 */
  findActive(
    relations?: FindOptionsRelations<Lease>,
    filter?: { apartmentId?: string; keyword?: string },
  ): Promise<Lease[]> {
    const room = {
      ...(filter?.apartmentId ? { apartmentId: filter.apartmentId } : {}),
      ...(filter?.keyword ? { roomNo: ILike(`%${filter.keyword}%`) } : {}),
    };
    return this.leasesRepository.find({
      where: {
        ...(Object.keys(room).length ? { room } : {}),
        occupiesRoom: true,
        legacyStage: IsNull(),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations,
      order: { startDate: 'DESC' },
    });
  }

  /** 上游退出使用占用口径，包含待首款与退租中的租约。 */
  findOccupyingByApartment(apartmentId: string): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: {
        occupiesRoom: true,
        room: { apartmentId },
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations: { room: true },
      order: { startDate: 'DESC' },
    });
  }

  /** 当日现场抄表归属实际占房的租约；起租前的读数可无租约。 */
  findByRoomOnDate(roomId: string, date: Date): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: {
        roomId,
        occupiesRoom: true,
        startDate: LessThanOrEqual(date),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
    });
  }
}
