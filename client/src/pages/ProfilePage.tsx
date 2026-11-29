import { Link, Navigate, useLocation } from "react-router-dom";
import { invalidate } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useChat } from "../lib/chat";
import { useResource } from "../lib/hooks";
import type { Claim, Item, UserStats } from "../lib/types";
import { AccountHeader } from "../components/AccountShell";
import { Icon } from "../components/Icon";
import {
  dateLabel,
  EmptyState,
  ErrorState,
  ItemImage,
  Loading,
  StatusBadge,
} from "../components/ui";
import { AiFoundCard, RecentChats } from "../components/OverviewWidgets";

/** The name people are called by: the last word of a Vietnamese full name. */
export function givenName(fullName?: string | null) {
  return (fullName || "").trim().split(/\s+/).at(-1) || "bạn";
}

export function ProfilePage() {
  const location = useLocation();
  // Old links pointed at the settings form on this page.
  if (location.hash === "#cai-dat")
    return <Navigate to="/ho-so/cai-dat" replace />;
  return <Overview />;
}

const shortDate = (value: string) => dateLabel(value).slice(0, 5);

function Overview() {
  const { user } = useAuth();
  const mine = useResource<Item[]>("/items/mine", { limit: 100 });
  const claims = useResource<Claim[]>("/claims/mine", { limit: 50 });
  const chat = useChat();
  const summary = useResource<UserStats>("/users/me/stats");
  const totals = summary.data?.data;
  const header = (
    <AccountHeader
      title={`Xin chào, ${givenName(user?.fullName)}`}
      lead="Đây là những việc đang chờ bạn hôm nay."
      action={
        <Link className="button primary" to="/dang-bai">
          <Icon name="plus" width="17" height="17" /> Đăng tin mới
        </Link>
      }
    />
  );
  if (mine.loading || claims.loading)
    return (
      <section className="page-section">
        {header}
        <Loading />
      </section>
    );
  if (mine.error || claims.error)
    return (
      <section className="page-section">
        {header}
        <ErrorState error={mine.error || claims.error} retry={invalidate} />
      </section>
    );
  const items = mine.data?.data ?? [];
  const sent = claims.data?.data ?? [];
  // Same definition as /users/me/stats: open or waiting for review.
  const active = items.filter((item) =>
    ["OPEN", "CLAIM_PENDING"].includes(item.status),
  );
  const pending = items.filter((item) => item.status === "CLAIM_PENDING");
  const handover = items.filter((item) => item.status === "CLAIMED");
  const returned = items.filter(
    (item) => item.type === "FOUND" && item.status === "RETURNED",
  ).length;
  const received =
    sent.filter((claim) => claim.status === "COMPLETED").length +
    items.filter((item) => item.type === "LOST" && item.status === "RETURNED")
      .length;
  const approved = sent.filter((claim) => claim.status === "APPROVED");
  const waiting = totals?.incomingPendingClaims ?? pending.length;
  const stats = [
    {
      icon: "box",
      tone: "blue",
      value: totals?.posts.active ?? active.length,
      label: "Tin đang mở",
      sub: `${active.filter((item) => item.type === "LOST").length} Bị mất · ${active.filter((item) => item.type === "FOUND").length} Nhặt được`,
    },
    {
      icon: "shield",
      tone: "amber",
      value: waiting,
      label: "Yêu cầu chờ bạn duyệt",
      sub: "Trên đồ bạn nhặt được",
    },
    {
      icon: "smile",
      tone: "green",
      value: returned,
      label: "Đồ đã trả lại",
      sub: "Từ tin Nhặt được của bạn",
    },
    {
      icon: "check",
      tone: "violet",
      value: received,
      label: "Đồ đã nhận lại",
      sub: "Từ tin Bị mất của bạn",
    },
  ] as const;
  const todos = [
    ...pending.map((item) => (
      <PendingTodo item={item} key={`pending-${item.id}`} />
    )),
    ...handover.map((item) => (
      <Todo
        key={`handover-${item.id}`}
        image={item.images[0]?.url}
        title={item.title}
        category={item.category?.name}
        kicker="Đã duyệt · hoàn tất bàn giao"
        tone="violet"
        to={`/do-vat/${item.id}?tab=claims#received-claims`}
        action="Xem yêu cầu"
      />
    )),
    ...approved.map((claim) => (
      <Todo
        key={`approved-${claim.id}`}
        image={claim.item?.imageUrl ?? undefined}
        title={claim.item?.title ?? "Một món đồ"}
        category={claim.item?.category}
        kicker="Đã được chấp thuận · hẹn lịch nhận đồ"
        tone="blue"
        to={`/do-vat/${claim.itemId}#contact-action`}
        action="Hẹn lịch"
      />
    )),
  ];
  return (
    <section className="page-section acc-overview">
      {header}
      <div className="acc-stats">
        {stats.map((stat) => (
          <div className={`acc-card acc-stat ${stat.tone}`} key={stat.label}>
            <span className="acc-stat-icon">
              <Icon name={stat.icon} width="20" height="20" />
            </span>
            <strong>{stat.value}</strong>
            <span>{stat.label}</span>
            <small>{stat.sub}</small>
          </div>
        ))}
      </div>
      <div className="acc-overview-grid">
        <section className="acc-card acc-todo" aria-labelledby="todo-title">
          <h2 id="todo-title">
            Việc cần làm
            {todos.length > 0 && (
              <b
                className="acc-badge alert"
                aria-label={`${todos.length} việc`}
              >
                {todos.length}
              </b>
            )}
          </h2>
          {todos.length ? (
            <ul>{todos}</ul>
          ) : (
            <p className="muted">Không có việc nào đang chờ bạn. Tuyệt vời!</p>
          )}
        </section>
        <div className="acc-overview-side">
          <AiFoundCard items={items} />
          <RecentChats revision={chat.revision} />
        </div>
      </div>
      <section className="acc-card acc-recent" aria-labelledby="mine-title">
        <div className="acc-card-head">
          <h2 id="mine-title">Tin đăng gần đây</h2>
          <Link className="acc-link" to="/bai-dang-cua-toi">
            Quản lý trong Đồ của tôi{" "}
            <Icon name="arrow" width="16" height="16" />
          </Link>
        </div>
        {items.length ? (
          <div className="acc-recent-grid">
            {items.slice(0, 4).map((item) => (
              <Link
                className="acc-mini-card"
                to={`/do-vat/${item.id}`}
                key={item.id}
              >
                <span className="acc-mini-image">
                  <ItemImage
                    src={item.images[0]?.url}
                    title={item.title}
                    category={item.category?.name}
                  />
                </span>
                <StatusBadge status={item.type} group="itemTypeShort" />
                <strong>{item.title}</strong>
                <small>
                  {item.location?.name || "Chưa rõ địa điểm"} ·{" "}
                  {shortDate(item.eventDate)}
                </small>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState title="Bạn chưa đăng tin nào">
            <Link to="/dang-bai">Đăng tin đầu tiên</Link>
          </EmptyState>
        )}
      </section>
    </section>
  );
}

function Todo({
  image,
  title,
  category,
  kicker,
  tone,
  to,
  action,
  primary = false,
}: {
  image?: string;
  title: string;
  category?: string | null;
  kicker: string;
  tone: "amber" | "blue" | "violet";
  to: string;
  action: string;
  primary?: boolean;
}) {
  return (
    <li className="acc-todo-row">
      <span className="acc-thumb">
        <ItemImage src={image} title={title} category={category} />
      </span>
      <div>
        <small className={`acc-kicker ${tone}`}>{kicker}</small>
        <strong>{title}</strong>
      </div>
      <Link
        className={`button ${primary ? "primary" : "secondary"} acc-small`}
        to={to}
      >
        {action}
      </Link>
    </li>
  );
}

/** A found item with a request waiting: name the person who asked. */
function PendingTodo({ item }: { item: Item }) {
  const claims = useResource<Claim[]>(`/items/${item.id}/claims`, {
    page: 1,
    limit: 10,
  });
  const name = claims.data?.data.find((claim) => claim.status === "PENDING")
    ?.claimant?.fullName;
  return (
    <Todo
      image={item.images[0]?.url}
      title={item.title}
      category={item.category?.name}
      kicker={name ? `${name} muốn nhận lại` : "Có yêu cầu chờ bạn duyệt"}
      tone="amber"
      to={`/do-vat/${item.id}?tab=claims#received-claims`}
      action="Duyệt yêu cầu"
      primary
    />
  );
}
