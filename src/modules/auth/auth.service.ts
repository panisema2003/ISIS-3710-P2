import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { RefreshToken } from './entities/refresh-token.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

const MS_7_DAYS = 7 * 24 * 60 * 60 * 1000;

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface JwtPayload {
  sub: string;
  email: string;
  role: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepository: Repository<RefreshToken>,
  ) {}

  async register(
    dto: RegisterDto,
  ): Promise<AuthTokens & { user: User }> {
    const existing = await this.usersService.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('Ya existe un usuario con ese correo electrónico');
    }

    const saltRounds = this.configService.get<number>('bcrypt.saltRounds', 10);
    const passwordHash = await bcrypt.hash(dto.password, saltRounds);

    const user = await this.usersService.save({
      email: dto.email,
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
      role: UserRole.MEMBER,
      isActive: true,
    });

    const tokens = await this.signAndPersistTokens(user);
    return { ...tokens, user };
  }

  async login(dto: LoginDto): Promise<AuthTokens & { user: User }> {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const tokens = await this.signAndPersistTokens(user);
    return { ...tokens, user };
  }

  async refresh(rawRefreshToken: string): Promise<{ accessToken: string }> {
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret');

    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(rawRefreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Token de refresco inválido o expirado');
    }

    const stored = await this.refreshTokenRepository.findOne({
      where: { token: rawRefreshToken, userId: payload.sub },
    });

    if (!stored) {
      throw new UnauthorizedException('Token de refresco no encontrado');
    }

    if (stored.revokedAt !== null) {
      throw new ForbiddenException('Token de refresco revocado');
    }

    if (stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Token de refresco expirado');
    }

    const user = await this.usersService.findById(payload.sub);
    return { accessToken: this.signAccessToken(user) };
  }

  async logout(rawRefreshToken: string): Promise<void> {
    const stored = await this.refreshTokenRepository.findOne({
      where: { token: rawRefreshToken },
    });

    if (!stored) {
      throw new NotFoundException('Token de refresco no encontrado');
    }

    if (stored.revokedAt !== null) {
      throw new ForbiddenException('El token ya fue revocado');
    }

    stored.revokedAt = new Date();
    await this.refreshTokenRepository.save(stored);
  }

  private async signAndPersistTokens(user: User): Promise<AuthTokens> {
    const accessToken = this.signAccessToken(user);
    const refreshToken = this.signRefreshToken(user);

    await this.refreshTokenRepository.save({
      userId: user.id,
      token: refreshToken,
      expiresAt: new Date(Date.now() + MS_7_DAYS),
    });

    return { accessToken, refreshToken };
  }

  private signAccessToken(user: User): string {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    return this.jwtService.sign(payload);
  }

  private signRefreshToken(user: User): string {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret');
    const refreshExpiresIn = this.configService.get<string>('jwt.refreshExpiresIn', '7d');

    return this.jwtService.sign(payload, {
      secret: refreshSecret,
      expiresIn: refreshExpiresIn,
    });
  }
}
