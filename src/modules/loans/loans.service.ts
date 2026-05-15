import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Loan } from './entities/loan.entity';
import { LoanStatus, TERMINAL_STATUSES } from './enums/loan-status.enum';
import { CreateLoanDto } from './dto/create-loan.dto';
import { FindLoansDto } from './dto/find-loans.dto';
import { Item } from '../items/entities/item.entity';
import { Reservation } from '../reservations/entities/reservation.entity';
import { UsersService } from '../users/users.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '../users/enums/user-role.enum';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const RESERVATION_WINDOW_MS = 48 * 60 * 60 * 1000;

@Injectable()
export class LoansService {
  constructor(
    @InjectRepository(Loan)
    private readonly loansRepository: Repository<Loan>,
    @InjectRepository(Item)
    private readonly itemsRepository: Repository<Item>,
    @InjectRepository(Reservation)
    private readonly reservationsRepository: Repository<Reservation>,
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
  ) {}

  async create(dto: CreateLoanDto): Promise<Loan> {
    const loanedAt = new Date();
    const dueAt = new Date(dto.dueAt);

    this.assertValidDates(loanedAt, dueAt);

    await this.assertUserExists(dto.userId);
    await this.assertItemExists(dto.itemId);
    await this.assertItemAvailable(dto.itemId);
    // R-B1.4: si hay cola de reservas, solo el primero puede tomar el item
    await this.assertReservationQueueAllows(dto.itemId, dto.userId);
    await this.assertUserUnderLoanLimit(dto.userId);

    const loan = this.loansRepository.create({
      userId: dto.userId,
      itemId: dto.itemId,
      loanedAt,
      dueAt,
      status: LoanStatus.ACTIVE,
      fineAmount: 0,
    });

    return this.loansRepository.save(loan);
  }

  async findAll(dto: FindLoansDto, actor: AuthenticatedUser): Promise<Loan[]> {
    const qb = this.loansRepository
      .createQueryBuilder('loan')
      .orderBy('loan.createdAt', 'DESC');

    if (actor.role === UserRole.MEMBER) {
      qb.andWhere('loan.userId = :actorId', { actorId: actor.id });
    } else {
      if (dto.userId) {
        qb.andWhere('loan.userId = :userId', { userId: dto.userId });
      }
    }

    if (dto.itemId) {
      qb.andWhere('loan.itemId = :itemId', { itemId: dto.itemId });
    }

    if (dto.status === LoanStatus.OVERDUE) {
      qb.andWhere(
        `(loan.status = :overdue
          OR (loan.status = :active AND loan.dueAt < :now AND loan.returnedAt IS NULL))`,
        {
          overdue: LoanStatus.OVERDUE,
          active: LoanStatus.ACTIVE,
          now: new Date(),
        },
      );
    } else if (dto.status) {
      qb.andWhere('loan.status = :status', { status: dto.status });
    }

    return qb.getMany();
  }

  async findById(id: string, actor: AuthenticatedUser): Promise<Loan> {
    const loan = await this.loansRepository.findOne({ where: { id } });
    if (!loan) {
      throw new NotFoundException(`Préstamo con id ${id} no encontrado`);
    }

    if (actor.role === UserRole.MEMBER && loan.userId !== actor.id) {
      throw new ForbiddenException('No tienes acceso a este préstamo');
    }

    return loan;
  }

  async returnLoan(id: string): Promise<Loan> {
    const loan = await this.assertLoanExists(id);

    if ((TERMINAL_STATUSES as readonly LoanStatus[]).includes(loan.status)) {
      throw new BadRequestException(
        `No se puede devolver un préstamo en estado "${loan.status}"`,
      );
    }

    const returnedAt = new Date();
    const daysOverdue = Math.max(
      0,
      Math.ceil((returnedAt.getTime() - loan.dueAt.getTime()) / MS_PER_DAY),
    );
    const dailyFineRate = this.configService.get<number>('loans.dailyFineRate', 0.5);

    loan.returnedAt = returnedAt;
    loan.fineAmount = daysOverdue * dailyFineRate;
    loan.status = LoanStatus.RETURNED;

    const saved = await this.loansRepository.save(loan);

    // R-B1.2: notificar al primero de la cola de reservas
    await this.notifyNextReservation(loan.itemId);

    return saved;
  }

