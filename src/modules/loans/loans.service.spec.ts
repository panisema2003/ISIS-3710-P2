import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { In } from 'typeorm';
import { LoansService } from './loans.service';
import { Loan } from './entities/loan.entity';
import { LoanStatus } from './enums/loan-status.enum';
import { Item } from '../items/entities/item.entity';
import { Reservation } from '../reservations/entities/reservation.entity';
import { UsersService } from '../users/users.service';
import { UserRole } from '../users/enums/user-role.enum';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

const mockLoanRepo = () => ({
  findOne: jest.fn(),
  count: jest.fn(),
  create: jest.fn(),
  save: jest.fn(),
});

const mockItemRepo = () => ({
  findOne: jest.fn(),
});

const mockReservationRepo = () => ({
  createQueryBuilder: jest.fn().mockReturnValue({
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(null),
  }),
  save: jest.fn(),
});

const mockUsersService = () => ({
  findById: jest.fn(),
});

const mockConfigService = () => ({
  get: jest.fn((key: string, defaultVal?: unknown) => {
    const map: Record<string, unknown> = {
      'loans.maxLoanDays': 30,
      'loans.maxActivePerUser': 3,
      'loans.dailyFineRate': 0.5,
    };
    return key in map ? map[key] : defaultVal;
  }),
});

const adminActor: AuthenticatedUser = {
  id: 'admin-id',
  email: 'admin@lib.com',
  role: UserRole.ADMIN,
};

describe('LoansService', () => {
  let service: LoansService;
  let loanRepo: ReturnType<typeof mockLoanRepo>;
  let itemRepo: ReturnType<typeof mockItemRepo>;
  let usersService: ReturnType<typeof mockUsersService>;
  // reservationRepo mock needed by LoansService constructor (B1)

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoansService,
        { provide: getRepositoryToken(Loan), useFactory: mockLoanRepo },
        { provide: getRepositoryToken(Item), useFactory: mockItemRepo },
        { provide: getRepositoryToken(Reservation), useFactory: mockReservationRepo },
        { provide: UsersService, useFactory: mockUsersService },
        { provide: ConfigService, useFactory: mockConfigService },
      ],
    }).compile();

    service = module.get(LoansService);
    loanRepo = module.get(getRepositoryToken(Loan));
    itemRepo = module.get(getRepositoryToken(Item));
    usersService = module.get(UsersService);
  });

  describe('create', () => {
    const dueAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const dto = {
      userId: 'user-uuid',
      itemId: 'item-uuid',
      dueAt,
    };

    it('crea préstamo cuando item disponible, usuario bajo el límite y fechas válidas', async () => {
      usersService.findById.mockResolvedValue({ id: 'user-uuid' });
      itemRepo.findOne.mockResolvedValue({ id: 'item-uuid', isActive: true });
      loanRepo.findOne.mockResolvedValue(null);
      loanRepo.count.mockResolvedValue(0);

      const saved = { id: 'loan-uuid', ...dto, status: LoanStatus.ACTIVE, fineAmount: 0 };
      loanRepo.create.mockReturnValue(saved);
      loanRepo.save.mockResolvedValue(saved);

      const result = await service.create(dto);

      expect(result.status).toBe(LoanStatus.ACTIVE);
      expect(loanRepo.save).toHaveBeenCalledTimes(1);
    });

    it('lanza ConflictException si el item ya tiene un préstamo activo (R2)', async () => {
      usersService.findById.mockResolvedValue({ id: 'user-uuid' });
      itemRepo.findOne.mockResolvedValue({ id: 'item-uuid', isActive: true });
      loanRepo.findOne.mockResolvedValue({ id: 'existing-loan-id', status: LoanStatus.ACTIVE });

      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });

    it('lanza ConflictException si el usuario ya tiene 3 préstamos activos (R3)', async () => {
      usersService.findById.mockResolvedValue({ id: 'user-uuid' });
      itemRepo.findOne.mockResolvedValue({ id: 'item-uuid', isActive: true });
      loanRepo.findOne.mockResolvedValue(null);
      loanRepo.count.mockResolvedValue(3);

      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('returnLoan', () => {
    it('calcula multa correctamente: dueAt hace 5 días → fineAmount = 2.50 (R4)', async () => {
      // 4.5 días en el pasado: ceil(4.5) = 5 → 5 × 0.50 = 2.50
      const dueAt = new Date(Date.now() - 4.5 * 24 * 60 * 60 * 1000);

      const existingLoan: Partial<Loan> = {
        id: 'loan-uuid',
        status: LoanStatus.ACTIVE,
        dueAt,
        returnedAt: null,
        fineAmount: 0,
      };

      loanRepo.findOne.mockResolvedValue(existingLoan);
      loanRepo.save.mockImplementation((loan: Loan) => Promise.resolve(loan));

      const result = await service.returnLoan('loan-uuid');

      expect(result.status).toBe(LoanStatus.RETURNED);
      expect(result.fineAmount).toBe(2.5);
      expect(result.returnedAt).toBeInstanceOf(Date);
    });

    it('lanza BadRequestException si el préstamo ya está devuelto (R5)', async () => {
      loanRepo.findOne.mockResolvedValue({
        id: 'loan-uuid',
        status: LoanStatus.RETURNED,
        dueAt: new Date(),
      });

      await expect(service.returnLoan('loan-uuid')).rejects.toThrow(BadRequestException);
    });

    it('lanza BadRequestException si el préstamo está en estado lost (R5)', async () => {
      loanRepo.findOne.mockResolvedValue({
        id: 'loan-uuid',
        status: LoanStatus.LOST,
        dueAt: new Date(),
      });

      await expect(service.returnLoan('loan-uuid')).rejects.toThrow(BadRequestException);
    });

    it('lanza NotFoundException si el préstamo no existe', async () => {
      loanRepo.findOne.mockResolvedValue(null);
      await expect(service.returnLoan('bad-id')).rejects.toThrow(NotFoundException);
    });
  });
});
