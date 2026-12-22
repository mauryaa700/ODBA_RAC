import type { Scenario } from '../../../../types'
import { CAM } from './camera'

/** Walkthrough 1: a client connects, the postmaster forks a backend, pg_hba.conf decides, the session becomes idle. */
export const connectScenario: Scenario = {
  id: 'pg-connect',
  title: 'Client connection and backend fork',
  summary:
    'What happens between pressing Enter on a psql command and seeing the appdb=> prompt: the postmaster accepts the connection and forks a brand-new backend process, which checks pg_hba.conf, authenticates you and attaches to the database.',
  sqlExample: 'psql "host=db01 port=5432 dbname=appdb user=app sslmode=require"',
  result: {
    columns: ['pid', 'usename', 'datname', 'backend_type', 'state', 'wait_event'],
    rows: [['24817', 'app', 'appdb', 'client backend', 'idle', 'ClientRead']],
  },
  initialState: {
    absent: ['backend', 'workMem', 'maintenanceWorkMem', 'tempBuffers'],
    counters: { connections: '6 of 100', clusterState: 'in production' },
  },
  oracle: {
    oracle: 'Listener spawns a dedicated server process',
    postgres: 'Postmaster forks a backend process',
    explanation:
      'The flow is almost the same as an Oracle dedicated-server connection. The postmaster plays the listener\'s part, and a new OS process serves the session. The difference is that authentication happens inside the new backend, using rules from pg_hba.conf.',
    gotchas: ['Forking a process for every connection costs a few milliseconds and some memory. That is why short-lived connections are usually pooled (PgBouncer).'],
  },
  steps: [
    {
      id: 'c-tcp',
      title: 'The client opens a connection to port 5432',
      caption: 'psql connects to the postmaster on port 5432.',
      explanation:
        'psql (through libpq) opens a TCP connection to db01 on port 5432. The only process listening there is the postmaster. If nothing listens, the client fails straight away with "Connection refused".',
      notes: [
        'listen_addresses decides which network interfaces the postmaster listens on. The default is localhost only.',
        'Local connections can use a Unix-domain socket instead, such as /var/run/postgresql/.s.PGSQL.5432.',
      ],
      whyItMatters:
        '"Connection refused" means the server is not listening (down, wrong port, or listen_addresses). A timeout usually means a firewall. Neither one is an authentication problem.',
      dba: [{ title: 'Where is the server listening?', sql: 'SHOW listen_addresses;\nSHOW port;', settings: ['listen_addresses', 'port'] }],
      highlight: ['psql', 'postmaster'],
      packetPath: ['psql', 'postmaster'],
      packetLabel: 'TCP connect :5432',
      packetColor: '#e9d8ff',
      cameraTarget: CAM.clientWide,
    },
    {
      id: 'c-fork',
      title: 'The postmaster forks a new backend process',
      caption: 'fork(): a new backend process is born for this connection.',
      explanation:
        'The postmaster calls fork(). The child is a copy of the postmaster, so it already has the client socket, the attachment to shared memory and the parsed configuration and pg_hba rules. This child becomes your backend. The postmaster goes straight back to listening and takes no part in your session.',
      notes: [
        'The new process appears in ps as "postgres: app appdb 10.0.0.5(52344) authentication".',
        'Each connection costs one OS process, which is why max_connections is a restart-only setting and is usually kept in the hundreds.',
        'On Windows there is no fork(), so a new process is started and re-reads its state (EXEC_BACKEND).',
      ],
      whyItMatters:
        'Process-per-connection is the root of the "too many clients" problem and the reason poolers exist. Opening a new connection for every web request is expensive.',
      dba: [
        {
          title: 'How close are we to max_connections?',
          sql: "SELECT count(*) AS connections,\n       current_setting('max_connections') AS max\n  FROM pg_stat_activity WHERE backend_type = 'client backend';",
          views: ['pg_stat_activity'],
          settings: ['max_connections'],
        },
      ],
      highlight: ['postmaster', 'backend'],
      packetPath: ['postmaster', 'backend'],
      packetLabel: 'fork()',
      packetColor: '#ffc07a',
      cameraTarget: CAM.fork,
      effects: { show: ['backend'], counters: { connections: '7 of 100' } },
    },
    {
      id: 'c-startup',
      title: 'The backend reads the startup packet (and sets up SSL)',
      caption: 'The client and its new backend negotiate SSL and send user + database.',
      explanation:
        'From now on the client talks directly to its own backend. With sslmode=require the client first asks for SSL, and the two sides do a TLS handshake. The client then sends the startup packet with the user name, the database name and options such as application_name.',
      notes: [
        'PG 17+: with sslnegotiation=direct the client starts TLS at once, which saves one round trip.',
        'PG 19 adds pg_hosts.conf and server-side SNI, so the server can present a different certificate for each host name.',
      ],
      since: { since: 17, note: 'Direct SSL negotiation (sslnegotiation=direct) is new in PG 17.' },
      dba: [
        {
          title: 'Which sessions use SSL?',
          sql: 'SELECT a.pid, a.usename, s.ssl, s.version, s.cipher\n  FROM pg_stat_ssl s JOIN pg_stat_activity a USING (pid);',
          views: ['pg_stat_ssl'],
        },
      ],
      highlight: ['psql', 'backend'],
      packetPath: ['psql', 'backend'],
      packetLabel: 'SSL + startup packet',
      packetColor: '#e9d8ff',
      cameraTarget: CAM.session,
    },
    {
      id: 'c-hba',
      title: 'The backend checks the pg_hba.conf rules',
      caption: 'First matching pg_hba.conf line: hostssl appdb app 10.0.0.0/24 scram-sha-256.',
      explanation:
        'The backend goes through the pg_hba rules from top to bottom and stops at the first one that matches the connection type (hostssl), database (appdb), user (app) and client address (10.0.0.5). That line says the user must authenticate with scram-sha-256. If no line matches, the connection is rejected immediately.',
      notes: [
        'No match: FATAL: no pg_hba.conf entry for host "10.0.0.5", user "app", database "appdb", SSL encryption.',
        'The rules were read from the pg_hba.conf file at start or at the last reload. Editing the file without a reload has no effect.',
        'A "reject" line or a "trust" line is matched in the same way. Order matters.',
      ],
      whyItMatters:
        'The "no pg_hba.conf entry" error is one of the most common support tickets. Check pg_hba_file_rules to see what the server actually loaded.',
      dba: [
        {
          title: 'The rules the server has loaded',
          sql: 'SELECT line_number, type, database, user_name, address, auth_method\n  FROM pg_hba_file_rules ORDER BY line_number;',
          views: ['pg_hba_file_rules'],
        },
      ],
      oracle: {
        oracle: 'TCP.INVITED_NODES + password file / profile checks',
        postgres: 'pg_hba.conf, first match wins',
        explanation: 'Oracle has no single ordered rule list. In PostgreSQL, one file decides who can connect from where, and how they must authenticate.',
      },
      highlight: ['backend', 'hbaRules', 'hbaFile'],
      packetPath: ['backend', 'hbaRules', 'backend'],
      packetLabel: 'match rule',
      packetColor: '#d2b3ff',
      cameraTarget: CAM.hba,
    },
    {
      id: 'c-auth',
      title: 'Authentication: SCRAM-SHA-256 exchange',
      caption: 'Challenge and response: the password itself never crosses the network.',
      explanation:
        'The backend and the client exchange SCRAM messages. Both sides prove they know the password without sending it. The server compares the result with the verifier stored in pg_authid. If the proof is wrong, the backend sends an error and exits.',
      notes: [
        'Failure: FATAL: password authentication failed for user "app".',
        'PG 19 warns after a successful md5 login (md5 is deprecated since PG 18) and no longer supports RADIUS.',
        'Other methods: peer (local Unix user), cert (client certificate), ldap, gss (Kerberos).',
      ],
      since: { since: 19, note: 'PG 19: md5 login warning, RADIUS removed.' },
      dba: [
        {
          title: 'Find roles that still have md5 passwords',
          sql: "SELECT rolname FROM pg_authid WHERE rolpassword LIKE 'md5%';",
          note: 'Needs superuser. Reset those passwords while password_encryption = scram-sha-256.',
        },
      ],
      highlight: ['backend', 'psql'],
      packetPath: ['backend', 'psql', 'backend'],
      packetLabel: 'SCRAM challenge / proof',
      packetColor: '#fde68a',
      cameraTarget: CAM.session,
    },
    {
      id: 'c-init',
      title: 'The backend takes a process slot and opens the database',
      caption: 'A PGPROC slot, a lock on the database, and the catalog caches are loaded.',
      explanation:
        'The authenticated backend claims a process slot in shared memory (a PGPROC entry), so other sessions can see it, take its snapshot into account and send it signals. It takes a lock on database appdb, loads its relation cache from the pg_internal.init files and applies settings stored with ALTER ROLE / ALTER DATABASE ... SET.',
      notes: [
        'No free slot: FATAL: sorry, too many clients already.',
        'superuser_reserved_connections keeps a few slots so an administrator can still log in.',
        'Its catalog caches are private: every new backend warms them up again.',
      ],
      dba: [
        {
          title: 'Per-role and per-database settings',
          sql: 'SELECT coalesce(r.rolname, \'(all roles)\') AS role, coalesce(d.datname, \'(all dbs)\') AS db, s.setconfig\n  FROM pg_db_role_setting s\n  LEFT JOIN pg_roles r ON r.oid = s.setrole\n  LEFT JOIN pg_database d ON d.oid = s.setdatabase;',
          views: ['pg_db_role_setting'],
        },
      ],
      highlight: ['backend', 'sharedMemory', 'lockTable'],
      packetPath: ['backend', 'lockTable'],
      packetLabel: 'PGPROC slot + db lock',
      packetColor: '#8cc2ff',
      cameraTarget: CAM.sharedMem,
    },
    {
      id: 'c-memory',
      title: 'Private memory is ready to be used',
      caption: 'work_mem, maintenance_work_mem and temp_buffers: limits, used on demand.',
      explanation:
        'The backend now has its own private memory, separate from shared memory. work_mem, maintenance_work_mem and temp_buffers are limits, not reservations. The memory is only allocated when a sort, a hash, an index build or a temporary table actually needs it.',
      notes: [
        'One query can use several multiples of work_mem, because each sort or hash node gets its own budget.',
        'PG 14+: pg_backend_memory_contexts shows the memory contexts of your own session.',
      ],
      dba: [
        {
          title: 'Memory used by this session',
          sql: 'SELECT name, pg_size_pretty(total_bytes) AS total\n  FROM pg_backend_memory_contexts ORDER BY total_bytes DESC LIMIT 5;',
          views: ['pg_backend_memory_contexts'],
        },
      ],
      highlight: ['backend', 'workMem', 'maintenanceWorkMem', 'tempBuffers'],
      packetPath: ['backend', 'workMem'],
      packetLabel: 'private memory',
      packetColor: '#8cc2ff',
      cameraTarget: CAM.backendMem,
      effects: { show: ['workMem', 'maintenanceWorkMem', 'tempBuffers'] },
    },
    {
      id: 'c-ready',
      title: 'ReadyForQuery: the session is idle',
      caption: 'The prompt appears. The session waits for SQL (wait event ClientRead).',
      explanation:
        'The backend sends AuthenticationOk, a few ParameterStatus messages (server_version, client_encoding, TimeZone...) and ReadyForQuery. psql shows the appdb=> prompt. In pg_stat_activity the session is state = \'idle\' and waits on ClientRead until you type something.',
      notes: [
        'log_connections (off by default) writes connection details to the server log. In PG 18+ it can also log setup durations.',
        'When you disconnect, the backend process exits and its slot is freed.',
      ],
      whyItMatters:
        '"idle" sessions are harmless. "idle in transaction" sessions are not: they hold locks and stop VACUUM from cleaning up. You will meet them in the Troubleshooting cases.',
      dba: [
        {
          title: 'Your session as other sessions see it',
          sql: 'SELECT pid, usename, datname, backend_type, state, wait_event\n  FROM pg_stat_activity WHERE pid = pg_backend_pid();',
          views: ['pg_stat_activity'],
          waitEvents: ['ClientRead'],
        },
      ],
      verify: 'PG 18 log_connections option list (receipt, authentication, authorization, setup_durations)',
      highlight: ['psql', 'backend'],
      packetPath: ['backend', 'psql'],
      packetLabel: 'ReadyForQuery',
      packetColor: '#7fe9ae',
      cameraTarget: CAM.result,
      showResult: true,
    },
  ],
}
