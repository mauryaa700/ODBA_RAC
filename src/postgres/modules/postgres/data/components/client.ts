import type { OracleComponent } from '../../../../types'
import { COLORS as C, LAYER_Y } from '../layout'

const y = LAYER_Y.client

/**
 * Client side and connection handling: psql, the postmaster, the forked
 * backend, the pg_hba rules and the backend's private memory.
 */
export const clientComponents: OracleComponent[] = [
  {
    id: 'psql',
    name: 'Client (psql / application)',
    shortName: 'psql client',
    layer: 'client',
    family: 'client',
    shape: 'laptop',
    position: [-9, y, 1],
    size: [2, 1.3, 1.4],
    color: C.client,
    plain:
      'The program you type SQL into: psql, pgAdmin, DBeaver, or your application. It never reads PostgreSQL files or memory. It only sends messages over a network socket and reads the answers.',
    description:
      'Clients use libpq (or a driver such as JDBC, psycopg or Npgsql) to speak the PostgreSQL frontend/backend protocol over TCP (default port 5432) or a Unix-domain socket. After the connection is set up, the client talks directly to its own backend process; the postmaster is no longer involved.',
    details: [
      'The connection string names host, port, dbname, user and options such as sslmode and application_name.',
      'Simple query protocol: one "Query" message with SQL text. Extended protocol: Parse / Bind / Execute, used by most drivers and for prepared statements.',
      'One connection = one session = one backend process. There is no session multiplexing in the server itself.',
      'Connection poolers (PgBouncer, pgcat, Odyssey) sit between many clients and fewer backends.',
    ],
    parameters: [
      { name: 'PGHOST / PGPORT / PGDATABASE / PGUSER', description: 'libpq environment variables used when the connection string leaves them out.', example: 'psql "host=db01 port=5432 dbname=appdb user=app sslmode=require"' },
      { name: '~/.pgpass', description: 'Client-side password file read by libpq (hostname:port:database:username:password).' },
    ],
    relatedIds: ['postmaster', 'backend'],
    oracle: {
      oracle: 'User process (SQL*Plus) using Oracle Net',
      postgres: 'Client using libpq over the PostgreSQL protocol',
      explanation:
        'Same idea: the client only sends SQL and gets rows back. There is no tnsnames.ora: the connection string or PG* environment variables say where to connect.',
      gotchas: ['psql meta-commands such as \\dt or \\x are run by psql itself and turned into ordinary catalog queries.'],
    },
    interviewQuestion: {
      question: 'After a client has connected, does its traffic still pass through the postmaster?',
      answer:
        'No. The postmaster accepts the TCP connection and forks a backend that inherits the socket. From then on the client and its backend talk directly. If the postmaster died, existing sessions would be terminated by the server as a safety measure, but the postmaster never relays query traffic.',
    },
  },
  {
    id: 'postmaster',
    name: 'Postmaster (postgres server process)',
    shortName: 'postmaster',
    layer: 'client',
    family: 'process',
    shape: 'tower',
    position: [-2.5, y, 1],
    size: [1.1, 2.2, 1.1],
    color: C.processDeep,
    backendType: '(not listed in pg_stat_activity)',
    plain:
      'The first PostgreSQL process and the parent of every other one. It listens for new connections, starts a fresh process for each one, and watches over all its children.',
    description:
      'Started by pg_ctl or systemd, the postmaster allocates shared memory, launches the background processes and listens on listen_addresses:port. For every new connection it forks a child backend. If any child crashes, the postmaster terminates the others and reinitialises shared memory (crash recovery), because a crashed process may have left shared memory corrupted.',
    details: [
      'Its PID is the first line of PGDATA/postmaster.pid.',
      'It loads postgresql.conf, pg_hba.conf and pg_ident.conf at start and again on SIGHUP (pg_ctl reload or SELECT pg_reload_conf()).',
      'It does not touch shared buffers or run SQL itself, so a bug in query code cannot take it down.',
      'Processes show up in ps as "postgres: checkpointer", "postgres: app appdb 10.0.0.5(52344) idle" and so on.',
    ],
    parameters: [
      { name: 'listen_addresses', default: "'localhost'", context: 'postmaster', description: 'Which IP addresses to listen on. Use * for all interfaces.' },
      { name: 'port', default: '5432', context: 'postmaster', description: 'TCP port and Unix socket file name suffix.' },
      { name: 'max_connections', default: '100', context: 'postmaster', description: 'Maximum concurrent client connections (each is a process). Changing it needs a restart.' },
      { name: 'superuser_reserved_connections', default: '3', context: 'postmaster', description: 'Slots kept for superusers, so a DBA can still log in when the server is full.' },
      { name: 'reserved_connections', default: '0', context: 'postmaster', since: { since: 16 }, description: 'Slots reserved for roles with the pg_use_reserved_connections privilege.' },
    ],
    dba: [
      {
        title: 'Uptime and the settings that need a restart',
        sql: "SELECT pg_postmaster_start_time(),\n       now() - pg_postmaster_start_time() AS uptime;\n\nSELECT name, setting FROM pg_settings\n WHERE context = 'postmaster' AND pending_restart;",
        views: ['pg_settings'],
      },
      {
        title: 'Reload configuration files without a restart',
        sql: 'SELECT pg_reload_conf();',
        note: 'Same as pg_ctl reload: sends SIGHUP to the postmaster, which passes it on to its children.',
      },
    ],
    relatedIds: ['psql', 'backend', 'hbaRules', 'hbaFile', 'confFiles'],
    oracle: {
      oracle: 'Listener (tnslsnr) + the process that starts the instance',
      postgres: 'Postmaster',
      explanation:
        'The postmaster combines what the Oracle listener does (accept connections and create a dedicated server process) with starting and supervising all background processes. There is no separate listener program and no listener.ora.',
      gotchas: [
        'If one backend crashes, PostgreSQL restarts all sessions and runs crash recovery. In Oracle, PMON only cleans up the one failed process.',
        'There is no Shared Server mode. Use a connection pooler such as PgBouncer instead.',
      ],
    },
    interviewQuestion: {
      question: 'Why does PostgreSQL restart every session when a single backend crashes?',
      answer:
        'All backends share memory. A process that died abnormally (for example a segmentation fault) may have left shared buffers, locks or other shared structures half-updated. To be safe, the postmaster terminates all children, reinitialises shared memory and runs crash recovery from WAL before accepting connections again.',
    },
  },
  {
    id: 'hbaRules',
    name: 'pg_hba.conf rules (loaded in memory)',
    shortName: 'pg_hba rules',
    layer: 'client',
    family: 'client',
    shape: 'box',
    position: [1.6, y + 1.7, -0.6],
    size: [2.2, 0.6, 0.9],
    color: C.clientLight,
    plain:
      'The guest list. Each rule says which kind of connection, to which database, by which user, from which address is allowed, and how the user must prove who they are.',
    description:
      'The postmaster parses pg_hba.conf at start and on reload. Forked backends inherit the parsed rules, and the new backend checks them during authentication: the first line whose connection type, database, user and address all match decides the authentication method. If no line matches, the connection is rejected.',
    details: [
      'Columns: TYPE (local, host, hostssl, hostnossl, hostgssenc), DATABASE, USER, ADDRESS, METHOD [options].',
      'Common methods: scram-sha-256, peer (local only), cert, ldap, gss, trust (no password: avoid), reject.',
      'Order matters: rules are read top to bottom and the first match wins.',
      'PG 19 removes RADIUS authentication and warns after a successful md5 login (md5_password_warnings).',
    ],
    parameters: [
      { name: 'hba_file', default: "'ConfigDir/pg_hba.conf'", context: 'postmaster', description: 'Location of the pg_hba.conf file.' },
      { name: 'password_encryption', default: "'scram-sha-256'", context: 'user', description: 'Hash used when a password is set with CREATE/ALTER ROLE ... PASSWORD.' },
      { name: 'md5_password_warnings', since: { since: 19 }, context: 'user', description: 'Warn after a successful md5 login. md5 is deprecated since PG 18; move to SCRAM.' },
      { name: 'authentication_timeout', default: '1min', context: 'sighup', description: 'Maximum time to finish client authentication.' },
    ],
    dba: [
      {
        title: 'See the rules the server has loaded (and parse errors)',
        sql: 'SELECT line_number, type, database, user_name, address, auth_method, error\n  FROM pg_hba_file_rules;',
        views: ['pg_hba_file_rules'],
      },
    ],
    relatedIds: ['backend', 'postmaster', 'hbaFile'],
    oracle: {
      oracle: 'sqlnet.ora (TCP.INVITED_NODES) + password file / OS authentication',
      postgres: 'pg_hba.conf',
      explanation:
        'Oracle splits "who may connect from where" and "how they authenticate" across sqlnet.ora, the listener and profiles. PostgreSQL puts both into one ordered rule file.',
      gotchas: ['Editing pg_hba.conf does nothing until you reload. Check pg_hba_file_rules for errors before reloading.'],
    },
    verify: 'md5_password_warnings default value',
  },
  {
    id: 'backend',
    name: 'Backend process (client backend)',
    shortName: 'backend',
    layer: 'client',
    family: 'process',
    shape: 'capsule',
    position: [5.5, y, 1],
    size: [0.55, 1.1, 0],
    color: C.process,
    backendType: 'client backend',
    plain:
      'The worker that serves one connection. It runs your SQL from start to finish: parsing, planning, reading pages, changing rows and sending results back.',
    description:
      'Forked from the postmaster for each connection, the backend authenticates the user, then loops: read a message from the client, execute it, reply. It reads and changes pages in shared_buffers, writes WAL records into the WAL buffers and, at commit, usually flushes WAL itself. It keeps private memory for sorts and hashes (work_mem) and private catalog caches.',
    details: [
      'One backend per connection; it exits when the client disconnects.',
      'Each backend has its own catalog cache (syscache) and relation cache (relcache). They are not shared like Oracle\'s dictionary cache.',
      'Parallel queries start extra "parallel worker" processes that help the backend.',
      'Visible in pg_stat_activity with backend_type = \'client backend\'.',
    ],
    parameters: [
      { name: 'work_mem', default: '4MB', context: 'user', description: 'Memory per sort or hash operation before spilling to temporary files.' },
      { name: 'statement_timeout', default: '0', context: 'user', description: 'Cancel statements that run longer than this (0 = off).' },
      { name: 'idle_in_transaction_session_timeout', default: '0', context: 'user', description: 'Terminate sessions that sit idle inside an open transaction.' },
      { name: 'idle_session_timeout', default: '0', context: 'user', since: { since: 14 }, description: 'Terminate sessions idle outside a transaction.' },
    ],
    dba: [
      {
        title: 'What every session is doing right now',
        sql: "SELECT pid, usename, datname, application_name, client_addr,\n       state, wait_event_type, wait_event,\n       now() - xact_start AS xact_age, left(query, 60) AS query\n  FROM pg_stat_activity\n WHERE backend_type = 'client backend'\n ORDER BY xact_start NULLS LAST;",
        views: ['pg_stat_activity'],
        waitEvents: ['ClientRead', 'DataFileRead', 'WalSync'],
      },
      {
        title: 'Cancel a query, or end the session',
        sql: 'SELECT pg_cancel_backend(12345);    -- cancel the running statement\nSELECT pg_terminate_backend(12345); -- end the whole session',
      },
    ],
    relatedIds: ['postmaster', 'psql', 'sharedBuffers', 'walBuffers', 'workMem', 'xactBuffers', 'lockTable'],
    oracle: {
      oracle: 'Dedicated server process',
      postgres: 'Backend process',
      explanation:
        'A PostgreSQL backend is the same idea as an Oracle dedicated server process: one OS process per session. There is no Shared Server alternative inside PostgreSQL.',
      gotchas: [
        'Hundreds of idle connections still cost one process each. Use a pooler such as PgBouncer.',
        'At commit the backend usually flushes WAL itself. In Oracle, LGWR always writes the redo.',
      ],
    },
    interviewQuestion: {
      question: 'Why do large PostgreSQL installations use a connection pooler such as PgBouncer?',
      answer:
        'Every connection is a separate process with its own memory and catalog caches. Thousands of mostly idle connections waste memory and make snapshots more expensive to take. A pooler keeps a small number of server connections busy and shares them among many clients.',
    },
  },
  {
    id: 'workMem',
    name: 'work_mem (sort / hash memory)',
    shortName: 'work_mem',
    layer: 'client',
    family: 'memory',
    shape: 'box',
    position: [9.2, y + 0.85, 0.8],
    size: [2.3, 0.62, 0.9],
    color: C.memoryLight,
    plain: 'Scratch space for sorting and hashing inside one query step. If the data does not fit, PostgreSQL writes temporary files instead.',
    description:
      'Private to the backend. Each sort, hash join, hash aggregate or bitmap operation in a plan can use up to work_mem (hash operations up to work_mem × hash_mem_multiplier). One complex query can therefore use several times work_mem, and every connection can do this at once.',
    details: [
      'EXPLAIN ANALYZE shows "Sort Method: quicksort Memory: 74kB" or "external merge Disk: 10240kB".',
      'Spills go to temporary files under base/pgsql_tmp (or temp_tablespaces).',
      'Set it per session or per role for reporting jobs instead of raising it globally.',
    ],
    parameters: [
      { name: 'work_mem', default: '4MB', context: 'user', description: 'Memory per sort/hash operation before spilling to disk.' },
      { name: 'hash_mem_multiplier', default: '2.0', context: 'user', description: 'Hash-based operations may use work_mem × this value.' },
      { name: 'log_temp_files', default: '-1', context: 'superuser', description: 'Log temporary files larger than this size (0 logs all).' },
    ],
    dba: [
      {
        title: 'Which databases spill to temporary files',
        sql: 'SELECT datname, temp_files, pg_size_pretty(temp_bytes) AS temp_size\n  FROM pg_stat_database ORDER BY temp_bytes DESC;',
        views: ['pg_stat_database'],
      },
    ],
    relatedIds: ['backend', 'maintenanceWorkMem', 'tempBuffers'],
    oracle: {
      oracle: 'PGA work areas (sort / hash area)',
      postgres: 'work_mem',
      explanation:
        'Similar to the sort and hash work areas in the Oracle PGA, but there is no instance-wide target like PGA_AGGREGATE_TARGET. The limit applies to each operation, not to the whole instance.',
    },
  },
  {
    id: 'maintenanceWorkMem',
    name: 'maintenance_work_mem',
    shortName: 'maintenance_work_mem',
    layer: 'client',
    family: 'memory',
    shape: 'box',
    position: [9.2, y, 0.8],
    size: [2.3, 0.62, 0.9],
    color: C.memoryLight,
    plain: 'A bigger scratch area used only by maintenance commands such as VACUUM, CREATE INDEX and ALTER TABLE ADD FOREIGN KEY.',
    description:
      'Private memory for maintenance operations. Only one such operation usually runs per session, so it can be set much higher than work_mem. Autovacuum workers use autovacuum_work_mem if set, otherwise this value.',
    details: [
      'VACUUM uses it to remember dead tuple IDs. Since PG 17 a more compact TID store means it is rarely the bottleneck.',
      'Bigger values make CREATE INDEX sort in memory and finish faster.',
    ],
    parameters: [
      { name: 'maintenance_work_mem', default: '64MB', context: 'user', description: 'Memory for VACUUM, CREATE INDEX, ALTER TABLE ADD FOREIGN KEY.' },
      { name: 'autovacuum_work_mem', default: '-1', context: 'sighup', description: 'Memory per autovacuum worker (-1 = use maintenance_work_mem).' },
    ],
    relatedIds: ['backend', 'workMem', 'autovacWorker'],
    oracle: {
      oracle: 'PGA used by index builds and maintenance',
      postgres: 'maintenance_work_mem',
      explanation: 'Oracle sizes this automatically from the PGA target. In PostgreSQL you set it explicitly, often 256MB to 1GB on a dedicated server.',
    },
  },
  {
    id: 'tempBuffers',
    name: 'temp_buffers (temporary tables)',
    shortName: 'temp_buffers',
    layer: 'client',
    family: 'memory',
    shape: 'box',
    position: [9.2, y - 0.85, 0.8],
    size: [2.3, 0.62, 0.9],
    color: C.memoryLight,
    plain: 'A small private cache for temporary tables. Temporary tables belong to one session, so their pages are kept here instead of in shared_buffers.',
    description:
      'Local buffers for temporary tables created with CREATE TEMP TABLE. They are never seen by other sessions, are not WAL-logged and are dropped at the end of the session (or transaction).',
    details: ['Can only be changed before the session first uses a temporary table.', 'Not shared, so there is no locking cost for these pages.'],
    parameters: [{ name: 'temp_buffers', default: '8MB', context: 'user', description: 'Maximum memory for temporary-table buffers per session.' }],
    relatedIds: ['backend', 'workMem'],
    oracle: {
      oracle: 'Global temporary tables (in the temporary tablespace)',
      postgres: 'Session-local temporary tables cached in temp_buffers',
      explanation:
        'Oracle global temporary tables have a permanent definition and private rows. PostgreSQL temporary tables are created per session and disappear with it.',
    },
  },
]
