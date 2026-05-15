import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, MaxLength } from 'class-validator';
import { ItemType } from '../enums/item-type.enum';

export class CreateItemDto {
  @ApiProperty({ example: 'BK-0042' })
  @IsString()
  @MaxLength(32)
  code: string;

  @ApiProperty({ example: 'El Quijote' })
  @IsString()
  @MaxLength(255)
  title: string;

  @ApiProperty({ enum: ItemType, example: ItemType.BOOK })
  @IsEnum(ItemType)
  type: ItemType;
}
