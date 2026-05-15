import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LoansService } from './loans.service';
import { CreateLoanDto } from './dto/create-loan.dto';
import { FindLoansDto } from './dto/find-loans.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { UserRole } from '../users/enums/user-role.enum';
import { Loan } from './entities/loan.entity';

@ApiTags('loans')
@ApiBearerAuth()
@Controller('loans')
export class LoansController {
  constructor(private readonly loansService: LoansService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.ADMIN, UserRole.LIBRARIAN)
  @ApiOperation({ summary: 'Crear préstamo (admin/librarian)' })
  create(@Body() dto: CreateLoanDto): Promise<Loan> {
    return this.loansService.create(dto);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Listar préstamos (member ve solo los suyos)' })
  findAll(
    @Query() dto: FindLoansDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<Loan[]> {
    return this.loansService.findAll(dto, actor);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Detalle de préstamo' })
  findById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<Loan> {
    return this.loansService.findById(id, actor);
  }

  @Patch(':id/return')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.LIBRARIAN)
  @ApiOperation({ summary: 'Marcar préstamo como devuelto y calcular multa' })
  returnLoan(@Param('id', ParseUUIDPipe) id: string): Promise<Loan> {
    return this.loansService.returnLoan(id);
  }

  @Patch(':id/mark-lost')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.LIBRARIAN)
  @ApiOperation({ summary: 'Marcar préstamo como perdido' })
  markLost(@Param('id', ParseUUIDPipe) id: string): Promise<Loan> {
    return this.loansService.markLost(id);
  }
}
