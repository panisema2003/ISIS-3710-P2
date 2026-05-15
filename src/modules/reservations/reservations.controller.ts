import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReservationsService } from './reservations.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { FindReservationsDto } from './dto/find-reservations.dto';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Reservation } from './entities/reservation.entity';

@ApiTags('reservations')
@ApiBearerAuth()
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Crear reserva (falla si el item está disponible)',
  })
  create(
    @Body() dto: CreateReservationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<Reservation> {
    return this.reservationsService.create(dto, actor);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Listar reservas (member ve solo las suyas)' })
  findAll(
    @Query() dto: FindReservationsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<Reservation[]> {
    return this.reservationsService.findAll(dto, actor);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancelar reserva propia' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<Reservation> {
    return this.reservationsService.cancel(id, actor);
  }
}
