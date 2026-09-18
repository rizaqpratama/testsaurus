#!/usr/bin/env node
/**
 * Seed a local project with many test cases across a nested folder tree.
 * Useful for exercising test-run picker subtree filtering and >1000-case loading.
 *
 * Prerequisites:
 *   - PostgreSQL with migrations applied (start backend once, or `npm run migration:run` in backend/)
 *
 * Usage:
 *   node backend/scripts/seed-large-picker-project.mjs
 *   node backend/scripts/seed-large-picker-project.mjs --case-count 1500 --reset
 *   node backend/scripts/seed-large-picker-project.mjs --member-user-id 1
 *
 * Environment (defaults match local brew/compose conventions):
 *   PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE
 */

import pg from 'pg';

const DEFAULTS = {
  projectName: 'Large Picker Demo',
  projectSlug: 'large-picker-demo',
  tcPrefix: 'LP',
  caseCount: 1250,
  batchSize: 200,
};

const FOLDER_TREE = [
  { key: 'api', name: 'Api', parentKey: null, position: 0 },
  { key: 'auto-resize', name: 'Auto Resize', parentKey: 'api', position: 0 },
  { key: 'auto-resize-vn', name: 'Auto Resize VN', parentKey: 'auto-resize', position: 0 },
  { key: 'auto-resize-th', name: 'Auto Resize TH', parentKey: 'auto-resize', position: 1 },
  { key: 'auth', name: 'Auth', parentKey: null, position: 1 },
  { key: 'login', name: 'Login', parentKey: 'auth', position: 0 },
  { key: 'oauth', name: 'OAuth', parentKey: 'auth', position: 1 },
  { key: 'checkout', name: 'Checkout', parentKey: null, position: 2 },
  { key: 'cart', name: 'Cart', parentKey: 'checkout', position: 0 },
  { key: 'payment', name: 'Payment', parentKey: 'checkout', position: 1 },
  { key: 'reports', name: 'Reports', parentKey: null, position: 3 },
  { key: 'legacy', name: 'Legacy', parentKey: null, position: 4 },
];

/** How many cases to place in each leaf folder before the remainder goes to Legacy. */
const LEAF_ALLOCATION = [
  { folderKey: 'auto-resize-vn', count: 18 },
  { folderKey: 'auto-resize-th', count: 12 },
  { folderKey: 'api', count: 6 },
  { folderKey: 'login', count: 24 },
  { folderKey: 'oauth', count: 16 },
  { folderKey: 'cart', count: 28 },
  { folderKey: 'payment', count: 28 },
  { folderKey: 'reports', count: 36 },
];

function parseArgs(argv) {
  const args = {
    reset: false,
    caseCount: DEFAULTS.caseCount,
    memberUserId: null,
    memberAllUsers: false,
    dryRun: false,
  };

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--reset') args.reset = true;
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--member-all-users') args.memberAllUsers = true;
    else if (arg === '--case-count') args.caseCount = Number(argv[++i]);
    else if (arg === '--member-user-id') args.memberUserId = Number(argv[++i]);
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Unknown arg: ${arg}`);
  }

  if (args.help) {
    console.log(`Usage: node backend/scripts/seed-large-picker-project.mjs [options]

Options:
  --case-count <n>       Total test cases to create (default: ${DEFAULTS.caseCount})
  --reset                Delete the existing seed project first
  --member-user-id <id>  Add this user as a project Member
  --member-all-users     Add every user in the database as a Member
  --dry-run              Print the plan without writing
`);
    process.exit(0);
  }

  if (!Number.isFinite(args.caseCount) || args.caseCount < 1) {
    throw new Error('--case-count must be a positive number');
  }

  return args;
}

function pgClient() {
  return new pg.Client({
    host: process.env.PGHOST ?? 'localhost',
    port: Number(process.env.PGPORT ?? 5432),
    user: process.env.PGUSER ?? 'testsaurus_dev',
    password: process.env.PGPASSWORD ?? 'changeme',
    database: process.env.PGDATABASE ?? 'testsaurus',
  });
}

function buildCasePlan(totalCount) {
  const plan = [];
  let nextNum = 1;
  let allocated = 0;

  for (const leaf of LEAF_ALLOCATION) {
    if (allocated >= totalCount) break;
    const count = Math.min(leaf.count, totalCount - allocated);
    for (let i = 0; i < count; i++) {
      plan.push({ num: nextNum++, folderKey: leaf.folderKey });
    }
    allocated += count;
  }

  while (plan.length < totalCount) {
    plan.push({ num: nextNum++, folderKey: 'legacy' });
  }

  return plan;
}

function caseTitle(num, folderKey) {
  const labels = {
    'auto-resize-vn': 'VN resize scenario',
    'auto-resize-th': 'TH resize scenario',
    api: 'API endpoint scenario',
    login: 'Login flow scenario',
    oauth: 'OAuth flow scenario',
    cart: 'Cart scenario',
    payment: 'Payment scenario',
    reports: 'Reporting scenario',
    legacy: 'Legacy regression scenario',
  };
  return `${labels[folderKey] ?? 'Scenario'} #${num}`;
}

