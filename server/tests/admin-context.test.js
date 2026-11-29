import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminModerationRepository, utcBoundary } from '../repositories/admin-moderation.repository.js';
import { adminActivityQuery, adminClaimQuery, adminItemQuery } from '../validation/admin.validation.js';
import { activityLogDto, adminClaimDto } from '../utils/admin-dto.js';
import { createReportRepository } from '../repositories/report.repository.js';
import { createReportService } from '../services/report.service.js';
import { createAdminService } from '../services/admin.service.js';
import { disputeDto } from '../services/engagement.service.js';
import { likePattern } from '../utils/like-pattern.js';

const recorder = (rows = []) => {
  const queries = [];
  return { queries, source: { async run(sql, values) { queries.push({ sql, values }); return sql.includes('COUNT(*)') ? [[{ total: rows.length }]] : [rows]; } } };
};

test('admin claim list searches by item title or claimant name and returns names', async () => {
  assert.equal(adminClaimQuery({ keyword: ' Ví ' }).keyword, 'Ví');
  assert.throws(() => adminClaimQuery({ keyword: 'x'.repeat(201) }));
  const row = { claim_id: 5, item_id: 8, claimant_id: 3, status: 'PENDING', submitted_at: '2026-11-29T00:00:00Z', item_user_id: 9, item_title: 'Ví da',
    item_type: 'FOUND', item_status: 'CLAIM_PENDING', claimant_name: 'Tú', owner_name: 'Đạt', category_name: 'Ví, túi', item_image_url: null };
  const { queries, source } = recorder([row]);
  const { rows } = await createAdminModerationRepository(null).listClaims(source, { keyword: '50%_off', page: 1, limit: 10 });
  assert.match(queries[0].sql, /i\.title LIKE \? OR claimant\.full_name LIKE \?/);
  assert.deepEqual(queries[0].values, ['%50\\%\\_off%', '%50\\%\\_off%']);
  const dto = adminClaimDto(rows[0]);
  assert.deepEqual(dto.claimant, { id: 3, fullName: 'Tú' });
  assert.deepEqual(dto.owner, { id: 9, fullName: 'Đạt' });
  assert.equal(dto.item.category, 'Ví, túi');
  assert.equal(dto.item.imageUrl, null);
  assert.equal(likePattern('a\\b'), '%a\\\\b%');
});

test('activity logs search names, read local days and describe actor and target', async () => {
  assert.equal(adminActivityQuery({ utcOffset: '420' }).utcOffset, 420);
  for (const utcOffset of ['abc', '900', '1.5']) assert.throws(() => adminActivityQuery({ utcOffset }));
  assert.equal(utcBoundary('2026-11-29', 0, 420), '2026-11-28 17:00:00');
  assert.equal(utcBoundary('2026-11-29', 86399, 420), '2026-11-29 16:59:59');
  assert.equal(utcBoundary('2026-11-29', 0), '2026-11-29 00:00:00');
  const { queries, source } = recorder([]);
  await createAdminModerationRepository(null).activityLogs(source, { keyword: 'Tú', dateFrom: '2026-11-29', dateTo: '2026-11-29', utcOffset: 420, page: 1, limit: 10 });
  const values = queries[0].values;
  assert.ok(values.includes('2026-11-28 17:00:00') && values.includes('2026-11-29 16:59:59'));
  assert.deepEqual(values.slice(-2), ['%Tú%', '%Tú%']);
  assert.match(queries[1].sql, /actor\.full_name AS actor_name/);
  const base = { log_id: 1, user_id: 4, action: 'CLAIM_REJECTED', entity_type: 'CLAIM', entity_id: 7, details: '{}', created_at: '2026-11-29T03:39:47Z' };
  const dto = activityLogDto({ ...base, actor_name: 'Lan', target_title: 'Máy tính Casio', target_item_id: 12 });
  assert.deepEqual(dto.actor, { id: 4, fullName: 'Lan' });
  assert.deepEqual(dto.target, { type: 'CLAIM', title: 'Máy tính Casio', itemId: 12 });
  const gone = activityLogDto({ ...base, user_id: null, actor_name: null, target_title: null, target_item_id: null });
  assert.equal(gone.actor, null);
  assert.equal(gone.target, null);
  assert.equal(activityLogDto(base).target, undefined);
});

