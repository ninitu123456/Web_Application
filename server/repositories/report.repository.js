import { query, transaction, databaseTimeout } from '../config/db.js';
import { lockActiveAdmin } from './admin-actor.js';
import { hiddenItemSql } from '../utils/item-visibility.js';

const columns = 'report_id, reporter_id, target_type, item_id, reported_user_id, claim_id, reason, description, status, reviewed_by, reviewed_at, created_at';
export function createReportRepository(pool, execute = (sql, values = []) => query(pool, sql, values)) {
  return {
    withTransaction(operation) {
      return transaction(pool, (connection) => operation(createReportRepository(pool, (sql, values = []) => connection.query({ sql, timeout: databaseTimeout }, values))));
    },
    async target(type, id) {
      if (type === 'CLAIM') {
        const [[row]] = await execute('SELECT c.claimant_id, i.user_id FROM claims c JOIN items i ON i.item_id=c.item_id WHERE c.claim_id=?', [id]);
        return row;
      }
      const sql = type === 'ITEM' ? 'SELECT item_id FROM items WHERE item_id=?' : 'SELECT user_id FROM users WHERE user_id=?';
      const [[row]] = await execute(sql, [id]); return row;
    },
    async create(reporterId, input) {
      await execute("INSERT INTO reports (reporter_id, target_type, item_id, reported_user_id, claim_id, reason, description, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', UTC_TIMESTAMP())", [reporterId, input.targetType,
        input.targetType === 'ITEM' ? input.targetId : null, input.targetType === 'USER' ? input.targetId : null, input.targetType === 'CLAIM' ? input.targetId : null, input.reason, input.description ?? null]);
      const [[row]] = await execute(`SELECT ${columns} FROM reports WHERE report_id=LAST_INSERT_ID()`); return row;
    },
    async list(reporterId, options) {
      const where = [], values = [];
      if (reporterId != null) { where.push('reporter_id=?'); values.push(reporterId); }
      if (options.status) { where.push('status=?'); values.push(options.status); }
      // Reporter view groups statuses: still being handled vs. already decided.
      if (options.stage) where.push(options.stage === 'done' ? "status IN ('RESOLVED','DISMISSED')" : "status IN ('PENDING','REVIEWING')");
      const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
      const [[count]] = await execute(`SELECT COUNT(*) AS total FROM reports${clause}`, values);
      const [rows] = await execute(`SELECT ${columns} FROM reports${clause} ORDER BY created_at DESC, report_id DESC LIMIT ? OFFSET ?`, [...values, options.limit, (options.page - 1) * options.limit]);
      return { rows, total: count.total };
    },
    /**
     * Display names for report targets. The reporter's own list hides Items that were
     * taken down; the admin view (`admin: true`) sees them, plus status, owner and report count.
     */
    async targets(rows, { admin = false } = {}) {
      const visible = (column) => admin ? '' : ` AND ${hiddenItemSql(column)}=0`;
      const ids = (type, column) => [...new Set(rows.filter((row) => row.target_type === type).map((row) => String(row[column])))];
      const list = (values) => values.map(() => '?').join(',');
      const result = new Map();
      const items = ids('ITEM', 'item_id'), users = ids('USER', 'reported_user_id'), claims = ids('CLAIM', 'claim_id');
      if (items.length) {
        const extra = admin ? `, i.status, owner.full_name AS owner_name, (SELECT COUNT(*) FROM reports r WHERE r.item_id=i.item_id) AS report_count` : '';
        const [found] = await execute(`SELECT i.item_id, i.title, i.type, cat.name AS category_name, (SELECT im.image_url FROM item_images im WHERE im.item_id=i.item_id ORDER BY im.image_id LIMIT 1) AS image_url${extra}
          FROM items i JOIN categories cat ON cat.category_id=i.category_id JOIN users owner ON owner.user_id=i.user_id WHERE i.item_id IN (${list(items)})${visible('i.item_id')}`, items);
        for (const row of found) result.set(`ITEM:${row.item_id}`, { title: row.title, type: row.type, category: row.category_name, imageUrl: row.image_url ?? null,
          ...(admin ? { status: row.status, ownerName: row.owner_name, reportCount: Number(row.report_count) } : {}) });
      }
      if (users.length) {
        const [found] = await execute(`SELECT user_id, full_name FROM users WHERE user_id IN (${list(users)})`, users);
        for (const row of found) result.set(`USER:${row.user_id}`, { fullName: row.full_name });
      }
      if (claims.length) {
        const [found] = await execute(`SELECT c.claim_id, i.item_id, i.title FROM claims c JOIN items i ON i.item_id=c.item_id WHERE c.claim_id IN (${list(claims)})${visible('i.item_id')}`, claims);
        for (const row of found) result.set(`CLAIM:${row.claim_id}`, { itemTitle: row.title, itemId: Number(row.item_id) });
      }
      return result;
    },
    /** Reporter names keyed by user id (admin views). */
    async reporters(rows) {
      const ids = [...new Set(rows.map((row) => String(row.reporter_id)))];
      if (!ids.length) return new Map();
      const [found] = await execute(`SELECT user_id, full_name FROM users WHERE user_id IN (${ids.map(() => '?').join(',')})`, ids);
      return new Map(found.map((row) => [String(row.user_id), row.full_name]));
    },
    async findById(id) { const [[row]] = await execute(`SELECT ${columns} FROM reports WHERE report_id=?`, [id]); return row; },
    async findForUpdate(id) { const [[row]] = await execute(`SELECT ${columns} FROM reports WHERE report_id=? FOR UPDATE`, [id]); return row; },
    async update(id, from, to, reviewerId) {
      await lockActiveAdmin(execute, reviewerId);
      const [result] = await execute('UPDATE reports SET status=?, reviewed_by=?, reviewed_at=UTC_TIMESTAMP() WHERE report_id=? AND status=?', [to, reviewerId, id, from]); return result.affectedRows;
    },
    async audit(actorId, id, from, to) {
      await execute("INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, created_at) VALUES (?, 'REPORT_STATUS_CHANGED', 'REPORT', ?, ?, UTC_TIMESTAMP())", [actorId, id, JSON.stringify({ previousStatus: from, status: to })]);
    }
  };
}
