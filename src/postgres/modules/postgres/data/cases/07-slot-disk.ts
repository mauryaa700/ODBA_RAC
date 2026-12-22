import type { CaseDef } from './types'
import { T, baseSettings } from './helpers'

export const caseSlotDisk: CaseDef = {
  id: 'pg-wal-full',
  title: 'pg_wal is filling the disk',
  difficulty: 2,
  ticket: { from: 'Monitoring, 16:05', text: 'Disk alert on db-primary: the pg_wal volume is 91% full and growing about 6 GB an hour. At this rate it is full in under 3 hours.' },
  summary: 'WAL files pile up and are never removed.',
  oracle: {
    oracle: 'Archive destination full, or a Data Guard gap',
    postgres: 'A replication slot whose consumer is gone keeps every WAL file',
    explanation: 'A replication slot is a promise: "keep WAL until this consumer has read it". If the consumer (a standby, or a logical decoding client such as a CDC tool) disappears, the promise is kept anyway, and pg_wal grows until the disk is full and the server stops.',
  },
  console: {
    settings: { ...baseSettings, archive_mode: 'off' },
    settingEvidence: { max_slot_wal_keep_size: 'noLimit', archive_mode: 'noArchive' },
    handlers: [
      { id: 'waldir', match: { relations: ['pg_ls_waldir'] }, result: T(['files', 'total'], [[11_520, '180 GB']]), evidence: 'size' },
      { id: 'slots', match: { relations: ['pg_replication_slots'] }, result: T(['slot_name', 'slot_type', 'active', 'wal_status', 'retained'], [['standby1', 'physical', 't', 'reserved', '1408 kB'], ['old_cdc', 'logical', 'f', 'extended', '179 GB']]), evidence: 'slot' },
      { id: 'replication', match: { relations: ['pg_stat_replication'] }, result: T(['application_name', 'state', 'sync_state', 'write_lag', 'replay_lag'], [['standby1', 'streaming', 'async', '00:00:00.0011', '00:00:00.0029']]), evidence: 'noConsumer' },
      { id: 'log', match: { relations: ['pg_current_logfile'] }, result: { notice: 'LOG:  checkpoint complete: wrote 7120 buffers (5.4%); 0 WAL file(s) added, 0 removed, 0 recycled\nLOG:  checkpoint complete: wrote 6904 buffers (5.3%); 0 WAL file(s) added, 0 removed, 0 recycled' } },
    ],
  },
  evidence: [
    { id: 'size', label: 'pg_wal holds 11,520 files, 180 GB', points: 5 },
    { id: 'slot', label: "Slot old_cdc is inactive and retains 179 GB (wal_status = extended)", points: 20 },
    { id: 'noConsumer', label: 'Only standby1 is connected: nothing reads from old_cdc', points: 5 },
    { id: 'noLimit', label: 'max_slot_wal_keep_size is -1 (no limit)', points: 5 },
    { id: 'noArchive', label: 'archive_mode is off, so a failing archiver is not the cause', points: 5 },
  ],
  hints: ['Checkpoints remove no WAL files. What else can keep WAL?', 'Look at pg_replication_slots: active, wal_status and how much each one retains.'],
  diagnosis: [
    { id: 'slot', label: 'An abandoned logical replication slot (old_cdc) keeps all WAL since its consumer stopped', correct: true, why: 'Checkpoints cannot remove any segment newer than the oldest restart_lsn of any slot. old_cdc has been inactive for days and holds 179 GB.' },
    { id: 'archive', label: 'archive_command is failing', correct: false, why: 'archive_mode is off, so nothing is waiting to be archived.' },
    { id: 'maxwal', label: 'max_wal_size is set too high', correct: false, why: 'max_wal_size is a soft target for recycling. It does not make PostgreSQL keep 180 GB.' },
    { id: 'longtx', label: 'A long-running transaction', correct: false, why: 'An old transaction holds back VACUUM, not WAL removal.' },
  ],
  fixes: [
    {
      id: 'drop',
      label: 'Confirm with the CDC owners, drop old_cdc, and set max_slot_wal_keep_size',
      sql: "SELECT pg_drop_replication_slot('old_cdc');\nALTER SYSTEM SET max_slot_wal_keep_size = '50GB';\nSELECT pg_reload_conf();",
      verdict: 'best',
      points: 30,
      why: 'The next checkpoint removes the old segments. The limit means a future abandoned slot is invalidated before it can fill the disk.',
    },
    { id: 'limit', label: 'Only set max_slot_wal_keep_size', sql: "ALTER SYSTEM SET max_slot_wal_keep_size = '50GB';\nSELECT pg_reload_conf();", verdict: 'ok', points: 15, why: 'The checkpointer invalidates old_cdc (wal_status = lost) and frees the space. It works, but leaves a dead slot behind and nobody decided whether the CDC feed was still needed.' },
    { id: 'rm', label: 'Delete the oldest files in pg_wal by hand', sql: 'rm $PGDATA/pg_wal/0000000100000A1*', verdict: 'harmful', points: 0, why: 'Never delete WAL by hand. If a needed segment is gone, crash recovery and standbys can fail and the cluster may not start.' },
    { id: 'checkpoint', label: 'Run CHECKPOINT a few times', sql: 'CHECKPOINT;', verdict: 'harmful', points: 0, why: 'Checkpoints already run: they cannot remove WAL that a slot still needs. The disk keeps filling while you wait.' },
  ],
  scoring: { queryPenaltyAfter: 10, hintCost: 5 },
  replay: [
    { caption: 'Confirm how big pg_wal is.', sql: 'SELECT count(*), pg_size_pretty(sum(size)) FROM pg_ls_waldir();', evidence: 'size' },
    { caption: 'Check the slots: one is inactive and retains 179 GB.', sql: 'SELECT slot_name, active, wal_status, pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn) FROM pg_replication_slots;', evidence: 'slot' },
    { caption: 'Nothing is reading from it.', sql: 'SELECT application_name, state FROM pg_stat_replication;', evidence: 'noConsumer' },
    { caption: 'Drop it after checking, and set max_slot_wal_keep_size.' },
  ],
  lesson: 'Alert on inactive replication slots and on retained WAL. max_slot_wal_keep_size trades a broken consumer for a primary that stays up.',
}