test('admin reports name the reporter and include hidden targets with owner and report count', async () => {
  const report = { report_id: 1, reporter_id: 3, target_type: 'ITEM', item_id: 8, reason: 'Sai sự thật', status: 'PENDING', created_at: new Date() };
  const queries = [];
  const repository = createReportRepository(null, async (sql, values) => {
    queries.push({ sql, values });
    if (sql.includes('COUNT(*) AS total FROM reports')) return [[{ total: 1 }]];
    if (sql.includes('FROM items i')) return [[{ item_id: 8, title: 'Sách Giải tích 1', type: 'LOST', category_name: 'Sách vở', image_url: null, status: 'OPEN', owner_name: 'Minh', report_count: 2 }]];
    if (sql.includes('FROM reports')) return [[report]];
    if (sql.includes('FROM users')) return [[{ user_id: 3, full_name: 'Tú' }]];
    return [[]];
  });
  const service = createReportService(repository);
  const { data } = await service.list({ role: 'ADMIN' }, { page: 1, limit: 10 });
  assert.deepEqual(data[0].reporter, { id: 3, fullName: 'Tú' });
  assert.deepEqual(data[0].target, { title: 'Sách Giải tích 1', type: 'LOST', category: 'Sách vở', imageUrl: null, status: 'OPEN', ownerName: 'Minh', reportCount: 2 });
  const itemQuery = queries.find((entry) => entry.sql.includes('FROM items i'));
  assert.doesNotMatch(itemQuery.sql, /activity_logs/, 'admins see taken-down items');
  const one = await service.get({ role: 'ADMIN' }, 1);
  assert.equal(one.target.ownerName, 'Minh');
  await assert.rejects(() => service.list({ role: 'USER' }, { page: 1, limit: 10 }), (error) => error.status === 403);
});

test('admin item list filters by poster', async () => {
  assert.equal(adminItemQuery({ userId: '5' }).userId, 5);
  assert.throws(() => adminItemQuery({ userId: 'abc' }));
  const calls = [];
  const service = createAdminService({}, { async list(filters, ownerId, options) { calls.push({ filters, ownerId, options }); return { data: [], pagination: {} }; } });
  await service.listItems({ page: 1, limit: 10, userId: 5, type: 'LOST' });
  assert.equal(calls[0].ownerId, 5);
  assert.equal('userId' in calls[0].filters, false);
  assert.equal(calls[0].options.includeHidden, true);
});

test('handover disputes give admins both emails, the photo and confirmations', () => {
  const row = { claim_id: 1, claim_status: 'APPROVED', dispute_reason: 'Không đến', disputed_at: '2026-11-29T04:50:00Z', dispute_resolved_at: null, disputed_by: 3, disputer_name: 'Tú',
    item_id: 8, item_title: 'Tai nghe', owner_id: 7, owner_name: 'Lan', claimant_id: 3, claimant_name: 'Tú', appointment_status: 'NONE',
    owner_email: 'lan@gm.uit.edu.vn', claimant_email: 'tu@gm.uit.edu.vn', owner_confirmed_at: null, claimant_confirmed_at: '2026-11-29T05:00:00Z', item_image_url: null, category_name: 'Thiết bị điện tử' };
  const dto = disputeDto(row);
  assert.equal(dto.ownerEmail, 'lan@gm.uit.edu.vn');
  assert.equal(dto.claimantEmail, 'tu@gm.uit.edu.vn');
  assert.equal(dto.ownerConfirmedAt, null);
  assert.equal(dto.claimantConfirmedAt, '2026-11-29T05:00:00Z');
  assert.equal(dto.itemCategory, 'Thiết bị điện tử');
  assert.equal(dto.appointment, null);
});
