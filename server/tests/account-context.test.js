import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationRepository } from '../repositories/notification.repository.js';
import { createNotificationService } from '../services/notification.service.js';
import { createReportRepository } from '../repositories/report.repository.js';
import { createReportService } from '../services/report.service.js';
import { myReportQuery } from '../validation/workflow.validation.js';
import { claimDto } from '../utils/claim-dto.js';

const notice = (id, type, eventKey) => ({ notification_id: String(id), type, message: 'Có yêu cầu nhận đồ mới (#9).', event_key: eventKey, is_read: 0, created_at: new Date('2026-11-29T00:00:00Z') });

test('new notifications are stored without a database ID in the message', async () => {
  const calls = [];
  await createNotificationService({ async insert(...args) { calls.push(args); } }).emit('NEW_CLAIM', '42', ['3']);
  assert.equal(calls[0][2], 'Có yêu cầu nhận đồ mới.');
  assert.equal(calls[0][3], 'NEW_CLAIM:42');
  assert.equal(calls[0][2].includes('#'), false);
});

test('notification list adds item and actor names from the recipient\'s own claims', async () => {
  const queries = [];
  const rows = [notice(1, 'NEW_CLAIM', 'NEW_CLAIM:9'), notice(2, 'CLAIM_APPROVED', 'CLAIM_APPROVED:10'), notice(3, 'ITEM_HIDDEN', 'ITEM_HIDDEN:5:77'), notice(4, 'NEW_CLAIM', 'NEW_CLAIM:1 OR 1=1')];
  const repository = createNotificationRepository(null, async (sql, values) => {
    queries.push({ sql, values });
    if (sql.includes('COUNT(*)')) return [[{ total: rows.length }]];
    if (sql.includes('FROM notifications')) return [rows];
    if (sql.includes('FROM claims')) return [[
      { claim_id: 9, title: 'Bình giữ nhiệt', claimant_name: 'Phạm Đức Minh', owner_name: 'Tú' },
      { claim_id: 10, title: 'Tai nghe trắng', claimant_name: 'Tú', owner_name: 'Trần Thị Ngọc Lan' }
    ]];
    if (sql.includes('FROM items')) return [[{ item_id: 5, title: 'Ví da' }]];
    return [[]];
  });
  const result = await createNotificationService(repository).list({ id: 3 }, { page: 1, limit: 15 });
  const [newClaim, approved, hidden, forged] = result.data;
  assert.equal(newClaim.itemTitle, 'Bình giữ nhiệt');
  assert.equal(newClaim.actorName, 'Phạm Đức Minh');
  assert.equal(approved.actorName, 'Trần Thị Ngọc Lan');
  assert.equal(hidden.itemTitle, 'Ví da');
  assert.equal(hidden.actorName, null);
  // A malformed event key never reaches SQL and yields an empty context.
  assert.equal(forged.itemTitle, null);
  assert.equal(JSON.stringify(result.data).includes('event_key'), false);
  const claimQuery = queries.find((entry) => entry.sql.includes('FROM claims'));
  assert.deepEqual(claimQuery.values, ['9', '10', 3, 3]);
  assert.match(claimQuery.sql, /c\.claimant_id=\? OR i\.user_id=\?/);
  const itemQuery = queries.find((entry) => entry.sql.includes('FROM items WHERE'));
  assert.deepEqual(itemQuery.values, ['5', 3]);
});

test('AI match context names the recipient item and hides the other side when it is not public', async () => {
  const rows = [notice(1, 'NEW_MATCH', 'NEW_MATCH:7'), notice(2, 'AI_VISUAL_SIMILAR_ITEM', 'AI_VISUAL:abc')];
  const queries = [];
  const repository = createNotificationRepository(null, async (sql, values) => {
    queries.push({ sql, values });
    if (sql.includes('COUNT(*)')) return [[{ total: 2 }]];
    if (sql.includes('FROM notifications')) return [rows];
    if (sql.includes('FROM matches')) return [[{ pair_key: 7, lost_owner: 3, lost_title: 'AirPods', found_title: 'Tai nghe trắng', lost_location: 'Thư viện', found_location: 'Thư viện', lost_hidden: 0, found_hidden: 0 }]];
    if (sql.includes('FROM ai_visual_pair_alerts')) return [[{ pair_key: 'AI_VISUAL:abc', lost_owner: 3, lost_title: 'Chìa khóa', found_title: 'Chùm chìa khóa', lost_location: 'Bãi xe', found_location: 'Bãi xe', lost_hidden: 0, found_hidden: 1 }]];
    return [[]];
  });
  const [match, visual] = (await createNotificationService(repository).list({ id: 3 }, { page: 1, limit: 15 })).data;
  assert.deepEqual([match.itemTitle, match.matchTitle, match.matchLocation], ['AirPods', 'Tai nghe trắng', 'Thư viện']);
  assert.deepEqual([visual.itemTitle, visual.matchTitle, visual.matchLocation], ['Chìa khóa', null, null]);
  const alert = queries.find((entry) => entry.sql.includes('FROM ai_visual_pair_alerts'));
  assert.deepEqual(alert.values, ['AI_VISUAL:abc', 3, 3, 3]);
});