  async markLost(id: string): Promise<Loan> {
    const loan = await this.assertLoanExists(id);

    if ((TERMINAL_STATUSES as readonly LoanStatus[]).includes(loan.status)) {
      throw new BadRequestException(
        `No se puede marcar como perdido un préstamo en estado "${loan.status}"`,
      );
    }

    loan.status = LoanStatus.LOST;
    return this.loansRepository.save(loan);
  }

  // ── Métodos privados de invariantes ─────────────────────────────────────

  private assertValidDates(loanedAt: Date, dueAt: Date): void {
    if (dueAt <= loanedAt) {
      throw new BadRequestException(
        'La fecha de devolución debe ser posterior a la fecha de préstamo',
      );
    }

    const maxLoanDays = this.configService.get<number>('loans.maxLoanDays', 30);
    const diffDays = (dueAt.getTime() - loanedAt.getTime()) / MS_PER_DAY;

    if (diffDays > maxLoanDays) {
      throw new BadRequestException(
        `La ventana máxima de préstamo es de ${maxLoanDays} días`,
      );
    }
  }

  private async assertUserExists(userId: string): Promise<void> {
    await this.usersService.findById(userId);
  }

  private async assertItemExists(itemId: string): Promise<void> {
    const item = await this.itemsRepository.findOne({
      where: { id: itemId, isActive: true },
    });
    if (!item) {
      throw new NotFoundException(`Item con id ${itemId} no encontrado`);
    }
  }

  private async assertItemAvailable(itemId: string): Promise<void> {
    const activeLoan = await this.loansRepository.findOne({
      where: {
        itemId,
        status: In([LoanStatus.ACTIVE, LoanStatus.OVERDUE]),
      },
    });

    if (activeLoan) {
      throw new ConflictException(
        `El item ya está prestado (préstamo activo: ${activeLoan.id})`,
      );
    }
  }

  // R-B1.4: si hay cola activa, solo el primero puede tomar el item
  private async assertReservationQueueAllows(
    itemId: string,
    userId: string,
  ): Promise<void> {
    const now = new Date();

    const firstInQueue = await this.reservationsRepository
      .createQueryBuilder('r')
      .where('r.itemId = :itemId', { itemId })
      .andWhere('r.cancelledAt IS NULL')
      .andWhere(
        '(r.fulfilledAt IS NULL OR (r.fulfilledAt IS NOT NULL AND r.expiresAt > :now))',
        { now },
      )
      .orderBy('r.createdAt', 'ASC')
      .getOne();

    if (!firstInQueue) return;

    if (firstInQueue.userId !== userId) {
      throw new ForbiddenException(
        `El item tiene una cola de reservas activa. ` +
          `Solo el primer usuario en espera puede tomarlo en este momento.`,
      );
    }
  }

  private async assertUserUnderLoanLimit(userId: string): Promise<void> {
    const maxActive = this.configService.get<number>('loans.maxActivePerUser', 3);

    const activeCount = await this.loansRepository.count({
      where: {
        userId,
        status: In([LoanStatus.ACTIVE, LoanStatus.OVERDUE]),
      },
    });

    if (activeCount >= maxActive) {
      throw new ConflictException(
        `El usuario ya tiene ${maxActive} préstamos activos simultáneos`,
      );
    }
  }

  // R-B1.2: al devolver, notificar al primero pendiente de la cola
  private async notifyNextReservation(itemId: string): Promise<void> {
    const nextReservation = await this.reservationsRepository
      .createQueryBuilder('r')
      .where('r.itemId = :itemId', { itemId })
      .andWhere('r.cancelledAt IS NULL')
      .andWhere('r.fulfilledAt IS NULL')
      .orderBy('r.createdAt', 'ASC')
      .getOne();

    if (!nextReservation) return;

    const now = new Date();
    nextReservation.fulfilledAt = now;
    nextReservation.expiresAt = new Date(now.getTime() + RESERVATION_WINDOW_MS);
    await this.reservationsRepository.save(nextReservation);
  }

  private async assertLoanExists(id: string): Promise<Loan> {
    const loan = await this.loansRepository.findOne({ where: { id } });
    if (!loan) {
      throw new NotFoundException(`Préstamo con id ${id} no encontrado`);
    }
    return loan;
  }
}
