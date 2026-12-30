import { Matches, IsISO8601, IsNumber, Max, Min } from 'class-validator';

export class ApartmentExitDto {
  @Matches(/^[a-f0-9]{64}$/) previewToken: string;
  @IsISO8601({ strict: true })
  exitedAt: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  income: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  expense: number;
}
export class ImpactLeaseDto {
  id: string;
  ref: string;
  room: string;
  start: string;
  end?: string;
  checkout?: string;
  transfer?: string;
  arrears: number;
  deposit: number;
  prepaid: number;
}
export class ExitImpactDto {
  rooms: number;
  transfers: number;
  leases: ImpactLeaseDto[];
  token: string;
}
