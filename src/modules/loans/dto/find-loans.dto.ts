import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { LoanStatus } from '../enums/loan-status.enum';

export class FindLoansDto {
  @ApiPropertyOptional({ description: 'Filtrar por userId' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por itemId' })
  @IsOptional()
  @IsUUID()
  itemId?: string;

  @ApiPropertyOptional({ enum: LoanStatus, description: 'Filtrar por status' })
  @IsOptional()
  @IsEnum(LoanStatus)
  status?: LoanStatus;
}
