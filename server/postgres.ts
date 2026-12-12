import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { RequestHandler } from 'express';
import { Pool, type PoolClient } from 'pg';
import { waitUntil } from '@vercel/functions';
import { createInitialState, store, type DatabaseState } from './store.js';

const clients = new AsyncLocalStorage<PoolClient>();
const commits = new AsyncLocalStorage<Array<(committed: boolean) => void>>();

export function afterDatabaseCommit(task: () => Promise<void>): void {
  const callbacks = commits.getStore();
  const result = callbacks
    ? new Promise<boolean>((resolve) => callbacks.push(resolve)).then((committed) => {
        if (committed) return task();
      })
    : Promise.resolve().then(task);
  const safeResult = result.catch(() => console.error('DAB UP could not send a password reset email.'));
  if (process.env.VERCEL === '1') waitUntil(safeResult);
}

let pool: Pool | undefined;
let initialization: Promise<void> | undefined;

export function hostedDatabaseEnabled(): boolean {
  return Boolean(process.env.VERCEL === '1' || databaseUrl());
}

function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim();
}

async function database(): Promise<Pool> {
  const url = databaseUrl();
  if (!url) throw new Error('DATABASE_URL is missing.');
  const db = pool ??= new Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 5000 });
  initialization ??= initialize(db).catch((error: unknown) => {
    initialization = undefined;
    throw error;
  });
  await initialization;
  return db;
}

async function initialize(db: Pool): Promise<void> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(1403790621)');
    await client.query(`CREATE TABLE IF NOT EXISTS dabup_state (
      id integer PRIMARY KEY CHECK (id = 1),
      data jsonb NOT NULL
    )`);
    await client.query(`CREATE TABLE IF NOT EXISTS dabup_uploads (
      name text PRIMARY KEY,
      mime_type text NOT NULL,
      content bytea NOT NULL
    )`);
    await client.query('INSERT INTO dabup_state (id, data) VALUES (1, $1) ON CONFLICT DO NOTHING', [
      JSON.stringify(createInitialState()),
    ]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function openTransaction(): Promise<{ client: PoolClient; state: DatabaseState }> {
  const client = await (await database()).connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '15s'");
    const result = await client.query<{ data: DatabaseState }>(
      'SELECT data FROM dabup_state WHERE id = 1 FOR UPDATE',
    );
    if (!result.rows[0]?.data) throw new Error('DAB UP database state is missing.');
    return { client, state: result.rows[0].data };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    throw error;
  }
}

function sendUnavailable(res: ServerResponse, originalEnd: ServerResponse['end']): void {
  if (res.destroyed || res.headersSent) return;
  for (const header of res.getHeaderNames()) res.removeHeader(header);
  res.statusCode = 503;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  originalEnd(JSON.stringify({ error: 'The DAB UP database is temporarily unavailable.' }));
}

// Existing routes build JSON synchronously from a per-request snapshot. Delay the
// HTTP response until its database changes commit so callers never receive a
// successful login or registration for a transaction that did not persist.
export const withHostedDatabase: RequestHandler = (req, res, next) => {
  void attachTransaction(req, res, next);
};

async function attachTransaction(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
  const originalEnd = res.end.bind(res) as ServerResponse['end'];
  try {
    const { client, state } = await openTransaction();
    if (res.destroyed || req.aborted) {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
      return;
    }
    let settled = false;
    const callbacks: Array<(committed: boolean) => void> = [];
    clients.run(client, () => commits.run(callbacks, () => store.withDatabase(state, (snapshot) => {
      const settle = async (commit: boolean) => {
        try {
          if (commit && snapshot.dirty) {
            await client.query('UPDATE dabup_state SET data = $1 WHERE id = 1', [JSON.stringify(snapshot.state)]);
          }
          await client.query(commit ? 'COMMIT' : 'ROLLBACK');
          callbacks.forEach((callback) => callback(commit));
        } catch (error) {
          await client.query('ROLLBACK').catch(() => {});
          callbacks.forEach((callback) => callback(false));
          throw error;
        } finally {
          client.release();
        }
      };

      res.once('close', () => {
        if (settled) return;
        settled = true;
        void settle(false).catch(() => {});
      });
      res.end = function end(...args: unknown[]) {
        if (settled) return res;
        settled = true;
        void settle(res.statusCode < 500).then(
          () => Reflect.apply(originalEnd, res, args),
          (error: unknown) => {
            console.error('Failed to commit DAB UP database transaction:', error instanceof Error ? error.name : 'UnknownError');
            sendUnavailable(res, originalEnd);
          },
        );
        return res;
      } as ServerResponse['end'];
      next();
    })));
  } catch (error) {
    console.error('Failed to open DAB UP database transaction:', error instanceof Error ? error.name : 'UnknownError');
    sendUnavailable(res, originalEnd);
  }
}

export async function saveHostedUpload(name: string, mimeType: string, content: Buffer): Promise<void> {
  const client = clients.getStore();
  if (!client) throw new Error('Upload transaction is unavailable.');
  await client.query(
    'INSERT INTO dabup_uploads (name, mime_type, content) VALUES ($1, $2, $3)',
    [name, mimeType, content],
  );
}

export async function readHostedUpload(name: string): Promise<{ mime_type: string; content: Buffer } | undefined> {
  const result = await (await database()).query<{ mime_type: string; content: Buffer }>(
    'SELECT mime_type, content FROM dabup_uploads WHERE name = $1',
    [name],
  );
  return result.rows[0];
}
