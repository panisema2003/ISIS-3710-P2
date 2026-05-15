import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class LogoutDto {
  @ApiProperty({ description: 'Refresh token a revocar' })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}
