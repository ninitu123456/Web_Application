import { query, transaction, databaseTimeout } from '../config/db.js';

import { createAdminModerationRepository, logJoins, logTarget } from './admin-moderation.repository.js';
import { bumpAiVisualCatalogRevision } from '../ai-visual/catalog-revision.js';
import { lockActiveAdmin } from './admin-actor.js';
const userColumns = 'u.user_id, u.full_name, u.email, u.account_status, u.created_at, u.updated_at, r.name AS role';
// Activity counters shown in the admin user list and detail panel.
const userStatColumns = `(SELECT COUNT(*) FROM items WHERE user_id = u.user_id) AS item_count,
  (SELECT COUNT(*) FROM claims WHERE claimant_id = u.user_id) AS claim_count,
  (SELECT COUNT(*) FROM reports rp WHERE rp.reported_user_id = u.user_id OR rp.item_id IN (SELECT item_id FROM items WHERE user_id = u.user_id)) AS report_count`;
const tableConfig = { categories: { table: 'categories', id: 'category_id', entity: 'CATEGORY' }, locations: { table: 'locations', id: 'location_id', entity: 'LOCATION' } };
export function createAdminRepository(pool, execute = (sql, values = []) => query(pool, sql, values)) {
  const repo = {
    moderation: createAdminModerationRepository(pool),
    withTransaction(operation) {
      return transaction(pool, (connection) => operation(createAdminRepository(pool, (sql, values = []) => connection.query({ sql, timeout: databaseTimeout }, values))));
    },
    async itemCounts(ids) {
      if (!ids.length) return [];
      const marks = ids.map(() => '?').join(',');
      const [rows] = await execute(`SELECT i.item_id,
        (SELECT COUNT(*) FROM item_views v WHERE v.item_id = i.item_id) AS views,
        (SELECT COUNT(*) FROM reports r WHERE r.item_id = i.item_id) AS reports,
        (SELECT full_name FROM users u WHERE u.user_id = i.user_id) AS owner_name
        FROM items i WHERE i.item_id IN (${marks})`, ids);
      return rows;
    },
    async queue() {
      const [[row]] = await execute(`SELECT
        (SELECT COUNT(*) FROM reports WHERE status IN ('PENDING','REVIEWING')) AS reports,
        (SELECT COUNT(*) FROM claim_handovers WHERE disputed_at IS NOT NULL AND dispute_resolved_at IS NULL) AS disputes,
        (SELECT COUNT(*) FROM contact_messages WHERE status='NEW') AS contacts`);
      return row;
    },
    async dashboard(days = 30) {
      const window = [7, 30, 90].includes(days) ? days : 30;
      const [[users]] = await execute("SELECT COUNT(*) AS total, SUM(u.account_status='ACTIVE') AS active, SUM(u.account_status='SUSPENDED') AS suspended, SUM(r.name='ADMIN') AS admins FROM users u JOIN roles r ON r.role_id=u.role_id");
      const [[items]] = await execute(`SELECT COUNT(*) AS total, SUM(type='LOST') AS lost, SUM(type='FOUND') AS found, SUM(status='RETURNED') AS returned,
        (SELECT COUNT(DISTINCT item_id) FROM reports WHERE item_id IS NOT NULL AND status IN ('PENDING','REVIEWING')) AS reported FROM items`);
      const [[claims]] = await execute('SELECT COUNT(*) AS total FROM claims');
      const [[matches]] = await execute('SELECT COUNT(*) AS total FROM matches');
      const [[reports]] = await execute('SELECT COUNT(*) AS total FROM reports');
      const [itemStatuses] = await execute('SELECT status, COUNT(*) AS total FROM items GROUP BY status');
      const [claimStatuses] = await execute('SELECT status, COUNT(*) AS total FROM claims GROUP BY status');
      const [reportStatuses] = await execute('SELECT status, COUNT(*) AS total FROM reports GROUP BY status');
      const [categories] = await execute('SELECT c.category_id AS id, c.name, COUNT(i.item_id) AS total FROM categories c LEFT JOIN items i ON i.category_id=c.category_id GROUP BY c.category_id, c.name ORDER BY total DESC, c.name LIMIT 20');
      const [recentActivity] = await execute(`SELECT DATE(created_at) AS date, COUNT(*) AS total FROM activity_logs WHERE created_at >= UTC_DATE() - INTERVAL ${window - 1} DAY GROUP BY DATE(created_at) ORDER BY date`);
      const [monthly] = await execute("SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, SUM(type='LOST') AS lost, SUM(type='FOUND') AS found FROM items WHERE created_at >= DATE_FORMAT(UTC_DATE() - INTERVAL 11 MONTH, '%Y-%m-01') GROUP BY month ORDER BY month");
      const [[growth]] = await execute(`SELECT
        (SELECT COUNT(*) FROM users WHERE created_at >= UTC_TIMESTAMP() - INTERVAL ${window} DAY) AS users_30,
        (SELECT COUNT(*) FROM items WHERE created_at >= UTC_TIMESTAMP() - INTERVAL ${window} DAY) AS items_30,
        (SELECT COUNT(*) FROM items WHERE type='LOST' AND created_at >= UTC_TIMESTAMP() - INTERVAL ${window} DAY) AS lost_30,
        (SELECT COUNT(*) FROM items WHERE type='FOUND' AND created_at >= UTC_TIMESTAMP() - INTERVAL ${window} DAY) AS found_30,
        (SELECT COUNT(*) FROM items WHERE created_at >= UTC_TIMESTAMP() - INTERVAL ${window * 2} DAY AND created_at < UTC_TIMESTAMP() - INTERVAL ${window} DAY) AS items_prev_30,
        (SELECT COUNT(*) FROM claims WHERE completed_at >= UTC_TIMESTAMP() - INTERVAL ${window} DAY) AS returned_30`);
      const [[queue]] = await execute(`SELECT
        (SELECT COUNT(*) FROM reports WHERE status IN ('PENDING','REVIEWING')) AS reports,
        (SELECT COUNT(*) FROM reports WHERE status='PENDING' AND created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY) AS reports_overdue,
        (SELECT COUNT(*) FROM claim_handovers WHERE disputed_at IS NOT NULL AND dispute_resolved_at IS NULL) AS disputes,
        (SELECT COUNT(*) FROM contact_messages WHERE status='NEW') AS contacts`);
      const [recentLogs] = await execute(`SELECT l.log_id, l.action, l.entity_type, l.entity_id, l.created_at, actor.full_name AS actor_name, ${logTarget} AS target_title
        ${logJoins} ORDER BY l.created_at DESC, l.log_id DESC LIMIT 6`);
      return { users, items, claims: claims.total, matches: matches.total, reports: reports.total, itemStatuses, claimStatuses, reportStatuses, categories, recentActivity, monthly, growth, queue, recentLogs };
    },
    async listUsers(options) {
      const where = [], values = [];
      if (options.accountStatus) { where.push('u.account_status=?'); values.push(options.accountStatus); }
      if (options.role) { where.push('r.name=?'); values.push(options.role); }
      if (options.keyword) { where.push('(u.full_name LIKE ? OR u.email LIKE ?)'); const like = `%${options.keyword.replace(/[\\%_]/g, (c) => `\\${c}`)}%`; values.push(like, like); }
      const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
      const [[count]] = await execute(`SELECT COUNT(*) AS total FROM users u JOIN roles r ON r.role_id=u.role_id${clause}`, values);
      const [rows] = await execute(`SELECT ${userColumns}, ${userStatColumns} FROM users u JOIN roles r ON r.role_id=u.role_id${clause} ORDER BY u.created_at DESC, u.user_id DESC LIMIT ? OFFSET ?`, [...values, options.limit, (options.page - 1) * options.limit]);
      return { rows, total: Number(count.total) };
    },
    async findUser(id) { const [[row]] = await execute(`SELECT ${userColumns}, ${userStatColumns} FROM users u JOIN roles r ON r.role_id=u.role_id WHERE u.user_id=?`, [id]); return row; },
    async setUserStatus(actorId, id, status) {
      return repo.withTransaction(async (source) => {
        // Serialize all status writers BEFORE locking users. A current locking
        // read after waiting sees the preceding writer's committed decision.
        const [[adminRole]] = await source.run("SELECT role_id FROM roles WHERE name='ADMIN' FOR UPDATE");
        const [accounts] = await source.run(`SELECT ${userColumns} FROM users u JOIN roles r ON r.role_id=u.role_id WHERE u.role_id=? OR u.user_id IN (?, ?) ORDER BY u.user_id FOR UPDATE`, [adminRole.role_id, actorId, id]);
        const row = accounts.find((account) => String(account.user_id) === String(id));
        const actor = accounts.find((account) => String(account.user_id) === String(actorId));
        if (!row) return undefined;
        if (String(actorId) === String(id) && row.account_status !== status) return { selfChange: true };
        if (row.role === 'ADMIN' && row.account_status === 'ACTIVE' && status !== 'ACTIVE' &&
            accounts.filter((account) => account.role === 'ADMIN' && account.account_status === 'ACTIVE').length <= 1) return { lastAdmin: true };
        if (!actor || actor.role !== 'ADMIN' || actor.account_status !== 'ACTIVE') return { actorForbidden: true };
        if (row.account_status !== status) {
          await source.run('UPDATE users SET account_status=?, updated_at=UTC_TIMESTAMP() WHERE user_id=?', [status, id]);
          await bumpAiVisualCatalogRevision((sql, values = []) => source.run(sql, values));
          await source.run("INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, created_at) VALUES (?, 'USER_STATUS_CHANGED', 'USER', ?, ?, UTC_TIMESTAMP())", [actorId, id, JSON.stringify({ previousStatus: row.account_status, status })]);
        }
        return source.findUser(id);
      });
    },
    async listLookup(kind) {
      const cfg = tableConfig[kind];
      const [rows] = await execute(`SELECT ${cfg.id}, name, is_active FROM ${cfg.table} ORDER BY name, ${cfg.id}`);
      return rows;
    },
    async createLookup(actorId, kind, input) {
      const cfg = tableConfig[kind], entity = cfg.entity;
      return repo.withTransaction(async (source) => {
        await lockActiveAdmin(source.run, actorId);
        const [result] = await source.run(`INSERT INTO ${cfg.table} (name) VALUES (?)`, [input.name]);
        await source.run('INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP())', [actorId, `${entity}_CREATED`, entity, result.insertId, JSON.stringify({ name: input.name })]);
        const [[row]] = await source.run(`SELECT ${cfg.id}, name, is_active FROM ${cfg.table} WHERE ${cfg.id}=?`, [result.insertId]);
        return row;
      });
    },
    async updateLookup(actorId, kind, id, input, deactivate = false) {
      const cfg = tableConfig[kind], entity = cfg.entity;
      return repo.withTransaction(async (source) => {
        await lockActiveAdmin(source.run, actorId);
        const [[row]] = await source.run(`SELECT ${cfg.id}, name, is_active FROM ${cfg.table} WHERE ${cfg.id}=? FOR UPDATE`, [id]);
        if (!row) return undefined;
        const name = input.name ?? row.name;
        const active = deactivate ? false : input.isActive ?? Boolean(Number(row.is_active));
        if (name !== row.name || active !== Boolean(Number(row.is_active))) {
          await source.run(`UPDATE ${cfg.table} SET name=?, is_active=? WHERE ${cfg.id}=?`, [name, active, id]);
          const action = !active ? `${entity}_DISABLED` : `${entity}_UPDATED`;
          await source.run('INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP())', [actorId, action, entity, id, JSON.stringify({ name, isActive: active })]);
        }
        const [[updated]] = await source.run(`SELECT ${cfg.id}, name, is_active FROM ${cfg.table} WHERE ${cfg.id}=?`, [id]);
        return updated;
      });
    },
    async run(sql, values = []) { return execute(sql, values); }
  };
  return repo;
}

