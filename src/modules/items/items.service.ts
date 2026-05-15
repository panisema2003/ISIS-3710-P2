import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Item } from './entities/item.entity';
import { CreateItemDto } from './dto/create-item.dto';
import { UpdateItemDto } from './dto/update-item.dto';
import { FindItemsDto } from './dto/find-items.dto';

export interface ItemWithAvailability extends Item {
  isAvailable: boolean;
}

@Injectable()
export class ItemsService {
  constructor(
    @InjectRepository(Item)
    private readonly itemsRepository: Repository<Item>,
  ) {}

  async create(dto: CreateItemDto): Promise<Item> {
    const existing = await this.itemsRepository.findOne({
      where: { code: dto.code },
    });
    if (existing) {
      throw new ConflictException(`Ya existe un item con el código ${dto.code}`);
    }
    const item = this.itemsRepository.create(dto);
    return this.itemsRepository.save(item);
  }

  async findAll(dto: FindItemsDto): Promise<ItemWithAvailability[]> {
    const qb = this.itemsRepository
      .createQueryBuilder('item')
      .addSelect(
        `(NOT EXISTS (
          SELECT 1 FROM loans l
          WHERE l."itemId" = item.id
          AND l.status IN ('active', 'overdue')
        ))`,
        'item_isAvailable',
      )
      .where('item.isActive = :isActive', { isActive: true });

    if (dto.type) {
      qb.andWhere('item.type = :type', { type: dto.type });
    }

    const { entities, raw } = await qb.getRawAndEntities();

    return entities.map((item, idx) => ({
      ...item,
      isAvailable: this.parseBoolean(raw[idx].item_isAvailable),
    }));
  }

  async findById(id: string): Promise<ItemWithAvailability> {
    const qb = this.itemsRepository
      .createQueryBuilder('item')
      .addSelect(
        `(NOT EXISTS (
          SELECT 1 FROM loans l
          WHERE l."itemId" = item.id
          AND l.status IN ('active', 'overdue')
        ))`,
        'item_isAvailable',
      )
      .where('item.id = :id', { id })
      .andWhere('item.isActive = :isActive', { isActive: true });

    const { entities, raw } = await qb.getRawAndEntities();

    if (!entities.length) {
      throw new NotFoundException(`Item con id ${id} no encontrado`);
    }

    return {
      ...entities[0],
      isAvailable: this.parseBoolean(raw[0].item_isAvailable),
    };
  }

  async update(id: string, dto: UpdateItemDto): Promise<Item> {
    const item = await this.assertExists(id);
    Object.assign(item, dto);
    return this.itemsRepository.save(item);
  }

  async softDelete(id: string): Promise<void> {
    const item = await this.assertExists(id);
    item.isActive = false;
    await this.itemsRepository.save(item);
  }

  async assertExists(id: string): Promise<Item> {
    const item = await this.itemsRepository.findOne({
      where: { id, isActive: true },
    });
    if (!item) {
      throw new NotFoundException(`Item con id ${id} no encontrado`);
    }
    return item;
  }

  private parseBoolean(value: unknown): boolean {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === true || value === 1) return true;
    return false;
  }
}
