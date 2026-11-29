import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Icon } from "./Icon";
import { useAuth } from "../lib/auth";
import { useChat } from "../lib/chat";
import { useNotifications } from "../lib/notifications";
import { useResource } from "../lib/hooks";
import type { UserStats } from "../lib/types";

type IconName = Parameters<typeof Icon>[0]["name"];
type Tone = "alert" | "unread" | "count";
const GROUPS: {
  label?: string;
  links: { to: string; icon: IconName; label: string }[];
}[] = [
  { links: [{ to: "/ho-so", icon: "grid", label: "Tổng quan" }] },
  {
    label: "Đồ vật",
    links: [
      { to: "/bai-dang-cua-toi", icon: "box", label: "Đồ của tôi" },
      { to: "/yeu-cau-cua-toi", icon: "shield", label: "Yêu cầu nhận đồ" },
      { to: "/da-luu", icon: "heart", label: "Đã lưu" },
    ],
  },
  {
    label: "Liên lạc",
    links: [
      { to: "/tin-nhan", icon: "message", label: "Tin nhắn" },
      { to: "/thong-bao", icon: "bell", label: "Thông báo" },
    ],
  },
  {
    label: "Khác",
    links: [{ to: "/bao-cao-cua-toi", icon: "flag", label: "Báo cáo của tôi" }],
  },
];

export const initial = (name?: string | null) =>
  (name || "?").trim().slice(0, 1).toLocaleUpperCase("vi");

/** Sidebar layout shared by every page in the personal area. */
export function AccountShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const navigationId = useId();
  const navigationToggle = useRef<HTMLButtonElement>(null);
  const messaging = location.pathname === "/tin-nhan";
  const currentLabel =
    GROUPS.flatMap((group) => group.links).find(
      (link) => link.to === location.pathname,
    )?.label ?? "Cài đặt tài khoản";
  useEffect(() => setNavigationOpen(false), [location.pathname]);
  const chat = useChat();
  const notifications = useNotifications();
  const stats = useResource<UserStats>("/users/me/stats", {}, chat.revision);
  const totals = stats.data?.data;
  const badges: Record<string, [number, Tone]> = {
    "/bai-dang-cua-toi": [totals?.incomingPendingClaims ?? 0, "alert"],
    "/da-luu": [totals?.savedItems ?? 0, "count"],
    "/tin-nhan": [chat.unread, "unread"],
    "/thong-bao": [notifications.count, "unread"],
  };
  return (
    <div
      className={`account-page acc-layout${messaging ? " acc-messaging" : ""}`}
    >
      <aside
        className={`acc-side${navigationOpen ? " acc-side-open" : ""}`}
        aria-label="Khu tài khoản"
        onKeyDown={(event) => {
          if (event.key === "Escape" && navigationOpen) {
            setNavigationOpen(false);
            navigationToggle.current?.focus();
          }
        }}
      >
        <button
          ref={navigationToggle}
          type="button"
          className="acc-mobile-toggle"
          aria-expanded={navigationOpen}
          aria-controls={navigationId}
          onClick={() => setNavigationOpen((value) => !value)}
        >
          <Icon name="user" />
          <span>
            <small>Khu tài khoản</small>
            <strong>{currentLabel}</strong>
          </span>
          <Icon name={navigationOpen ? "close" : "chevron"} />
        </button>
        <div className="acc-profile">
          <span className="avatar" aria-hidden="true">
            {initial(user?.fullName)}
          </span>
          <div>
            <strong>{user?.fullName}</strong>
            <small>
              {user?.email}
              {user?.role === "ADMIN" && " · Quản trị viên"}
            </small>
          </div>
        </div>
        <nav id={navigationId} className="acc-nav" aria-label="Mục tài khoản">
          {GROUPS.map((group, index) => (
            <div className="acc-group" key={group.label ?? index}>
              {group.label && (
                <span className="acc-group-label">{group.label}</span>
              )}
              {group.links.map((link) => {
                const [count, tone] = badges[link.to] ?? [0, "count"];
                return (
                  <NavLink key={link.to} to={link.to} end>
                    <Icon name={link.icon} width="18" height="18" />
                    <span>{link.label}</span>
                    {count > 0 && (
                      <b
                        className={`acc-badge ${tone}`}
                        aria-label={
                          tone === "alert"
                            ? `${count} việc cần làm`
                            : tone === "unread"
                              ? `${count} chưa đọc`
                              : `${count} mục`
                        }
                      >
                        {count > 99 ? "99+" : count}
                      </b>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
          <NavLink className="acc-settings" to="/ho-so/cai-dat" end>
            <Icon name="cog" width="18" height="18" />
            <span>Cài đặt tài khoản</span>
          </NavLink>
        </nav>
      </aside>
      <div className="account-content acc-main">{children}</div>
    </div>
  );
}

/** Title row used at the top of every account page. */
export function AccountHeader({
  title,
  lead,
  action,
}: {
  title: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="acc-header">
      <div>
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
      </div>
      {action && <div className="acc-header-action">{action}</div>}
    </header>
  );
}

export interface SegmentOption {
  key: string;
  label: string;
  count?: number;
  /** Red count: something is waiting for the user. */
  alert?: boolean;
}
/** Filter bar: white pill group, active option in ink. */
export function Segment({
  label,
  options,
  value,
  onChange,
  tabs = false,
  className = "",
}: {
  label: string;
  options: SegmentOption[];
  value: string;
  onChange: (key: string) => void;
  /** Use tab semantics when the options switch between views, not filters. */
  tabs?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`acc-segment ${className}`}
      role={tabs ? "tablist" : "group"}
      aria-label={label}
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key || "all"}
            type="button"
            role={tabs ? "tab" : undefined}
            aria-selected={tabs ? active : undefined}
            aria-pressed={tabs ? undefined : active}
            onClick={() => onChange(option.key)}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={`acc-pill${option.alert ? " alert" : ""}`}>
                {option.count > 99 ? "99+" : option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Small "⋯" button that opens a list of secondary actions. */
export function MoreMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const location = useLocation();
  useEffect(() => setOpen(false), [location.key]);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !box.current?.contains(event.target as Node)
      ) {
        setOpen(false);
        if (event instanceof KeyboardEvent)
          box.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="acc-more" ref={box}>
      <button
        type="button"
        className="acc-more-button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      <div
        id={id}
        className="acc-more-list"
        hidden={!open}
        onClick={(event) => {
          // Close after picking a link; buttons that open dialogs close it too.
          if ((event.target as HTMLElement).closest("a,button")) setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Link back to the item, opening in the same tab. */
export function ItemLink({ id, title }: { id: number; title: string }) {
  return (
    <Link className="acc-item-link" to={`/do-vat/${id}`}>
      {title}
      <Icon name="external" width="14" height="14" />
    </Link>
  );
}
