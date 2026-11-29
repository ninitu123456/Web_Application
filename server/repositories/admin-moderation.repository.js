import { transaction, databaseTimeout } from '../config/db.js';
import { matchingTransaction } from '../services/matching-transaction.js';
import { HttpError } from '../utils/http-error.js';
import { createItemRepository } from './item.repository.js';
import { createNotificationRepository } from './notification.repository.js';
import { createNotificationService } from '../services/notification.service.js';
import { businessActions, businessEntities } from '../utils/admin-dto.js';
import { bumpAiVisualCatalogRevision } from '../ai-visual/catalog-revision.js';
import { hiddenItemSql } from '../utils/item-visibility.js';
import { likePattern } from '../utils/like-pattern.js';
import { createMatchingService } from '../services/matching.service.js';
import { createMatchingRepository } from './matching.repository.js';

// Name of what a log entry is about; NULL once that record no longer exists.
export const logTarget = `(CASE l.entity_type WHEN 'ITEM' THEN ti.title WHEN 'USER' THEN tu.full_name WHEN 'CLAIM' THEN tci.title
  WHEN 'CATEGORY' THEN tcat.name WHEN 'LOCATION' THEN tloc.name WHEN 'CONTACT' THEN tct.full_name WHEN 'REPORT' THEN trp.reason END)`;
export const logJoins = `FROM activity_logs l LEFT JOIN users actor ON actor.user_id=l.user_id
  LEFT JOIN items ti ON l.entity_type='ITEM' AND ti.item_id=l.entity_id
  LEFT JOIN users tu ON l.entity_type='USER' AND tu.user_id=l.entity_id
  LEFT JOIN claims tc ON l.entity_type='CLAIM' AND tc.claim_id=l.entity_id LEFT JOIN items tci ON tci.item_id=tc.item_id
  LEFT JOIN categories tcat ON l.entity_type='CATEGORY' AND tcat.category_id=l.entity_id
  LEFT JOIN locations tloc ON l.entity_type='LOCATION' AND tloc.location_id=l.entity_id
  LEFT JOIN contact_messages tct ON l.entity_type='CONTACT' AND tct.contact_id=l.entity_id
  LEFT JOIN reports trp ON l.entity_type='REPORT' AND trp.report_id=l.entity_id`;
