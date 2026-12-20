// Read-only comparison of schema definitions, SQL export and all migrations.
// Does not load .env, import the DB client, generate SQL or connect to MySQL.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { tables } from '../schema.js';
import { featureTables, chatClearColumns } from '../features-schema.js';
import { supportAdditions } from '../support-schema.js';

const groups = {
  R1: ['roles', 'users', 'password_reset_tokens', 'reports', 'activity_logs'],
  R2: ['categories', 'locations', 'items', 'item_images', 'claims', 'item_verification_questions', 'claim_answers', 'saved_items', 'item_views', 'claim_handovers'],
  R3: ['matches', 'item_image_embeddings', 'ai_visual_jobs', 'ai_visual_candidates', 'ai_visual_catalog_state', 'ai_visual_snapshots', 'ai_visual_snapshot_results', 'ai_visual_notification_preferences', 'ai_visual_notification_decisions', 'ai_visual_notification_outbox', 'ai_visual_pair_alerts', 'ai_visual_demo_entities'],
  R4: ['notifications', 'email_outbox', 'conversations', 'messages', 'contact_messages']
};
const expected = { R1: [5, 38], R2: [10, 62], R3: [12, 92], R4: [5, 45] };
const source = new Map([...tables, ...featureTables].map((table) => [table.name, new Set(Object.keys(table.columns))]));
for (const [name, addition] of Object.entries(supportAdditions)) for (const column of Object.keys(addition.columns)) source.get(name).add(column);
source.get('users').add('session_version');
for (const column of Object.keys(chatClearColumns)) source.get('conversations').add(column);

function applySql(sql, result) {
  for (const match of sql.matchAll(/CREATE TABLE(?: IF NOT EXISTS)? `([^`]+)` \(([\s\S]*?)\) ENGINE=/g)) {
    assert.ok(!result.has(match[1]), `Duplicate CREATE TABLE: ${match[1]}`);
    result.set(match[1], new Set([...match[2].matchAll(/^\s*`([^`]+)`\s+/gm)].map((column) => column[1])));
  }
  for (const match of sql.matchAll(/ALTER TABLE `([^`]+)`([\s\S]*?);/g)) {
    for (const column of match[2].matchAll(/ADD COLUMN `([^`]+)`/g)) {
      assert.ok(result.has(match[1]), `ALTER before CREATE: ${match[1]}`);
      assert.ok(!result.get(match[1]).has(column[1]), `Duplicate column: ${match[1]}.${column[1]}`);
      result.get(match[1]).add(column[1]);
    }
  }
  result.delete('_schema_migrations');
}
const canonical = (map) => [...map].map(([name, columns]) => [name, [...columns].sort()]).sort(([a], [b]) => a.localeCompare(b));
const exported = new Map(), migrated = new Map();
applySql(await readFile(new URL('../database-schema.sql', import.meta.url), 'utf8'), exported);
const migrations = (await readdir(new URL('../migrations/', import.meta.url))).filter((name) => name.endsWith('.sql')).sort();
for (const name of migrations) applySql(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'), migrated);
assert.deepEqual(canonical(exported), canonical(source), 'SQL export differs from schema source');
assert.deepEqual(canonical(migrated), canonical(source), 'Migrations differ from schema source');
const assigned = Object.values(groups).flat();
assert.equal(new Set(assigned).size, assigned.length, 'Table assigned to multiple modules');
assert.deepEqual([...assigned].sort(), [...source.keys()].sort(), 'Missing or unexpected module table');
for (const [module, names] of Object.entries(groups)) {
  const columns = names.reduce((sum, name) => sum + source.get(name).size, 0);
  assert.deepEqual([names.length, columns], expected[module], `${module} inventory mismatch`);
  console.log(`${module}: ${names.length} tables, ${columns} columns`);
  for (const name of names) console.log(`  ${name}: ${source.get(name).size}`);
}
const columns = [...source.values()].reduce((sum, names) => sum + names.size, 0);
assert.deepEqual([source.size, columns], [32, 237]);
console.log(`PASS: ${source.size} business tables, ${columns} columns; ${migrations.length} migrations; SQL export and schema source agree. _schema_migrations excluded.`);
