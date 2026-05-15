import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReservations1778857873685 implements MigrationInterface {
  name = 'AddReservations1778857873685';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "reservations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "itemId" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "fulfilledAt" TIMESTAMP WITH TIME ZONE, "cancelledAt" TIMESTAMP WITH TIME ZONE, "expiresAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_da95cef71b617ac35dc5bcda243" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_425256cabeeb3ea2c3a21c846a" ON "reservations" ("userId", "itemId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b64fcd9e339d018911ab31575e" ON "reservations" ("itemId", "createdAt") `,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ADD CONSTRAINT "FK_aa0e1cc2c4f54da32bf8282154c" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ADD CONSTRAINT "FK_ef358af7b08ca25c287ecd7086f" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "reservations" DROP CONSTRAINT "FK_ef358af7b08ca25c287ecd7086f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" DROP CONSTRAINT "FK_aa0e1cc2c4f54da32bf8282154c"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_b64fcd9e339d018911ab31575e"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_425256cabeeb3ea2c3a21c846a"`);
    await queryRunner.query(`DROP TABLE "reservations"`);
  }
}
