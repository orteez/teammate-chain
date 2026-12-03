/*
 * Schema migrations, run on startup (Kysely Migrator). Never edit a shipped migration: add a new one.
 * Written with Kysely's schema builder so they run on SQLite and Postgres alike.
 */
import { sql, type Kysely } from 'kysely';
import { Migrator, type Migration } from 'kysely/migration';

type Kind = 'sqlite' | 'postgres';

const migrations = (kind: Kind): Record<string, Migration> => ({
  '001_scores_and_games': {
    async up(db: Kysely<any>) {
      await db.schema
        .createTable('scores')
        .addColumn('id', kind === 'postgres' ? 'serial' : 'integer', (c) => (kind === 'postgres' ? c.primaryKey() : c.primaryKey().autoIncrement()))
        .addColumn('board', 'varchar(80)', (c) => c.notNull())
        .addColumn('name', 'varchar(16)', (c) => c.notNull())
        .addColumn('score', 'integer', (c) => c.notNull())
        .addColumn('level', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('streak', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('anchor', 'varchar(60)')
        .addColumn('agent', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('client_id', 'varchar(64)')
        .addColumn('created_at', 'varchar(32)', (c) => c.notNull())
        .execute();
      await db.schema.createIndex('scores_board_score').on('scores').columns(['board', 'score']).execute();
      await db.schema.createIndex('scores_board_client').unique().on('scores').columns(['board', 'client_id']).where(sql.ref('client_id'), 'is not', null).execute();

      await db.schema
        .createTable('games')
        .addColumn('code', 'varchar(12)', (c) => c.primaryKey())
        .addColumn('sport', 'varchar(8)', (c) => c.notNull())
        .addColumn('title', 'varchar(60)', (c) => c.notNull())
        .addColumn('creator', 'varchar(16)', (c) => c.notNull())
        .addColumn('config', 'text', (c) => c.notNull())
        .addColumn('created_at', 'varchar(32)', (c) => c.notNull())
        .addColumn('plays', 'integer', (c) => c.notNull().defaultTo(0))
        .execute();
    },
    async down(db: Kysely<any>) {
      await db.schema.dropTable('games').execute();
      await db.schema.dropTable('scores').execute();
    },
  },
  '002_scores_correct': {
    // How many players were named, shown on the leaderboard next to the points.
    async up(db: Kysely<any>) {
      await db.schema.alterTable('scores').addColumn('correct', 'integer', (c) => c.notNull().defaultTo(0)).execute();
    },
    async down(db: Kysely<any>) {
      await db.schema.alterTable('scores').dropColumn('correct').execute();
    },
  },
  '003_sports_and_players': {
    // Sport data (built in the Docker image by tools/build-*.ts, loaded by server/sports.ts).
    async up(db: Kysely<any>) {
      await db.schema
        .createTable('sports')
        .addColumn('id', 'varchar(8)', (c) => c.primaryKey())
        .addColumn('version', 'varchar(32)', (c) => c.notNull())
        .addColumn('teams', 'text', (c) => c.notNull())
        .addColumn('source', 'text', (c) => c.notNull())
        .addColumn('imported_at', 'varchar(32)', (c) => c.notNull())
        .execute();
      await db.schema
        .createTable('players')
        .addColumn('sport', 'varchar(8)', (c) => c.notNull())
        .addColumn('idx', 'integer', (c) => c.notNull())
        .addColumn('name', 'varchar(80)', (c) => c.notNull())
        .addColumn('pos', 'varchar(16)', (c) => c.notNull())
        .addColumn('tier', 'integer', (c) => c.notNull())
        .addColumn('stints', 'text', (c) => c.notNull())
        .addColumn('aliases', 'text', (c) => c.notNull())
        .addPrimaryKeyConstraint('players_pk', ['sport', 'idx'])
        .execute();
    },
    async down(db: Kysely<any>) {
      await db.schema.dropTable('players').execute();
      await db.schema.dropTable('sports').execute();
    },
  },
});

export async function migrate(db: Kysely<any>, kind: Kind) {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations(kind) } });
  const { error, results } = await migrator.migrateToLatest();
  for (const r of results || []) if (r.status === 'Error') console.error(`migration ${r.migrationName} failed`);
  if (error) throw error;
}
