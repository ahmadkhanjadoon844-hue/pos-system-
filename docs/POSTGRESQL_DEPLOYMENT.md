# SQLite to PostgreSQL cutover runbook

This runbook prepares a PostgreSQL target without deleting or rewriting SQLite data.
The PostgreSQL schema file is `prisma/schema.postgresql.prisma`. The SQLite
application and `prisma/dev.db` remain unchanged until an operator deliberately
changes `DATABASE_URL` during cutover.

## 1. Prepare and snapshot SQLite

Stop write traffic or maintain a short maintenance window. Create an encrypted
snapshot and also use SQLite's online backup:

```powershell
npm run db:backup
copy prisma\dev.db backups\sqlite-pre-migration.db
```

The copy is an operator-controlled fallback; verify it and keep it on separate
storage. Do not restore over the live SQLite database.

## 2. Provision PostgreSQL

Create a dedicated database and a least-privilege application role. On Windows:

```powershell
createdb pos
psql -d pos -c "CREATE ROLE pos_app LOGIN PASSWORD 'replace-with-a-secret';"
psql -d pos -c "GRANT CONNECT ON DATABASE pos TO pos_app;"
```

For LAN deployment, bind PostgreSQL only to the required LAN interface and allow
the POS host through the Windows Firewall. For cloud deployment, use private
networking or an allow-listed public address and TLS. Use a provider URL similar
to:

```text
POSTGRESQL_DATABASE_URL="postgresql://pos_app:<password>@db.example.com:5432/pos?sslmode=require"
```

Set `POSTGRESQL_SSL=true` when the migration tool should request TLS.

## 3. Create the PostgreSQL schema

Prisma's existing migration history is SQLite migration SQL and is not portable.
Use the PostgreSQL schema as the source of truth. First, inspect the proposed
schema and confirm that the target is empty:

```powershell
npx prisma validate --schema prisma/schema.postgresql.prisma
# Execute only on an intentionally empty target:
npx prisma db push --schema prisma/schema.postgresql.prisma --skip-generate
```

Do not run `db push` against a database containing application data. For a
production release system, review and apply a generated baseline SQL instead:

```powershell
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.postgresql.prisma --script --output postgres-baseline.sql
psql "<POSTGRESQL_DATABASE_URL>" -v ON_ERROR_STOP=1 -f postgres-baseline.sql
```

Review `postgres-baseline.sql` before applying it. The migration utility and
verification scripts will refuse to use a non-empty target table set.

## 4. Configure environment and import

Copy `.env.example` to `.env.local` for local Next.js use or to the service
environment. Never commit real credentials. Keep the SQLite source:

```text
SQLITE_DATABASE_URL="file:./dev.db"
POSTGRESQL_DATABASE_URL="postgresql://..."
POSTGRESQL_SSL="false"
```

Stop application writes, run the import inside one PostgreSQL transaction:

```powershell
npm run db:migrate-postgres
npm run db:verify-migration
```

The import will not `TRUNCATE`, `DELETE`, or drop tables. It refuses to import
when any target application table is not empty, and it rolls back PostgreSQL
changes if source/target row counts differ.

## 5. Verify totals

Verification compares counts for core tables and sums for Sale totals and paid
totals, Purchase totals, Expense amounts, Payment amounts, Return totals, and
InventoryItem quantity. It also rechecks SQLite integrity if an operator runs:

```powershell
node -e "const {DatabaseSync}=require('node:sqlite'); const d=new DatabaseSync('prisma/dev.db',{readOnly:true}); console.log(d.prepare('PRAGMA integrity_check').get()); d.close();"
```

Always perform an application smoke test before cutover: login, sale, payment,
inventory, purchase, return, and report totals.

## 6. Cutover and rollback

1. Stop writes and take the final SQLite snapshot.
2. Run the import again only if the target is still empty; otherwise verify and
   diagnose duplicate or partially populated data.
3. Run `npm run db:verify-migration`.
4. Set `DATABASE_URL` to the PostgreSQL URL, and set JWT variables as before.
5. Restart the application and smoke test it.
6. Keep SQLite and the snapshot available. To roll back, set `DATABASE_URL`
   back to `file:./dev.db` and restart. PostgreSQL can remain for later retry,
   but the import script will require an empty target before another import.

## Backup and restore

Back up PostgreSQL with provider tooling or `pg_dump`, for example:

```powershell
pg_dump --format=custom --file=pos-before-cutover.dump "<POSTGRESQL_DATABASE_URL>"
pg_restore --clean --if-exists --dbname="<POSTGRESQL_DATABASE_URL>" pos-before-cutover.dump
```

`pg_restore --clean --if-exists` is destructive; use it only in an approved
disaster-recovery target. Before restore, stop the application and verify the
backup. Encrypted SQLite backups remain available through
`npm run db:backup` and `npm run db:restore`.

## Known limitations

- The migration scripts require Node.js with built-in `node:sqlite` support.
- The utility imports a single consistent process view but does not lock out
  SQLite writers by itself; stop writes before starting it.
- Counts and required totals are validated, not cryptographic content or every
  foreign-key value. Run integrity and application smoke tests.
- Foreign-key constraints should be present after schema creation; PostgreSQL
  will reject bad source dependency values.
- The scripts intentionally reject a non-empty target and do not synchronize
  changes made after import.
