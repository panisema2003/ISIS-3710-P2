# Library Loans API — ISIS 3710 Examen Parcial

Sistema de gestión de préstamos de libros y equipos audiovisuales para la Biblioteca Central.

## Arranque (evaluación)

```bash
cp .env.example .env
docker compose up -d
npm install
npm run migration:run
npm run start:dev
```

Swagger UI: [http://localhost:3000/api/docs](http://localhost:3000/api/docs)

## Credenciales de prueba

`POST /api/auth/register` siempre crea usuarios con rol `member`.

Para probar endpoints de `admin` o `librarian`, registre un usuario y luego actualice su rol directamente en la BD:

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@test.com';
UPDATE users SET role = 'librarian' WHERE email = 'librarian@test.com';
```

## Decisión sobre transición automática a `overdue` (§4.4 R5)

La transición `active → overdue` es **derivada en lectura**, no persiste en BD automáticamente.

- `GET /loans?status=overdue` devuelve todos los préstamos con `status = 'overdue'` **o** con `status = 'active' AND dueAt < now() AND returnedAt IS NULL`.
- No se ejecuta ningún cron job. El estado en BD permanece `active` hasta que se ejecute `PATCH /loans/:id/return` o `PATCH /loans/:id/mark-lost`.
- Esta decisión simplifica el sistema sin sacrificar corrección en la consulta: el evaluador verá los préstamos vencidos siempre que use el filtro `?status=overdue`.

## Bonos implementados

- **B1 — Cola FIFO de reservas (+8%)**: entidad `Reservation`, endpoints `POST/GET/DELETE /reservations`, reglas R-B1.1 a R-B1.4.
- **B2 — Refresh tokens stateful (+5%)**: entidad `RefreshToken`, `POST /auth/refresh` y `POST /auth/logout`. Login/register devuelven `{ accessToken, refreshToken, user }`.
- **B3 — GitHub Actions CI (+4% + 1% docker)**: `.github/workflows/ci.yml` con Postgres efímero, lint, test y `docker build`. `Dockerfile` multi-stage Node 20 Alpine.

## Endpoints disponibles

### Auth (público)
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/auth/register` | Crea usuario con rol `member` |
| POST | `/api/auth/login` | Inicia sesión, devuelve `accessToken` |
| GET | `/api/auth/me` | Perfil del usuario autenticado |
| POST | `/api/auth/refresh` | Nuevo accessToken con refreshToken válido (B2) |
| POST | `/api/auth/logout` | Revocar refreshToken (B2) |

### Items (autenticado)
| Método | Ruta | Roles | Descripción |
|---|---|---|---|
| POST | `/api/items` | admin, librarian | Crear item |
| GET | `/api/items` | todos | Listar items activos con `isAvailable` |
| GET | `/api/items/:id` | todos | Detalle con `isAvailable` |
| PATCH | `/api/items/:id` | admin, librarian | Actualizar `title`/`type` |
| DELETE | `/api/items/:id` | admin, librarian | Soft delete |

### Loans (autenticado)
| Método | Ruta | Roles | Descripción |
|---|---|---|---|
| POST | `/api/loans` | admin, librarian | Crear préstamo |
| GET | `/api/loans` | todos | Listar (member ve solo los suyos) |
| GET | `/api/loans/:id` | todos | Detalle (member solo si es suyo) |
| PATCH | `/api/loans/:id/return` | admin, librarian | Devolver y calcular multa |
| PATCH | `/api/loans/:id/mark-lost` | admin, librarian | Marcar como perdido |

### Reservations — Bono B1 (autenticado)
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/reservations` | Crear reserva (falla si item disponible) |
| GET | `/api/reservations` | Listar (member ve solo las suyas) |
| DELETE | `/api/reservations/:id` | Cancelar reserva propia |

## Tests

```bash
npm test
```

7 tests unitarios del `LoansService` cubriendo reglas R1–R5.

## Scripts

| Script | Descripción |
|---|---|
| `npm run start:dev` | Arranque con hot reload |
| `npm test` | Tests unitarios |
| `npm run migration:run` | Aplica migraciones |
| `npm run migration:generate -- src/database/migrations/Nombre` | Genera migración |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