test('my reports include a display target and null when the target is hidden or gone', async () => {
  const reports = [
    { report_id: 1, reporter_id: 3, target_type: 'USER', reported_user_id: 8, reason: 'Spam tin nhắn', status: 'PENDING', created_at: new Date() },
    { report_id: 2, reporter_id: 3, target_type: 'ITEM', item_id: 4, reason: 'Sai sự thật', status: 'REVIEWING', created_at: new Date() },
    { report_id: 3, reporter_id: 3, target_type: 'CLAIM', claim_id: 6, reason: 'Gian lận', status: 'RESOLVED', created_at: new Date() },
    { report_id: 4, reporter_id: 3, target_type: 'ITEM', item_id: 5, reason: 'Ẩn', status: 'DISMISSED', created_at: new Date() }
  ];
  const queries = [];
  const repository = createReportRepository(null, async (sql, values) => {
    queries.push({ sql, values });
    if (sql.includes('COUNT(*)')) return [[{ total: reports.length }]];
    if (sql.includes('FROM reports')) return [reports];
    if (sql.includes('FROM items i JOIN categories')) return [[{ item_id: 4, title: 'Sách Giải tích 1', type: 'LOST', category_name: 'Sách vở', image_url: null }]];
    if (sql.includes('FROM users')) return [[{ user_id: 8, full_name: 'Phạm Đức Minh' }]];
    if (sql.includes('FROM claims')) return [[{ claim_id: 6, item_id: 11, title: 'Ví da nâu' }]];
    return [[]];
  });
  const { data } = await createReportService(repository).mine({ id: 3 }, { page: 1, limit: 10 });
  assert.deepEqual(data[0].target, { fullName: 'Phạm Đức Minh' });
  assert.deepEqual(data[1].target, { title: 'Sách Giải tích 1', type: 'LOST', category: 'Sách vở', imageUrl: null });
  assert.equal(data[2].target.itemTitle, 'Ví da nâu');
  assert.equal(data[3].target, null);
  assert.equal(data[0].targetId, 8);
  for (const entry of queries.filter((row) => /FROM (items i|claims)/.test(row.sql))) assert.match(entry.sql, /activity_logs/);
});

test('my report list filters by stage and validates the stage value', async () => {
  assert.equal(myReportQuery({ stage: 'done' }).stage, 'done');
  assert.throws(() => myReportQuery({ stage: 'PENDING' }));
  assert.throws(() => myReportQuery({ status: 'PENDING' }));
  const queries = [];
  const repository = createReportRepository(null, async (sql, values) => { queries.push({ sql, values }); return sql.includes('COUNT') ? [[{ total: 0 }]] : [[]]; });
  await repository.list(3, { page: 1, limit: 10, stage: 'active' });
  assert.match(queries[0].sql, /status IN \('PENDING','REVIEWING'\)/);
  await repository.list(3, { page: 1, limit: 10, stage: 'done' });
  assert.match(queries[2].sql, /status IN \('RESOLVED','DISMISSED'\)/);
});

test('claimant claim DTO names the finder and drops the photo of a hidden post', () => {
  const base = { claim_id: 1, claimant_id: 3, item_id: 4, proof_description: 'x', status: 'PENDING', submitted_at: '2026-11-28T00:00:00Z', item_title: 'Tai nghe', item_type: 'FOUND', item_status: 'CLAIM_PENDING', item_event_date: '2026-11-27', owner_id: 9, owner_name: 'Trần Thị Ngọc Lan', item_image_url: 'https://img/1.jpg' };
  const visible = claimDto({ ...base, item_is_hidden: 0 });
  assert.deepEqual(visible.owner, { id: 9, fullName: 'Trần Thị Ngọc Lan' });
  assert.equal(visible.item.imageUrl, 'https://img/1.jpg');
  assert.equal(claimDto({ ...base, item_is_hidden: 1 }).item.imageUrl, null);
  assert.equal(claimDto({ claim_id: 1, claimant_id: 3, item_id: 4, status: 'PENDING' }).owner, undefined);
});
