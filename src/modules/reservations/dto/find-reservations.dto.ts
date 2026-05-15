import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class FindReservationsDto {
  @ApiPropertyOptional({ description: 'Filtrar por userId (solo admin/librarian)' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por itemId' })
  @IsOptional()
  @IsUUID()
  itemId?: string;
}
