import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ description: 'Refresh token a renovar' })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}