function caseContent(num, folderKey) {
  return `Feature: ${folderKey} seed case ${num}
  Scenario: seeded case ${num}
    Given the large picker demo project is loaded
    When I inspect folder "${folderKey}"
    Then case number ${num} is available in the picker`;
}

async function ensureMigrated(client) {
  const { rows } = await client.query(
    `SELECT to_regclass('public.projects') AS projects, to_regclass('public.test_cases') AS test_cases`,
  );
  if (!rows[0]?.projects || !rows[0]?.test_cases) {
    throw new Error(
      'Database schema is missing. Run migrations first:\n  cd backend && npm run migration:run',
    );
  }
}

async function deleteProject(client, slug) {
  await client.query('DELETE FROM projects WHERE slug = $1', [slug]);
}

async function insertProject(client) {
  const { rows } = await client.query(
    `INSERT INTO projects (name, slug, description, color, "tcPrefix", "nextRefNumber", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, 0, NOW(), NOW())
     RETURNING id`,
    [
      DEFAULTS.projectName,
      DEFAULTS.projectSlug,
      'Local seed project for test-run picker subtree and pagination testing.',
      '#6366f1',
      DEFAULTS.tcPrefix,
    ],
  );
  return rows[0].id;
}

async function insertDefaultSuite(client, projectId) {
  const { rows } = await client.query(
    `INSERT INTO test_suites (name, description, "projectId", position, "isDefault", "createdAt", "updatedAt")
     VALUES ('Default TestSuite', 'Default test suite', $1, 0, true, NOW(), NOW())
     RETURNING id`,
    [projectId],
  );
  return rows[0].id;
}

async function insertFolders(client, projectId, suiteId) {
  const folderIds = new Map();

  for (const node of FOLDER_TREE) {
    const parentId = node.parentKey ? folderIds.get(node.parentKey) ?? null : null;
    const { rows } = await client.query(
      `INSERT INTO folders (name, description, background, "projectId", "testSuiteId", "parentId", position, "createdAt", "updatedAt")
       VALUES ($1, NULL, NULL, $2, $3, $4, $5, NOW(), NOW())
       RETURNING id`,
      [node.name, projectId, suiteId, parentId, node.position],
    );
    folderIds.set(node.key, rows[0].id);
  }

  return folderIds;
}

async function insertTestCases(client, projectId, folderIds, casePlan) {
  const now = Date.now();
  const total = casePlan.length;

  for (let offset = 0; offset < total; offset += DEFAULTS.batchSize) {
    const batch = casePlan.slice(offset, offset + DEFAULTS.batchSize);
    const values = [];
    const params = [];
    let paramIndex = 1;

    for (const item of batch) {
      const folderId = folderIds.get(item.folderKey);
      const refId = `${DEFAULTS.tcPrefix}-${item.num}`;
      const ageMs = (total - item.num) * 60_000;
      const createdAt = new Date(now - ageMs - 86_400_000);
      const updatedAt = new Date(now - ageMs);

      values.push(
        `($${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++})`,
      );
      params.push(
        refId,
        caseTitle(item.num, item.folderKey),
        caseContent(item.num, item.folderKey),
        'draft',
        'medium',
        'manual',
        false,
        folderId,
        projectId,
        createdAt.toISOString(),
        updatedAt.toISOString(),
      );
    }

    await client.query(
      `INSERT INTO test_cases (
         "refId", title, content, status, priority, "automationTestCoverage",
         "isEmbedded", "folderId", "projectId", "createdAt", "updatedAt"
       ) VALUES ${values.join(', ')}`,
      params,
    );
  }

  await client.query(
    `UPDATE projects SET "nextRefNumber" = $1, "updatedAt" = NOW() WHERE id = $2`,
    [total, projectId],
  );
}

