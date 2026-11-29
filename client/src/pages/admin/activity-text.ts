export const ACTION_LABELS: Record<string, string> = {
  ITEM_HIDDEN: "Gỡ bài khỏi công khai",
  ITEM_RESTORED: "Khôi phục hiển thị bài",
  ITEM_MODERATED_CLOSED: "Đóng bài đăng",
  CLAIM_ADMIN_RESOLVED: "Giải quyết tranh chấp yêu cầu nhận đồ",
  CLAIM_APPROVED: "Chấp thuận yêu cầu nhận đồ",
  CLAIM_REJECTED: "Từ chối yêu cầu nhận đồ",
  CLAIM_COMPLETED: "Hoàn tất bàn giao",
  USER_STATUS_CHANGED: "Đổi trạng thái tài khoản",
  REPORT_STATUS_CHANGED: "Đổi trạng thái báo cáo",
  CATEGORY_CREATED: "Tạo danh mục",
  CATEGORY_UPDATED: "Cập nhật danh mục",
  CATEGORY_DISABLED: "Ngừng danh mục",
  LOCATION_CREATED: "Tạo địa điểm",
  LOCATION_UPDATED: "Cập nhật địa điểm",
  LOCATION_DISABLED: "Ngừng địa điểm",
  HANDOVER_PROPOSED: "Đề xuất lịch hẹn bàn giao",
  HANDOVER_ACCEPTED: "Chốt lịch hẹn bàn giao",
  HANDOVER_CONFIRMED: "Xác nhận bàn giao một phía",
  HANDOVER_DISPUTED: "Khiếu nại bàn giao",
  HANDOVER_DISPUTE_RESOLVED: "Đóng khiếu nại bàn giao",
  CONTACT_HANDLED: "Xử lý liên hệ",
};
export const ENTITY_LABELS: Record<string, string> = {
  ITEM: "Bài đăng",
  CLAIM: "Yêu cầu nhận đồ",
  USER: "Tài khoản",
  CATEGORY: "Danh mục",
  LOCATION: "Địa điểm",
  REPORT: "Báo cáo",
  CONTACT: "Liên hệ",
};
/** The verb phrase between the actor and the target name. */
const VERBS: Record<string, string> = {
  ITEM_HIDDEN: "gỡ khỏi công khai bài",
  ITEM_RESTORED: "khôi phục hiển thị bài",
  ITEM_MODERATED_CLOSED: "đóng bài",
  CLAIM_ADMIN_RESOLVED: "phân xử yêu cầu nhận",
  CLAIM_APPROVED: "chấp thuận yêu cầu nhận",
  CLAIM_REJECTED: "từ chối yêu cầu nhận",
  CLAIM_COMPLETED: "hoàn tất bàn giao",
  REPORT_STATUS_CHANGED: "cập nhật báo cáo",
  CATEGORY_CREATED: "tạo danh mục",
  CATEGORY_UPDATED: "cập nhật danh mục",
  CATEGORY_DISABLED: "ngừng dùng danh mục",
  LOCATION_CREATED: "tạo địa điểm",
  LOCATION_UPDATED: "cập nhật địa điểm",
  LOCATION_DISABLED: "ngừng dùng địa điểm",
  HANDOVER_PROPOSED: "đề xuất lịch hẹn bàn giao",
  HANDOVER_ACCEPTED: "chốt lịch hẹn bàn giao",
  HANDOVER_CONFIRMED: "xác nhận bàn giao",
  HANDOVER_DISPUTED: "báo sự cố bàn giao",
  HANDOVER_DISPUTE_RESOLVED: "đóng khiếu nại bàn giao",
  CONTACT_HANDLED: "xử lý thư liên hệ của",
};
export type ActivityTone = "amber" | "red" | "green" | "blue";
export interface ActivityLike {
  action: string;
  entityType: string;
  details?: Record<string, string | number | boolean>;
}
export function activityVerb(log: ActivityLike) {
  if (log.action === "USER_STATUS_CHANGED")
    return log.details?.status === "SUSPENDED"
      ? "đình chỉ tài khoản"
      : log.details?.status === "ACTIVE"
        ? "khôi phục tài khoản"
        : "đổi trạng thái tài khoản";
  return (
    VERBS[log.action] ??
    (ACTION_LABELS[log.action] || "thao tác trên").toLocaleLowerCase("vi")
  );
}
/** Icon colour: amber incidents, red refusals and closures, green approvals. */
export function activityTone(log: ActivityLike): ActivityTone {
  if (log.action === "HANDOVER_DISPUTED") return "amber";
  if (log.action === "USER_STATUS_CHANGED")
    return log.details?.status === "SUSPENDED" ? "red" : "green";
  if (
    [
      "CLAIM_REJECTED",
      "ITEM_MODERATED_CLOSED",
      "ITEM_HIDDEN",
      "CATEGORY_DISABLED",
      "LOCATION_DISABLED",
    ].includes(log.action)
  )
    return "red";
  if (
    [
      "CLAIM_APPROVED",
      "CLAIM_COMPLETED",
      "ITEM_RESTORED",
      "HANDOVER_DISPUTE_RESOLVED",
      "CONTACT_HANDLED",
    ].includes(log.action)
  )
    return "green";
  return "blue";
}
export const TONE_ICON = {
  amber: "alert",
  red: "close",
  green: "check",
  blue: "clock",
} as const;
/** Admin page for the record a log entry is about, if there is one. */
export function activityLink(log: {
  entityType: string;
  entityId: number | null;
  target?: { itemId?: number } | null;
}) {
  const id = log.entityId;
  switch (log.entityType) {
    case "ITEM":
      return id ? `/quan-tri/bai-dang/${id}` : null;
    case "CLAIM":
      return log.target?.itemId
        ? `/quan-tri/bai-dang/${log.target.itemId}`
        : null;
    case "USER":
      return id ? `/quan-tri/nguoi-dung/${id}` : null;
    case "REPORT":
      return id ? `/quan-tri/bao-cao/${id}` : null;
    case "CATEGORY":
      return "/quan-tri/danh-muc-dia-diem";
    case "LOCATION":
      return "/quan-tri/danh-muc-dia-diem?tab=locations";
    case "CONTACT":
      return "/quan-tri/lien-he?status=HANDLED";
    default:
      return null;
  }
}
