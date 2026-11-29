import type { ClaimStatus, ItemStatus, User } from "./types";
export interface Notification {
  id: number;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  /** Names for writing the sentence; null when the record is gone or private. */
  itemTitle?: string | null;
  actorName?: string | null;
  reason?: string | null;
  matchTitle?: string | null;
  matchLocation?: string | null;
}
export type ReportTarget = "ITEM" | "USER" | "CLAIM";
export type ReportStatus = "PENDING" | "REVIEWING" | "RESOLVED" | "DISMISSED";
export interface Report {
  id: number;
  reporterId: number;
  targetType: ReportTarget;
  targetId: number;
  reason: string;
  description: string | null;
  status: ReportStatus;
  reviewedBy: number | null;
  reviewedAt: string | null;
  createdAt: string;
  /** Null when the target is gone (or, for the reporter, hidden). */
  target?: ReportTargetSummary | null;
  /** Admin views only. */
  reporter?: { id: number; fullName: string } | null;
}
export type ReportTargetSummary = {
  title?: string;
  type?: "LOST" | "FOUND";
  category?: string | null;
  imageUrl?: string | null;
  fullName?: string;
  itemTitle?: string;
  itemId?: number;
  /** Admin views only. */
  status?: ItemStatus;
  ownerName?: string;
  reportCount?: number;
};
export interface AdminUser extends User {
  accountStatus: "ACTIVE" | "SUSPENDED";
  createdAt: string;
  updatedAt: string;
  stats?: { items: number; claims: number; reports: number };
}
export interface AdminQueue {
  reports: number;
  disputes: number;
  contacts: number;
}
export interface AdminLookup {
  id: number;
  name: string;
  isActive: boolean;
}
export interface AdminClaim {
  id: number;
  itemId: number;
  claimantId: number;
  status: ClaimStatus;
  submittedAt: string;
  reviewedAt: string | null;
  completedAt: string | null;
  item: {
    id: number;
    userId: number;
    title: string;
    type: "LOST" | "FOUND";
    status: ItemStatus;
    category?: string | null;
    imageUrl?: string | null;
  };
  claimant?: { id: number; fullName: string };
  owner?: { id: number; fullName: string };
}
export interface Dashboard {
  users: { total: number; active: number; suspended: number; admins?: number };
  items: {
    total: number;
    lost: number;
    found: number;
    returned: number;
    /** Items with a report still being handled. */
    reported?: number;
    byStatus: Record<ItemStatus, number>;
  };
  claims: { total: number; byStatus: Record<ClaimStatus, number> };
  matches: { total: number };
  reports: { total: number; byStatus: Record<ReportStatus, number> };
  categories: { id: number; name: string; count: number }[];
  recentActivity: { date: string; count: number }[];
  days?: number;
  monthlyItems?: { month: string; lost: number; found: number }[];
  growth?: {
    newUsers30: number;
    newItems30: number;
    newLost30?: number;
    newFound30?: number;
    newItemsPrevious30: number;
    returned30: number;
  };
  queue?: AdminQueue & { overdueReports: number };
  recentLogs?: {
    id: number;
    action: string;
    entityType: string;
    entityId: number | null;
    actorName: string | null;
    targetTitle?: string | null;
    createdAt: string;
  }[];
}
export interface ActivityLog {
  id: number;
  actorId: number | null;
  action: string;
  entityType: string;
  entityId: number | null;
  createdAt: string;
  details: Record<string, string | number | boolean>;
  /** Null when the account no longer exists or the action was automatic. */
  actor?: { id: number; fullName: string } | null;
  /** What the action was about; null when that record no longer exists. */
  target?: { type: string; title: string; itemId?: number } | null;
}