async function ensureProjectMember(client, projectId, userId) {
  const role = await client.query(`SELECT id FROM roles WHERE name = 'Member' LIMIT 1`);
  const roleId = role.rows[0]?.id;
  if (!roleId) throw new Error('Member role not found — start the backend once to seed roles.');

  const existing = await client.query(
    `SELECT id FROM project_members WHERE "projectId" = $1 AND "userId" = $2`,
    [projectId, userId],
  );
  if (existing.rows.length > 0) return;

  const member = await client.query(
    `INSERT INTO project_members ("projectId", "userId", "createdAt")
     VALUES ($1, $2, NOW())
     RETURNING id`,
    [projectId, userId],
  );

  await client.query(
    `INSERT INTO project_member_roles ("projectMemberId", "roleId") VALUES ($1, $2)`,
    [member.rows[0].id, roleId],
  );
}

async function main() {
  const args = parseArgs(process.argv);
  const casePlan = buildCasePlan(args.caseCount);
  const leafAllocated = LEAF_ALLOCATION.reduce((sum, leaf) => sum + leaf.count, 0);
  const legacyCount = Math.max(0, args.caseCount - Math.min(leafAllocated, args.caseCount));

  console.log(`Seed plan: project "${DEFAULTS.projectName}" (${DEFAULTS.projectSlug})`);
  console.log(`  test cases: ${args.caseCount}`);
  console.log(`  folders: ${FOLDER_TREE.length} (${FOLDER_TREE.map((f) => f.name).join(' / ').replaceAll(' / Api / ', ' > Api > ').slice(0, 80)}…)`);
  console.log(`  legacy bucket: ${legacyCount} cases (oldest updatedAt — outside the first 1000 when sorted by recency)`);

  if (args.dryRun) {
    console.log('Dry run only — no database writes.');
    return;
  }

  const client = pgClient();
  await client.connect();

  try {
    await ensureMigrated(client);

    if (args.reset) {
      console.log(`Removing existing project slug=${DEFAULTS.projectSlug}…`);
      await deleteProject(client, DEFAULTS.projectSlug);
    }

    const existing = await client.query('SELECT id FROM projects WHERE slug = $1', [DEFAULTS.projectSlug]);
    if (existing.rows.length > 0) {
      throw new Error(
        `Project slug "${DEFAULTS.projectSlug}" already exists (id=${existing.rows[0].id}). Re-run with --reset to replace it.`,
      );
    }

    await client.query('BEGIN');

    const projectId = await insertProject(client);
    const suiteId = await insertDefaultSuite(client, projectId);
    const folderIds = await insertFolders(client, projectId, suiteId);

    console.log('Inserting test cases…');
    await insertTestCases(client, projectId, folderIds, casePlan);

    if (args.memberAllUsers) {
      const users = await client.query('SELECT id, email FROM users ORDER BY id');
      for (const user of users.rows) {
        await ensureProjectMember(client, projectId, user.id);
      }
      console.log(`Added ${users.rows.length} user(s) as project members.`);
    } else if (args.memberUserId) {
      await ensureProjectMember(client, projectId, args.memberUserId);
      console.log(`Added user #${args.memberUserId} as project member.`);
    }

    await client.query('COMMIT');

    const counts = await client.query(
      `SELECT f.name, COUNT(tc.id)::int AS count
       FROM folders f
       LEFT JOIN test_cases tc ON tc."folderId" = f.id
       WHERE f."projectId" = $1
       GROUP BY f.id, f.name
       ORDER BY f.name`,
      [projectId],
    );

    console.log('\nDone.');
    console.log(`  project id: ${projectId}`);
    console.log(`  open: http://localhost:3000/projects/${projectId}/test-runs/new`);
    console.log('  folder counts:');
    for (const row of counts.rows) {
      console.log(`    - ${row.name}: ${row.count}`);
    }
    console.log('\nPicker checks:');
    console.log('  - Filter folder "Api" should include cases under Auto Resize VN.');
    console.log(`  - Cases ${DEFAULTS.tcPrefix}-1 … ${DEFAULTS.tcPrefix}-250 are intentionally older than the newest 1000.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
