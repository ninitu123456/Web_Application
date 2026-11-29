import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { useResource } from "../lib/hooks";
import type { Conversation } from "../lib/chat";
import type { Item, SuggestionsData } from "../lib/types";
import { initial } from "./AccountShell";
import { Icon } from "./Icon";
import { ItemImage } from "./ui";

/** Best AI match for the user's newest open LOST post. */
export function AiFoundCard({ items }: { items: Item[] }) {
  const lost = items.find(
    (item) => item.type === "LOST" && item.status === "OPEN",
  );
  const result = useResource<SuggestionsData>(
    lost ? `/items/${lost.id}/suggestions` : null,
    { page: 1, limit: 3, visual: "true" },
  );
  if (!lost) return null;
  const data = result.data?.data;
  const best = data?.visual[0] ?? data?.information[0];
  return (
    <section className="acc-card acc-ai" aria-labelledby="ai-found-title">
      <h2 id="ai-found-title">
        <Icon name="sparkle" width="18" height="18" /> AI gợi ý cho bạn
      </h2>
      {result.loading ? (
        <p className="muted" role="status">
          Đang so khớp…
        </p>
      ) : best ? (
        <>
          <div className="acc-ai-pair" aria-hidden="true">
            <span className="acc-ai-thumb">
              <ItemImage
                src={lost.images[0]?.url}
                title={lost.title}
                category={lost.category?.name}
              />
            </span>
            <span className="acc-ai-link">
              <b>Có thể trùng</b>
              <small>với tin của bạn</small>
            </span>
            <span className="acc-ai-thumb">
              <ItemImage
                src={best.item.images[0]?.url}
                title={best.item.title}
                category={best.item.category?.name}
              />
            </span>
          </div>
          <p>
            <strong>{best.item.title}</strong> vừa được đăng
            {best.item.location?.name ? ` ở ${best.item.location.name}` : ""},
            giống tin <strong>{lost.title}</strong> của bạn.
          </p>
          <Link
            className="button secondary acc-block"
            to={`/do-vat/${lost.id}?tab=matches#suggestions-title`}
          >
            Xem gợi ý
          </Link>
        </>
      ) : (
        <p className="muted">
          Chưa có tin Nhặt được nào giống “{lost.title}”. FindIt sẽ tiếp tục so
          khớp khi có tin mới.
        </p>
      )}
    </section>
  );
}

/** "10:39" today, "28/11" before. */
export function shortTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}
export function previewText(chat: Conversation, myId?: number | string) {
  if (!chat.lastMessage) return "Bắt đầu cuộc trò chuyện";
  return chat.lastSenderId != null && chat.lastSenderId === String(myId)
    ? `Bạn: ${chat.lastMessage}`
    : chat.lastMessage;
}
export function RecentChats({ revision }: { revision: number }) {
  const { user } = useAuth();
  const result = useResource<Conversation[]>(
    "/conversations",
    { limit: 3 },
    revision,
  );
  const rows = result.data?.data ?? [];
  return (
    <section
      className="acc-card acc-chats"
      aria-labelledby="recent-chats-title"
    >
      <div className="acc-card-head">
        <h2 id="recent-chats-title">Tin nhắn gần đây</h2>
        <Link className="acc-link" to="/tin-nhan">
          Xem tất cả
        </Link>
      </div>
      {rows.length ? (
        <ul>
          {rows.map((chat) => (
            <li key={chat.id}>
              <Link to={`/tin-nhan?hoi-thoai=${chat.id}`}>
                <span className="avatar" aria-hidden="true">
                  {initial(chat.peer.fullName)}
                </span>
                <span className="acc-chat-body">
                  <span className="acc-chat-top">
                    <strong>{chat.peer.fullName}</strong>
                    <small>{shortTime(chat.lastMessageAt)}</small>
                  </span>
                  <small className="acc-ellipsis">
                    {previewText(chat, user?.id)}
                  </small>
                </span>
                {chat.unreadCount > 0 && (
                  <b
                    className="acc-badge unread"
                    aria-label={`${chat.unreadCount} chưa đọc`}
                  >
                    {chat.unreadCount}
                  </b>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">
          {result.loading ? "Đang tải…" : "Chưa có cuộc trò chuyện nào."}
        </p>
      )}
    </section>
  );
}

/** One-line status under each of the user's own items. */
export function itemProgress(item: Item) {
  switch (item.status) {
    case "CLAIM_PENDING":
      return "Có yêu cầu chờ bạn duyệt";
    case "CLAIMED":
      return "Đã duyệt, chờ bàn giao";
    case "RETURNED":
      return item.type === "FOUND" ? "Đã trao lại chủ" : "Đã nhận lại đồ";
    case "CLOSED":
      return "Đã đóng tin";
    default:
      return item.type === "LOST"
        ? "AI đang so khớp với tin mới mỗi ngày"
        : "Đang chờ chủ nhận";
  }
}
