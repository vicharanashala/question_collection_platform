import { Global, Module, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { createConnection, Connection } from 'mongoose';

// MongoDbModule, DbModule and the repository providers read IS_ENABLED_ANVESHAN when their
// files are loaded, so every case sets the environment first and then loads fresh copies.
function loadWithFlag<T>(flag: string | undefined, load: () => T): T {
  if (flag === undefined) delete process.env.IS_ENABLED_ANVESHAN;
  else process.env.IS_ENABLED_ANVESHAN = flag;
  let loaded!: T;
  jest.isolateModules(() => {
    loaded = load();
  });
  return loaded;
}

// Every provider token a module would register, following its imports.
function collectProviderTokens(root: unknown, seen = new Set<unknown>()): unknown[] {
  if (!root || seen.has(root)) return [];
  seen.add(root);
  const isDynamic = typeof root === 'object' && 'module' in (root as object);
  const dynamic = root as { module?: Type; imports?: unknown[]; providers?: unknown[] };
  const moduleClass = isDynamic ? dynamic.module : (root as Type);
  const providers = [
    ...(isDynamic ? dynamic.providers ?? [] : []),
    ...((moduleClass && Reflect.getMetadata('providers', moduleClass)) ?? []),
  ];
  const imports = [
    ...(isDynamic ? dynamic.imports ?? [] : []),
    ...((moduleClass && Reflect.getMetadata('imports', moduleClass)) ?? []),
  ];
  const tokens = providers.map((p: { provide?: unknown }) => (p && typeof p === 'object' && 'provide' in p ? p.provide : p));
  return [...tokens, ...imports.flatMap((child) => collectProviderTokens(child, seen))];
}

// Stands in for the main Mongo connection. It is never opened, so no database is needed.
function fakeDefaultConnectionModule(connection: Connection) {
  @Global()
  @Module({
    providers: [{ provide: getConnectionToken(), useValue: connection }],
    exports: [getConnectionToken()],
  })
  class FakeDefaultConnectionModule {}
  return FakeDefaultConnectionModule;
}

describe('Anveshan database wiring', () => {
  const originalEnv = { ...process.env };
  let connection: Connection;

  beforeEach(() => {
    delete process.env.ANVESHAN_DB_URL;
    connection = createConnection();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    await connection.close();
  });

  const anveshanConnectionToken = getConnectionToken('anveshan');
  const candidateModelToken = getModelToken('Candidate', 'anveshan');

  describe('IS_ENABLED_ANVESHAN=false', () => {
    it('MongoDbModule registers no Anveshan connection or Candidate model', () => {
      const { MongoDbModule } = loadWithFlag('false', () => require('./mongodb/mongo.module'));
      const tokens = collectProviderTokens(MongoDbModule);

      expect(tokens).toContain(getConnectionToken());
      expect(tokens).not.toContain(anveshanConnectionToken);
      expect(tokens).not.toContain(candidateModelToken);
    });

    it('boots DbModule without ANVESHAN_DB_URL and serves the disabled candidate repository', async () => {
      const { DbModule, REPOSITORY_TOKENS, DisabledAnveshanCandidateRepository } = loadWithFlag('false', () => ({
        ...require('./db.module'),
        ...require('./repositories'),
        ...require('./repositories/impl/mongo/DisabledAnveshanCandidate.repository'),
      }));

      const moduleRef = await Test.createTestingModule({
        imports: [fakeDefaultConnectionModule(connection), DbModule],
      }).compile();

      expect(moduleRef.get(REPOSITORY_TOKENS.Candidate)).toBeInstanceOf(DisabledAnveshanCandidateRepository);
      expect(() => moduleRef.get(anveshanConnectionToken, { strict: false })).toThrow();
      expect(() => moduleRef.get(candidateModelToken, { strict: false })).toThrow();
      await moduleRef.close();
    });

    it('treats an unset flag the same as false', () => {
      const { MongoDbModule } = loadWithFlag(undefined, () => require('./mongodb/mongo.module'));
      expect(collectProviderTokens(MongoDbModule)).not.toContain(anveshanConnectionToken);
    });
  });

  describe('IS_ENABLED_ANVESHAN=true', () => {
    it('MongoDbModule registers the Anveshan connection and Candidate model', () => {
      const { MongoDbModule } = loadWithFlag('true', () => require('./mongodb/mongo.module'));
      const tokens = collectProviderTokens(MongoDbModule);

      expect(tokens).toContain(anveshanConnectionToken);
      expect(tokens).toContain(candidateModelToken);
    });

    it('wires DbModule to the real candidate repository, which needs the Anveshan connection', async () => {
      const { DbModule, buildRepositoryProviders, REPOSITORY_TOKENS, MongoAnveshCandidateRepository } = loadWithFlag(
        'true',
        () => ({
          ...require('./db.module'),
          ...require('./repositories'),
          ...require('./repositories/impl/mongo/MongoAnveshCandidate.repository'),
        }),
      );

      const candidateProvider = buildRepositoryProviders().find(
        (p: { provide: string }) => p.provide === REPOSITORY_TOKENS.Candidate,
      );
      expect(candidateProvider.useClass).toBe(MongoAnveshCandidateRepository);

      // Only the main connection is supplied here, so the Anveshan models cannot be built.
      await expect(
        Test.createTestingModule({ imports: [fakeDefaultConnectionModule(connection), DbModule] }).compile(),
      ).rejects.toThrow(/anveshanConnection/);
    });
  });

  it('fails fast while loading the database modules when IS_ENABLED_ANVESHAN is invalid', () => {
    expect(() => loadWithFlag('invalid', () => require('./mongodb/mongo.module'))).toThrow(
      /Invalid IS_ENABLED_ANVESHAN value "invalid"/,
    );
    expect(() => loadWithFlag('yes', () => require('./db.module'))).toThrow(/Invalid IS_ENABLED_ANVESHAN value "yes"/);
  });
});
