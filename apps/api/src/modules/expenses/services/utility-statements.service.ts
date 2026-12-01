import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UtilityStatement } from '../entities/utility-statement.entity';

@Injectable()
export class UtilityStatementsService {
  constructor(private readonly db: DataSource) {}

  list(id: string) {
    return this.db.getRepository(UtilityStatement).find({
      where: { expense: { masterLeaseId: id } },
      relations: { expense: true },
      order: { expense: { periodStart: 'DESC', createdAt: 'DESC' } },
    });
  }

  async file(expenseId: string) {
    const statement = await this.db.getRepository(UtilityStatement).findOne({
      where: { expenseId },
      select: { filename: true, data: true },
    });
    if (!statement) throw new NotFoundException('账单不存在');
    return {
      filename: statement.filename,
      base64: statement.data.toString('base64'),
    };
  }
}
