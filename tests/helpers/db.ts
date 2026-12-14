import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const MIG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations')

/** Minimal emulation of the Supabase pieces the migrations depend on (auth schema, roles, storage). */
const SUPABASE_STUB = `
create schema if not exists auth;
create schema if not exists storage;
create table auth.users (id uuid primary key default gen_random_uuid(), instance_id uuid, aud text, role text, email text, encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb default '{}'::jsonb, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb);
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
alter table storage.objects enable row level security;
grant usage on schema auth, storage to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
`

export interface TestDb {
  db: PGlite
  asUser: <T>(userId: string | null, fn: () => Promise<T>) => Promise<T>
  q: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>
}

export async function createDb(opts: { seed?: boolean } = {}): Promise<TestDb> {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } })
  await db.exec(SUPABASE_STUB)
  const files = readdirSync(MIG_DIR).filter((f: string) => f.endsWith('.sql')).sort()
  for (const f of files) {
    try {
      await db.exec(readFileSync(path.join(MIG_DIR, f), 'utf8'))
    } catch (e) {
      throw new Error(`Migration ${f} failed: ${(e as Error).message}`, { cause: e })
    }
  }
  if (opts.seed) {
    try { await db.exec(readFileSync(path.resolve(MIG_DIR, '../seed.sql'), 'utf8')) } catch (e) { throw new Error(`seed.sql failed: ${(e as Error).message}`, { cause: e }) }
  }
  const q = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows
  /** Run fn as an authenticated user (RLS enforced) or anon (null). Always resets to superuser afterwards. */
  const asUser = async <T,>(userId: string | null, fn: () => Promise<T>): Promise<T> => {
    await db.exec(userId
      ? `select set_config('request.jwt.claim.sub','${userId}',false); select set_config('request.jwt.claim.role','authenticated',false); set role authenticated;`
      : `select set_config('request.jwt.claim.sub','',false); select set_config('request.jwt.claim.role','anon',false); set role anon;`)
    try { return await fn() } finally {
      await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false);`)
    }
  }
  return { db, asUser, q }
}
