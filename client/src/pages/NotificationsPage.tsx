import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  notificationRoute,
  navigableNotifications,
  type NotificationTarget,
} from "../lib/notification-navigation";
import { notificationText } from "../lib/notification-text";
import { api, errorText, invalidate } from "../lib/api";
import { useResource } from "../lib/hooks";
import { useNotifications } from "../lib/notifications";
import { dayLabel, rowTime } from "../lib/time";
import type { Notification } from "../lib/extended-types";
import { AccountHeader, Segment } from "../components/AccountShell";
import {
  Button,
  EmptyState,
  ErrorState,
  Loading,
  Pagination,
  useToast,
} from "../components/ui";

export function NotificationsPage() {
  const navigate = useNavigate();
  async function open(notification: Notification) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const { data } = await api<NotificationTarget>(
        `/notifications/${notification.id}/target`,
      );
      navigate(notificationRoute(data, notification.id));
    } catch (error) {
      setError(errorText(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const [params, setParams] = useSearchParams();
  const notifications = useNotifications();
  useEffect(() => {
    notifications.refresh();
  }, [notifications.refresh]);
  const filter = params.get("loc") || "";
  const result = useResource<Notification[]>(
    "/notifications",
    { page: params.get("page") || "1", limit: 15, filter: filter || undefined },
    notifications.revision,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const toast = useToast();
  async function mark(id?: number) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api(id ? `/notifications/${id}/read` : "/notifications/read-all", {
        method: "PATCH",
      });
      toast(
        id
          ? "Đã đánh dấu thông báo là đã đọc."
          : "Đã đánh dấu tất cả là đã đọc.",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
      invalidate();
    }
  }
  return (
    <section className="page-section">
      <AccountHeader
        title="Thông báo"
        lead={
          notifications.error
            ? "Chưa tải được số thông báo chưa đọc."
            : notifications.loading
              ? "Đang tải số thông báo…"
              : notifications.count
                ? `Bạn có ${notifications.count} thông báo chưa đọc.`
                : "Bạn đã đọc hết thông báo."
        }
        action={
          <Button
            variant="secondary"
            disabled={
              busy || notifications.loading || notifications.count === 0
            }
            onClick={() => void mark()}
          >
            <Icon name="check" width="17" height="17" /> Đánh dấu tất cả đã đọc
          </Button>
        }
      />
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      <div className="acc-toolbar">
        <Segment
          tabs
          label="Lọc thông báo"
          value={filter}
          onChange={(key) => setParams(key ? { loc: key } : {})}
          options={NOTIFICATION_TABS.map(([key, label]) => ({
            key,
            label,
            count:
              key === "unread" && notifications.count > 0
                ? notifications.count
                : undefined,
          }))}
        />
      </div>
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : result.data?.data.length ? (
        <div className="acc-card acc-notices">
          {groupByDay(result.data.data).map(([label, rows]) => (
            <section key={label} aria-label={label}>
              <h2>{label}</h2>
              {rows.map((notification) => (
                <NoticeRow
                  key={notification.id}
                  notification={notification}
                  busy={busy}
                  open={() => void open(notification)}
                  mark={() => void mark(notification.id)}
                />
              ))}
            </section>
          ))}
        </div>
      ) : (
        <EmptyState
          title={
            filter
              ? "Không có thông báo trong mục này"
              : "Bạn chưa có thông báo"
          }
        />
      )}
      <Pagination
        data={result.data?.pagination}
        change={(page) =>
          setParams(
            filter
              ? { loc: filter, page: String(page) }
              : { page: String(page) },
          )
        }
      />
    </section>
  );
}

function NoticeRow({
  notification,
  busy,
  open,
  mark,
}: {
  notification: Notification;
  busy: boolean;
  open: () => void;
  mark: () => void;
}) {
  const look = notificationLook(notification.type);
  const text = notificationText(notification);
  const navigable = navigableNotifications.has(notification.type);
  const unread = !notification.isRead;
  const body = (
    <>
      <span className={`acc-notice-icon ${look.tone}`} aria-hidden="true">
        <Icon name={look.icon} width="18" height="18" />
      </span>
      <span className="acc-notice-text">
        <span className="acc-notice-main">
          {text.parts.map((part, index) =>
            part.strong ? (
              <strong key={index}>{part.text}</strong>
            ) : (
              <span key={index}>{part.text}</span>
            ),
          )}
        </span>
        {text.sub && <small>{text.sub}</small>}
      </span>
      <time dateTime={notification.createdAt}>
        {rowTime(notification.createdAt)}
      </time>
    </>
  );
  return (
    <article
      data-notification-id={notification.id}
      className={`acc-notice${unread ? " unread" : ""}`}
    >
      {navigable ? (
        <button
          type="button"
          className="acc-notice-open"
          disabled={busy}
          onClick={open}
        >
          {body}
        </button>
      ) : unread ? (
        // Rows without a destination are marked read when opened.
        <button
          type="button"
          className="acc-notice-open"
          disabled={busy}
          onClick={mark}
        >
          {body}
        </button>
      ) : (
        <div className="acc-notice-open">{body}</div>
      )}
      {unread ? (
        <button
          type="button"
          className="acc-notice-dot"
          disabled={busy}
          aria-label="Đánh dấu đã đọc"
          title="Đánh dấu đã đọc"
          onClick={mark}
        >
          <i aria-hidden="true" />
        </button>
      ) : (
        <span className="acc-notice-dot read">
          <span className="sr-only">Đã đọc</span>
        </span>
      )}
    </article>
  );
}

const NOTIFICATION_TABS = [
  ["", "Tất cả"],
  ["unread", "Chưa đọc"],
  ["match", "AI ghép cặp"],
  ["claim", "Yêu cầu & trao đồ"],
  ["system", "Hệ thống"],
] as const;
function notificationLook(type: string): {
  icon: "sparkle" | "shield" | "check" | "close" | "flag" | "bell";
  tone: string;
} {
  if (type === "NEW_MATCH" || type === "AI_VISUAL_SIMILAR_ITEM")
    return { icon: "sparkle", tone: "violet" };
  if (type === "CLAIM_APPROVED" || type === "CLAIM_COMPLETED")
    return { icon: "check", tone: "green" };
  if (type === "CLAIM_REJECTED") return { icon: "close", tone: "red" };
  if (type.startsWith("CLAIM") || type === "NEW_CLAIM")
    return { icon: "shield", tone: "amber" };
  if (type.startsWith("REPORT")) return { icon: "flag", tone: "blue" };
  return { icon: "bell", tone: "blue" };
}
function groupByDay(rows: Notification[]) {
  const groups: [string, Notification[]][] = [];
  for (const row of rows) {
    const label = dayLabel(row.createdAt);
    const last = groups.at(-1);
    if (last && last[0] === label) last[1].push(row);
    else groups.push([label, [row]]);
  }
  return groups;
}
