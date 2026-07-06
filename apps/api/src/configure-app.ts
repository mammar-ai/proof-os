import type { INestApplication } from '@nestjs/common';

/**
 * Every existing e2e spec builds its Nest app via
 * Test.createTestingModule(...).createNestApplication(), which never runs
 * main.ts's bootstrap() — so anything added only inside bootstrap() (like
 * CORS) is structurally untestable. Extracting it here lets both bootstrap()
 * and the e2e suite apply the identical configuration.
 */
export function configureApp(app: INestApplication): void {
  const webOrigin = process.env.WEB_ORIGIN;
  app.enableCors({
    origin: webOrigin
      ? webOrigin.split(',').map((o) => o.trim()).filter(Boolean)
      : 'http://localhost:3000',
  });
}