/** UTC DATETIME for a local calendar day plus `seconds`, given minutes east of UTC. */
export function utcBoundary(day, seconds, utcOffset = 0) {
  const instant = Date.parse(`${day}T00:00:00Z`) + (seconds - utcOffset * 60) * 1000;
  return new Date(instant).toISOString().slice(0, 19).replace('T', ' ');
}
const summaryColumns ='c.claim_id,c.item_id,c.claimant_id,c.status,c.submitted_at,c.reviewed_at,c.completed_at';
export function createAdminModerationRepository(pool) {
  return {
    // Matching advisory lock precedes BEGIN. Admin suspension locks role exclusively then
    // users; moderation shares role then actor. Owner paths: Item -> Claims.
    // Image writes/cleanup lock Item only, cursor scan is independent.
    // Lookup/report writers never wait for Items. All FK user locks are shared.
    withActor(identity, matching, operation) {
      return (matching ? matchingTransaction : transaction)(pool, async (connection) => {
        const run = (sql, values = []) => connection.query({ sql, timeout: databaseTimeout }, values);
        const [[role]] = await run("SELECT role_id FROM roles WHERE name='ADMIN' FOR SHARE");
        const [[actor]] = await run('SELECT role_id,account_status FROM users WHERE user_id=? FOR SHARE', [identity.id]);
        if (!role || !actor || String(actor.role_id) !== String(role.role_id) || actor.account_status !== 'ACTIVE') throw new HttpError(403, 'Quyền quản trị không còn hiệu lực');
        return operation({
          run, items: createItemRepository(pool, run),
          bumpVisualCatalog() { return bumpAiVisualCatalogRevision(run); },
          async lockItem(id) {
            const [[item]] = await run('SELECT item_id,user_id,type,status FROM items WHERE item_id=? FOR UPDATE', [id]);
            if (!item) return undefined;
            // Establish the visibility snapshot only AFTER a contended Item lock
            // has been acquired, so concurrent decisions see the committed event.
            const [[state]] = await run(`SELECT ${hiddenItemSql()} AS is_hidden FROM items i WHERE i.item_id=?`, [id]);
            return { ...item, ...state };
          },
          synchronize(id) { return createMatchingService(createMatchingRepository(pool, run)).synchronize(id); },
          async requeueVisualJobs(id) {
            const [tables] = await run("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_visual_jobs'");
            if (tables.length) await run(`UPDATE ai_visual_jobs j JOIN item_images im ON im.image_id=j.image_id
              SET j.status='QUEUED',j.attempts=0,j.available_at=UTC_TIMESTAMP(),j.locked_until=NULL,j.lease_token=NULL,j.updated_at=UTC_TIMESTAMP()
              WHERE im.item_id=? AND j.status IN ('COMPLETED','CANCELLED','FAILED')`, [id]);
          },
          async lockClaims(id) { const [rows] = await run(`SELECT ${summaryColumns} FROM claims c WHERE c.item_id=? ORDER BY c.claim_id FOR UPDATE`, [id]); return rows; },
          async audit(action, entityType, entityId, details) {
            const [result] = await run('INSERT INTO activity_logs(user_id,action,entity_type,entity_id,details,created_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())', [identity.id, action, entityType, entityId, JSON.stringify(details)]);
            return String(result.insertId);
          },
          async notify(events) {
            events.sort((a, b) => BigInt(a.userId) < BigInt(b.userId) ? -1 : BigInt(a.userId) > BigInt(b.userId) ? 1 : a.type.localeCompare(b.type) || Number(a.id) - Number(b.id));
            const service = createNotificationService(createNotificationRepository(pool, run));
            for (const event of events) await service.emit(event.type, event.id, [event.userId], event.eventId);
          }
        });
      });
    },
    async findClaimItemId(source, id) { const [[row]] = await source.run('SELECT item_id FROM claims WHERE claim_id=?', [id]); return row?.item_id; },
    async listClaims(source, options) {
      const where = [], values = [];
      for (const [field, column] of [['status', 'c.status'], ['itemId', 'c.item_id'], ['claimantId', 'c.claimant_id']]) if (options[field] !== undefined) { where.push(`${column}=?`); values.push(options[field]); }
      if (options.keyword) { const like = likePattern(options.keyword); where.push('(i.title LIKE ? OR claimant.full_name LIKE ?)'); values.push(like, like); }
      const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
      const joins = 'FROM claims c JOIN items i ON i.item_id=c.item_id JOIN users claimant ON claimant.user_id=c.claimant_id JOIN users owner ON owner.user_id=i.user_id LEFT JOIN categories cat ON cat.category_id=i.category_id';
      const [[count]] = await source.run(`SELECT COUNT(*) AS total ${joins}${clause}`, values);
      const order = options.sort === 'oldest' ? 'ASC' : 'DESC';
      const [rows] = await source.run(`SELECT ${summaryColumns},i.user_id AS item_user_id,i.title AS item_title,i.type AS item_type,i.status AS item_status,
        claimant.full_name AS claimant_name,owner.full_name AS owner_name,cat.name AS category_name,
        (SELECT im.image_url FROM item_images im WHERE im.item_id=i.item_id ORDER BY im.image_id LIMIT 1) AS item_image_url
        ${joins}${clause} ORDER BY c.submitted_at ${order},c.claim_id ${order} LIMIT ? OFFSET ?`, [...values, options.limit, (options.page - 1) * options.limit]);
      return { rows, total: count.total };
    },
    async activityLogs(source, options) {
      const where = [`l.action IN (${businessActions.map(() => '?').join(',')})`, `l.entity_type IN (${businessEntities.map(() => '?').join(',')})`], values = [...businessActions, ...businessEntities];
      for (const [field, column] of [['action', 'l.action'], ['entityType', 'l.entity_type'], ['entityId', 'l.entity_id'], ['actorId', 'l.user_id']]) if (options[field] !== undefined) { where.push(`${column}=?`); values.push(options[field]); }
      // Without utcOffset the days are UTC days, as before.
      if (options.dateFrom) { where.push('l.created_at>=?'); values.push(utcBoundary(options.dateFrom, 0, options.utcOffset)); }
      if (options.dateTo) { where.push('l.created_at<=?'); values.push(utcBoundary(options.dateTo, 86399, options.utcOffset)); }
      if (options.keyword) { const like = likePattern(options.keyword); where.push(`(actor.full_name LIKE ? OR ${logTarget} LIKE ?)`); values.push(like, like); }
      const clause = ` WHERE ${where.join(' AND ')}`;
      const [[count]] = await source.run(`SELECT COUNT(*) AS total ${logJoins}${clause}`, values);
      const order = options.sort === 'oldest' ? 'ASC' : 'DESC';
      const [rows] = await source.run(`SELECT l.log_id,l.user_id,l.action,l.entity_type,l.entity_id,l.details,l.created_at,
        actor.full_name AS actor_name,${logTarget} AS target_title,tc.item_id AS target_item_id
        ${logJoins}${clause} ORDER BY l.created_at ${order},l.log_id ${order} LIMIT ? OFFSET ?`, [...values, options.limit, (options.page - 1) * options.limit]);
      return { rows, total: count.total };
    }
  };
}
