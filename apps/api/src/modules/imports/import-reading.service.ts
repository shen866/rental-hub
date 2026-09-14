import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Lease } from '../leases/entities/lease.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { HistoryImporter } from './importers/history-importer';
import {
  HistoryRowValidator,
  dateKeyOf,
} from './validators/history-row.validator';
import { ImportReadingDto } from './dto/import-reading.dto';

@Injectable()
export class ImportReadingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly importer: HistoryImporter,
    private readonly validator: HistoryRowValidator,
  ) {}

  /** 在当前租约内补充历史读数，复用文件导入的归属、日期、表号和重复校验。 */
  async create(leaseId: string, input: ImportReadingDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(1788800000)');
      const lease = await manager.getRepository(Lease).findOne({
        where: { id: leaseId },
        relations: { room: { apartment: true } },
        lock: { mode: 'pessimistic_write', tables: ['leases'] },
      });
      if (!lease?.importHandover) throw new NotFoundException('导入租约不存在');
      const state = lease.importHandover;
      if (state.managementStatus === 'MANAGED')
        throw new BadRequestException('已启用租约请在抄表管理中办理');
      const parsed = this.validator.validate({
        leases: [],
        bills: [],
        readings: [
          {
            ...input,
            rowNumber: 2,
            apartmentName: lease.room.apartment.name,
            roomNo: lease.room.roomNo,
            leaseRef: state.leaseRef,
          },
        ],
      });
      if (parsed.errors.length)
        throw new BadRequestException(
          parsed.errors.map((error) => error.message).join('；'),
        );
      const readingDate = parsed.data.readings[0].readingDate!;
      if (readingDate < dateKeyOf(lease.startDate))
        throw new BadRequestException('读数不能早于当前租约起租日期');
      await this.importer.execute(
        manager,
        parsed.data,
        {
          sourceName: state.sourceName,
          takeoverDate: state.takeoverDate,
          mode: 'SUPPLEMENT',
        },
        state.batchId,
        operatorId,
      );
      state.revision = (state.revision ?? 0) + 1;
      await manager.getRepository(Lease).save(lease);
      return manager
        .getRepository(MeterReading)
        .find({ where: { leaseId }, order: { readingDate: 'DESC' } });
    });
  }
}
