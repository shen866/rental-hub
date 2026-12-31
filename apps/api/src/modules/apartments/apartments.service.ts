import { addressParts } from '../../shared/apartment-address';
import { presentRoom } from './services/room-presentation';
import { WorkOrderAvailabilityService } from '../work-orders';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { lockApartmentForRead } from './services/property-transaction-queries';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import {
  Apartment,
  EDITABLE_APARTMENT_STATUSES,
} from './entities/apartment.entity';

/** 公寓管理 */
@Injectable()
export class ApartmentsService {
  constructor(
    @InjectRepository(Apartment)
    private readonly apartmentsRepository: Repository<Apartment>,
    private readonly workOrderAvailability: WorkOrderAvailabilityService,
  ) {}

  /** 不向当前用户披露占用外部迁入编号的其他公寓信息。 */
  async setImportedApartmentCode(
    manager: EntityManager,
    id: string,
    code: string,
  ) {
    try {
      return await manager.getRepository(Apartment).update(id, { code });
    } catch (error) {
      if (
        error instanceof Error &&
        'constraint' in error &&
        error.constraint === 'uq_apartments_code'
      )
        throw new ConflictException('公寓编号不可用，请核对迁入文件');
      throw error;
    }
  }

  /** 读取公寓档案以及房间的维修状态。 */
  async getById(id: string): Promise<Apartment> {
    const apartment = await this.apartmentsRepository.findOne({
      where: { id },
      relations: { rooms: true },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    // 经营权视图不投影结构化地址，按同一公寓读取当前档案。
    const [address] = await this.apartmentsRepository.query<
      Pick<
        Apartment,
        'address' | 'provinceCode' | 'cityCode' | 'countyCode' | 'addressDetail'
      >[]
    >(
      'SELECT address,"provinceCode","cityCode","countyCode","addressDetail" FROM apartments WHERE id=$1 AND "deletedAt" IS NULL',
      [id],
    );
    if (!address) throw new NotFoundException('公寓不存在');
    Object.assign(apartment, address);
    apartment.rooms = (apartment.rooms ?? []).filter(
      (room) => !room.importBatchId || room.managedAt,
    );
    const blockedRooms = await this.workOrderAvailability.blockedRoomIds();
    apartment.rooms = apartment.rooms.map((room) =>
      presentRoom(room, blockedRooms),
    );
    apartment.isRenovating = (
      await this.workOrderAvailability.affectedApartmentIds()
    ).has(apartment.id);
    return apartment;
  }

  /** 更新公寓信息 */
  async update(id: string, data: UpdateApartmentDto): Promise<void> {
    if (data.countyCode && !data.address)
      throw new BadRequestException('请选择完整地址');
    const { countyCode, ...patch } = data;
    if (!patch.address) {
      const { affected } = await this.apartmentsRepository.update(id, patch);
      if (!affected) throw new NotFoundException('公寓不存在');
      return;
    }
    const parts = addressParts(patch.address, countyCode);
    await this.apartmentsRepository.manager.transaction(async (manager) => {
      const { affected } = await manager
        .getRepository(Apartment)
        .update(id, patch);
      if (!affected) throw new NotFoundException('公寓不存在');
      await manager.query(
        'UPDATE apartments SET "provinceCode"=$2,"cityCode"=$3,"countyCode"=$4,"addressDetail"=$5 WHERE id=$1',
        [
          id,
          parts.provinceCode,
          parts.cityCode,
          parts.countyCode,
          parts.addressDetail,
        ],
      );
    });
  }

  /** 校验公寓当前是否允许维护房间 */
  async assertApartmentEditable(
    apartmentId: string,
    manager?: EntityManager,
  ): Promise<Apartment> {
    const apartment = manager
      ? await lockApartmentForRead(manager, apartmentId)
      : await this.apartmentsRepository.findOne({ where: { id: apartmentId } });
    if (!apartment) throw new NotFoundException('公寓不存在');
    if (!EDITABLE_APARTMENT_STATUSES.includes(apartment.status)) {
      throw new BadRequestException('当前公寓状态不允许维护房间');
    }
    return apartment;
  }

  /** 校验公寓当前是否允许出租 */
  async assertApartmentRentable(
    apartmentId: string,
    manager?: EntityManager,
  ): Promise<Apartment> {
    const apartment = await this.apartmentRepo(manager).findOne({
      where: { id: apartmentId },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    if (!apartment.canRent) {
      throw new BadRequestException('拿房合同尚未生效或已到期，无法新增出租');
    }
    return apartment;
  }

  private apartmentRepo(manager?: EntityManager) {
    return manager
      ? manager.getRepository(Apartment)
      : this.apartmentsRepository;
  }
}
