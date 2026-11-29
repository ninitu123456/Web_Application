function safeId(value) { const id = Number(value); if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Admin ID cannot be represented safely in the API'); return id; }
const timestamp = (value) => value instanceof Date ? value.toISOString() : value ?? null;
export function adminUserDto(row) {
  const dto = { id: safeId(row.user_id), fullName: row.full_name, email: row.email, role: row.role, accountStatus: row.account_status, createdAt: timestamp(row.created_at), updatedAt: timestamp(row.updated_at) };
  if (row.item_count !== undefined) dto.stats = { items: Number(row.item_count), claims: Number(row.claim_count ?? 0), reports: Number(row.report_count ?? 0) };
  return dto;
}
export function lookupDto(row, idColumn) { return { id: safeId(row[idColumn]), name: row.name, isActive: Boolean(Number(row.is_active)) }; }
export function dashboardNumber(value) { const number = Number(value ?? 0); if (!Number.isSafeInteger(number) || number < 0) throw new Error('Admin aggregate cannot be represented safely in the API'); return number; }

export const businessEntities = ['ITEM', 'CLAIM', 'USER', 'CATEGORY', 'LOCATION', 'REPORT', 'CONTACT'];
const transition = ['previousStatus', 'status'];
const actionDetails = {
  ITEM_HIDDEN: ['previousVisibility', 'visibility', 'reason', 'source'],
  ITEM_RESTORED: ['previousVisibility', 'visibility', 'reason', 'source'],
  ITEM_MODERATED_CLOSED: [...transition, 'reason', 'source', 'rejectedClaimCount'],
  CLAIM_ADMIN_RESOLVED: [...transition, 'itemId', 'decision', 'reason', 'source', 'autoRejectedClaimCount'],
  CLAIM_APPROVED: [...transition, 'itemId', 'source', 'decisionLogId'],
  CLAIM_REJECTED: [...transition, 'itemId', 'automatic', 'source', 'decisionLogId'],
  CLAIM_COMPLETED: [...transition, 'itemId'], USER_STATUS_CHANGED: transition, REPORT_STATUS_CHANGED: transition,
  CATEGORY_CREATED: [], CATEGORY_UPDATED: [], CATEGORY_DISABLED: [], LOCATION_CREATED: [], LOCATION_UPDATED: [], LOCATION_DISABLED: [],
  HANDOVER_PROPOSED: ['itemId'], HANDOVER_ACCEPTED: ['itemId'], HANDOVER_CONFIRMED: ['itemId', 'side'], HANDOVER_DISPUTED: ['itemId'], HANDOVER_DISPUTE_RESOLVED: [], CONTACT_HANDLED: []
};
export const businessActions = Object.keys(actionDetails);
export function adminClaimSummary(row) {
  return { id: safeId(row.claim_id), itemId: safeId(row.item_id), claimantId: safeId(row.claimant_id), status: row.status,
    submittedAt: timestamp(row.submitted_at), reviewedAt: timestamp(row.reviewed_at), completedAt: timestamp(row.completed_at) };
}
export function adminClaimDto(row) {
  const dto = { ...adminClaimSummary(row), item: { id: safeId(row.item_id), userId: safeId(row.item_user_id), title: row.item_title, type: row.item_type, status: row.item_status } };
  // Display names so the admin list never has to show database IDs.
  if (row.claimant_name !== undefined) dto.claimant = { id: safeId(row.claimant_id), fullName: row.claimant_name };
  if (row.owner_name !== undefined) dto.owner = { id: safeId(row.item_user_id), fullName: row.owner_name };
  if (row.category_name !== undefined) dto.item.category = row.category_name ?? null;
  if (row.item_image_url !== undefined) dto.item.imageUrl = row.item_image_url ?? null;
  return dto;
}
export function activityLogDto(row) {
  let raw = row.details;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = null; } }
  const details = {};
  for (const key of actionDetails[row.action] ?? []) {
    const value = raw?.[key];
    if (key === 'reason') { if (typeof value === 'string' && [...value].length <= 1000 && Buffer.byteLength(value) <= 4000) details[key] = value; }
    else if (key === 'automatic') { if (typeof value === 'boolean') details[key] = value; }
    else if (['itemId', 'decisionLogId'].includes(key)) { if (/^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value))) details[key] = safeId(value); }
    else if (key.endsWith('Count')) { if (Number.isSafeInteger(value) && value >= 0) details[key] = value; }
    else if (key === 'source') { if (['ADMIN_MODERATION', 'ADMIN_RESOLVE', 'ADMIN_VISIBILITY'].includes(value)) details[key] = value; }
    else if (['visibility', 'previousVisibility'].includes(key)) { if (['PUBLIC', 'HIDDEN'].includes(value)) details[key] = value; }
    else if (key === 'decision') { if (['APPROVE', 'REJECT'].includes(value)) details[key] = value; }
    else if (['OPEN', 'CLAIM_PENDING', 'CLAIMED', 'RETURNED', 'CLOSED', 'PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'ACTIVE', 'SUSPENDED', 'REVIEWING', 'RESOLVED', 'DISMISSED'].includes(value)) details[key] = value;
  }
  const dto = { id: safeId(row.log_id), actorId: row.user_id == null ? null : safeId(row.user_id), action: row.action, entityType: row.entity_type, entityId: row.entity_id == null ? null : safeId(row.entity_id), createdAt: timestamp(row.created_at), details };
  // Names for the log sentence; null when the account or record no longer exists.
  if (row.actor_name !== undefined) dto.actor = row.user_id != null && row.actor_name != null ? { id: safeId(row.user_id), fullName: row.actor_name } : null;
  if (row.target_title !== undefined) dto.target = row.target_title == null ? null
    : { type: row.entity_type, title: row.target_title, ...(row.target_item_id != null ? { itemId: safeId(row.target_item_id) } : {}) };
  return dto;
}
