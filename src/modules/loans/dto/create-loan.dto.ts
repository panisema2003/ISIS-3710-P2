import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsUUID } from 'class-validator';

export class CreateLoanDto {
  @ApiProperty({ description: 'UUID del usuario que toma el préstamo' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: 'UUID del item a prestar' })
  @IsUUID()
  itemId: string;

  @ApiProperty({
    description: 'Fecha límite de devolución (ISO 8601). Debe ser > ahora y ≤ 30 días.',
    example: '2026-06-15T23:59:59Z',
  })
  @IsDateString()
  dueAt: string;
}
