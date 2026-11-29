import { query } from '../config/db.js';
import { hiddenItemSql } from '../utils/item-visibility.js';
import { apiId } from '../utils/workflow-dto.js';

export function createNotificationRepository(pool, execute = (sql, values = []) => query(pool, sql, values)) {
  return {
    async insert(userId, type, message, eventKey) {
      try {
        await execute('INSERT INTO notifications (user_id, type, message, event_key, is_read, created_at) VALUES (?, ?, ?, ?, FALSE, UTC_TIMESTAMP())', [userId, type, message, eventKey]);
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY' || !/uq_notifications_user_event/.test(error.sqlMessage ?? '')) throw error;
      }
    },
    async list(userId, { page, limit, filter }) {
      // Groups mirror the tabs on the notifications page.
      const match = "type IN ('NEW_MATCH','AI_VISUAL_SIMILAR_ITEM')", claim = "type LIKE 'CLAIM%'";
      const extra = { unread: ' AND is_read=FALSE', match: ` AND ${match}`, claim: ` AND ${claim}`, system: ` AND NOT ${match} AND NOT ${claim}` }[filter] ?? '';
      const [[count]] = await execute(`SELECT COUNT(*) AS total FROM notifications WHERE user_id=?${extra}`, [userId]);
      const [rows] = await execute(`SELECT notification_id, type, message, event_key, is_read, created_at FROM notifications WHERE user_id=?${extra} ORDER BY created_at DESC, notification_id DESC LIMIT ? OFFSET ?`, [userId, limit, (page - 1) * limit]);
      return { rows, total: count.total };
    },
    /**
     * Display context for a page of notifications, keyed by notification id.
     * Only the recipient's own Claims/Items are read; the other side of an AI match is
     * named only while that post is public.
     */
    async contexts(userId, rows) {
      const result = new Map(), byClaim = new Map(), byItem = new Map(), byMatch = new Map(), byAlert = new Map();
      const add = (map, key, id) => map.set(key, [...(map.get(key) ?? []), String(id)]);
      for (const row of rows) {
        const key = /^([A-Z_]+):([1-9][0-9]*)(?::[0-9]+)?$/.exec(row.event_key ?? '');
        if (row.type === 'AI_VISUAL_SIMILAR_ITEM' && row.event_key) add(byAlert, row.event_key, row.notification_id);
        else if (!key || key[1] !== row.type) continue;
        else if (row.type === 'NEW_MATCH') add(byMatch, key[2], row.notification_id);
        else if (row.type.startsWith('ITEM_')) add(byItem, key[2], row.notification_id);
        else if (row.type === 'NEW_CLAIM' || row.type.startsWith('CLAIM_')) add(byClaim, key[2], row.notification_id);
      }
      const marks = (values) => values.map(() => '?').join(',');
      const type = new Map(rows.map((row) => [String(row.notification_id), row.type]));
      if (byClaim.size) {
        const ids = [...byClaim.keys()];
        const [found] = await execute(`SELECT c.claim_id, i.title, claimant.full_name claimant_name, owner.full_name owner_name
          FROM claims c JOIN items i ON i.item_id=c.item_id JOIN users claimant ON claimant.user_id=c.claimant_id JOIN users owner ON owner.user_id=i.user_id
          WHERE c.claim_id IN (${marks(ids)}) AND (c.claimant_id=? OR i.user_id=?)`, [...ids, userId, userId]);
        for (const row of found) for (const id of byClaim.get(String(row.claim_id)) ?? [])
          result.set(id, { itemTitle: row.title, actorName: type.get(id) === 'NEW_CLAIM' ? row.claimant_name : row.owner_name });
      }
      if (byItem.size) {
        const ids = [...byItem.keys()];
        const [found] = await execute(`SELECT item_id, title FROM items WHERE item_id IN (${marks(ids)}) AND user_id=?`, [...ids, userId]);
        for (const row of found) for (const id of byItem.get(String(row.item_id)) ?? []) result.set(id, { itemTitle: row.title });
      }
      // One query shape for both AI sources; `pair_key` is what the notification references.
      const pairs = async (table, keyColumn, keys, recipientFilter) => {
        const [found] = await execute(`SELECT m.${keyColumn} pair_key, l.user_id lost_owner, l.title lost_title, f.title found_title,
          ll.name lost_location, fl.name found_location, ${hiddenItemSql('l.item_id')} lost_hidden, ${hiddenItemSql('f.item_id')} found_hidden
          FROM ${table} m JOIN items l ON l.item_id=m.lost_item_id JOIN items f ON f.item_id=m.found_item_id
          JOIN locations ll ON ll.location_id=l.location_id JOIN locations fl ON fl.location_id=f.location_id
          WHERE m.${keyColumn} IN (${marks(keys)})${recipientFilter ? ' AND m.recipient_id=?' : ''} AND (l.user_id=? OR f.user_id=?)`,
        [...keys, ...(recipientFilter ? [userId] : []), userId, userId]);
        return found;
      };
      const describe = (row) => {
        const mine = String(row.lost_owner) === String(userId);
        const otherHidden = Number(mine ? row.found_hidden : row.lost_hidden);
        return {
          itemTitle: mine ? row.lost_title : row.found_title,
          matchTitle: otherHidden ? null : mine ? row.found_title : row.lost_title,
          matchLocation: otherHidden ? null : mine ? row.found_location : row.lost_location
        };
      };
      if (byMatch.size)
        for (const row of await pairs('matches', 'match_id', [...byMatch.keys()], false))
          for (const id of byMatch.get(String(row.pair_key)) ?? []) result.set(id, describe(row));
      if (byAlert.size)
        for (const row of await pairs('ai_visual_pair_alerts', 'event_key', [...byAlert.keys()], true))
          for (const id of byAlert.get(String(row.pair_key)) ?? []) result.set(id, describe(row));
      return result;
    },
    async resolveTarget(userId,id) {
      const [[notice]]=await execute('SELECT type,event_key FROM notifications WHERE notification_id=? AND user_id=?',[id,userId]);
      if(!notice)return;
      const active="('OPEN','CLAIM_PENDING','CLAIMED')";
      if(notice.type==='NEW_MATCH'||notice.type==='AI_VISUAL_SIMILAR_ITEM') {
        let from,values;
        if(notice.type==='NEW_MATCH') {
          const match=/^NEW_MATCH:([1-9][0-9]*)$/.exec(notice.event_key??'');if(!match)return;
          from='matches m';values=[userId,match[1],userId,userId];
        } else {from='ai_visual_pair_alerts m';values=[userId,notice.event_key,userId,userId];}
        const condition=notice.type==='NEW_MATCH'?'m.match_id=? AND m.match_score>=50':'m.event_key=? AND m.recipient_id='+ '?';
        if(notice.type!=='NEW_MATCH')values.splice(2,0,userId);
        const [[row]]=await execute(`SELECT CASE WHEN l.user_id=? THEN l.item_id ELSE f.item_id END item_id
          FROM ${from} JOIN items l ON l.item_id=m.lost_item_id JOIN items f ON f.item_id=m.found_item_id
          JOIN users lu ON lu.user_id=l.user_id AND lu.account_status='ACTIVE' JOIN users fu ON fu.user_id=f.user_id AND fu.account_status='ACTIVE'
          WHERE ${condition} AND (l.user_id=? OR f.user_id=?) AND l.type='LOST' AND f.type='FOUND'
          AND l.status IN ${active} AND f.status IN ${active} AND ${hiddenItemSql('l.item_id')}=0 AND ${hiddenItemSql('f.item_id')}=0`,values);
        if(row)return {kind:'SUGGESTIONS',itemId:apiId(row.item_id)};
        return;
      }
      const event=/^(NEW_CLAIM|CLAIM_APPROVED|CLAIM_REJECTED|CLAIM_COMPLETED):([1-9][0-9]*)$/.exec(notice.event_key??'');
      if(!event||event[1]!==notice.type)return;
      const [[claim]]=await execute(`SELECT c.claim_id,c.claimant_id,c.status,i.item_id,i.user_id,i.status item_status,${hiddenItemSql()} hidden,
        owner.account_status owner_status FROM claims c JOIN items i ON i.item_id=c.item_id AND i.type='FOUND' JOIN users owner ON owner.user_id=i.user_id
        WHERE c.claim_id=? AND (c.claimant_id=? OR i.user_id=?)`,[event[2],userId,userId]);
      if(!claim)return;
      if(notice.type==='NEW_CLAIM') {
        if(String(claim.user_id)!==String(userId))return;
        return {kind:'RECEIVED_CLAIM',itemId:apiId(claim.item_id),claimId:apiId(claim.claim_id)};
      }
      if(String(claim.claimant_id)!==String(userId))return;
      if(notice.type==='CLAIM_APPROVED'&&claim.status==='APPROVED'&&claim.item_status==='CLAIMED'&&!Number(claim.hidden)&&claim.owner_status==='ACTIVE')
        return {kind:'CLAIM_CONTACT',itemId:apiId(claim.item_id),claimId:apiId(claim.claim_id)};
      const [[position]]=await execute('SELECT COUNT(*) total FROM claims c JOIN claims target ON target.claim_id=? WHERE c.claimant_id=? AND (c.submitted_at>target.submitted_at OR (c.submitted_at=target.submitted_at AND c.claim_id>target.claim_id))',[claim.claim_id,userId]);
      return {kind:'CLAIM_HISTORY',claimId:apiId(claim.claim_id),page:Math.floor(Number(position.total)/10)+1};
    },
    async owner(id) { const [[row]] = await execute('SELECT user_id FROM notifications WHERE notification_id=?', [id]); return row?.user_id; },
    async markRead(userId, id) { await execute('UPDATE notifications SET is_read=TRUE WHERE notification_id=? AND user_id=? AND is_read=FALSE', [id, userId]); },
    async markAll(userId) { await execute('UPDATE notifications SET is_read=TRUE WHERE user_id=? AND is_read=FALSE', [userId]); },
    async unread(userId) { const [[row]] = await execute('SELECT COUNT(*) AS total FROM notifications WHERE user_id=? AND is_read=FALSE', [userId]); return row.total; }
  };
}
