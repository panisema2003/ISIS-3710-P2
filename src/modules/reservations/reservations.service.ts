import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Reservation } from './entities/reservation.entity';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { FindReservationsDto } from './dto/find-reservations.dto';
import { Item } from '../items/entities/item.entity';
import { Loan } from '../loans/entities/loan.entity';
import { LoanStatus } from '../loans/enums/loan-status.enum';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '../users/enums/user-role.enum';

const RESERVATION_WINDOW_HOURS = 48;

@Injectable()
export class ReservationsService {
  constructor(
    @InjectRepository(Reservation)
    private readonly reservationsRepository: Repository<Reservation>,
    @InjectRepository(Item)
    private readonly itemsRepository: Repository<Item>,
    @InjectRepository(Loan)
    private readonly loansRepository: Repository<Loan>,
  ) {}

  async create(
    dto: CreateReservationDto,
    actor: AuthenticatedUser,
  ): Promise<Reservation> {
    await this.assertItemExists(dto.itemId);
    await this.assertItemIsLoaned(dto.itemId);
    await this.assertNoPendingReservation(dto.itemId, actor.id);

    const reservation = this.reservationsRepository.create({
      userId: actor.id,
      itemId: dto.itemId,
    });

    return this.reservationsRepository.save(reservation);
  }

  async findAll(
    dto: FindReservationsDto,
    actor: AuthenticatedUser,
  ): Promise<Reservation[]> {
    const qb = this.reservationsRepository
      .createQueryBuilder('r')
      .orderBy('r.createdAt', 'ASC');

    if (actor.role === UserRole.MEMBER) {
      qb.andWhere('r.userId = :actorId', { actorId: actor.id });
    } else {
      if (dto.userId) {
        qb.andWhere('r.userId = :userId', { userId: dto.userId });
      }
    }

    if (dto.itemId) {
      qb.andWhere('r.itemId = :itemId', { itemId: dto.itemId });
    }

    return qb.getMany();
  }

  async cancel(id: string, actor: AuthenticatedUser): Promise<Reservation> {
    const reservation = await this.reservationsRepository.findOne({
      where: { id },
    });

    if (!reservation) {
      throw new NotFoundException(`Reserva con id ${id} no encontrada`);
    }

    if (reservation.userId !== actor.id && actor.role === UserRole.MEMBER) {
      throw new ForbiddenException('Solo puedes cancelar tus propias reservas');
    }

    if (reservation.cancelledAt !== null) {
      throw new BadRequestException('La reserva ya está cancelada');
    }

    reservation.cancelledAt = new Date();
    return this.reservationsRepository.save(reservation);
  }

  private async assertItemExists(itemId: string): Promise<void> {
    const item = await this.itemsRepository.findOne({
      where: { id: itemId, isActive: true },
    });
    if (!item) {
      throw new NotFoundException(`Item con id ${itemId} no encontrado`);
    }
  }

  private async assertItemIsLoaned(itemId: string): Promise<void> {
    const activeLoan = await this.loansRepository.findOne({
      where: {
        itemId,
        status: In([LoanStatus.ACTIVE, LoanStatus.OVERDUE]),
      },
    });

    if (!activeLoan) {
      throw new BadRequestException(
        'El item está disponible; puedes tomarlo prestado directamente sin reservar',
      );
    }
  }

  private async assertNoPendingReservation(
    itemId: string,
    userId: string,
  ): Promise<void> {
    const now = new Date();

    const existing = await this.reservationsRepository
      .createQueryBuilder('r')
      .where('r.itemId = :itemId', { itemId })
      .andWhere('r.userId = :userId', { userId })
      .andWhere('r.cancelledAt IS NULL')
      .andWhere(
        '(r.fulfilledAt IS NULL OR (r.fulfilledAt IS NOT NULL AND r.expiresAt > :now))',
        { now },
      )
      .getOne();

    if (existing) {
      throw new ConflictException(
        'Ya tienes una reserva activa para este item',
      );
    }
  }
}
