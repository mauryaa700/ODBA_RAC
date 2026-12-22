import type { ResultTable } from '../../../../sim/psqlRouter'

export const T = (columns: string[], rows: (string | number | null)[][]): ResultTable => ({ columns, rows })

/** Settings every case starts from (PG 19 defaults unless a case changes them). */
export const baseSettings: Record<string, string> = {
  server_version: '19.1',
  max_connections: '200',
  shared_buffers: '8GB',
  work_mem: '4MB',
  maintenance_work_mem: '1GB',
  max_wal_size: '4GB',
  min_wal_size: '80MB',
  checkpoint_timeout: '15min',
  wal_compression: 'off',
  autovacuum: 'on',
  autovacuum_max_workers: '3',
  autovacuum_naptime: '1min',
  autovacuum_vacuum_scale_factor: '0.2',
  autovacuum_analyze_scale_factor: '0.1',
  autovacuum_freeze_max_age: '200000000',
  idle_in_transaction_session_timeout: '0',
  idle_session_timeout: '0',
  lock_timeout: '0',
  statement_timeout: '0',
  deadlock_timeout: '1s',
  log_lock_waits: 'on',
  archive_mode: 'off',
  max_slot_wal_keep_size: '-1',
  wal_level: 'replica',
}
