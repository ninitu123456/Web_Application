import { Icon } from "../components/Icon";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, errorText } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useChat, type Conversation, type Message } from "../lib/chat";
import {
  Button,
  ConfirmDialog,
  ItemImage,
  StatusBadge,
  useToast,
} from "../components/ui";
import { ReportButton } from "../components/ReportButton";
import { AccountHeader, initial, MoreMenu } from "../components/AccountShell";
import { previewText, shortTime } from "../components/OverviewWidgets";
import { dayLabel } from "../lib/time";
import {
  HandoverPanel,
  type HandoverChange,
} from "../components/HandoverPanel";
import { useResource } from "../lib/hooks";
import {
  handoverAnchor,
  handoverMessage,
  handoverSlot,
  type ConversationContext,
  type ConversationThread,
} from "../lib/conversation-context";
import type { Handover } from "../lib/types";
export function MessagesPage() {
  const { user } = useAuth(),
    { revision, connected } = useChat();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const selected = params.get("hoi-thoai") || "";
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState(""),
    [error, setError] = useState("");
  const [loading, setLoading] = useState(true),
    [sending, setSending] = useState(false),
    [older, setOlder] = useState(false),
    [moreChats, setMoreChats] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const pending = useRef<{
    clientId: string;
    content: string;
    conversationId: string;
  } | null>(null);
  const lock = useRef(false),
    history = useRef<HTMLDivElement>(null),
    handoverBox = useRef<HTMLDivElement>(null),
    // True while the reader is at the newest message; new content keeps it there.
    stick = useRef(true),
    current = useRef(selected);
  const newest = useRef("");
  // Unsent text is kept per conversation while the page stays open.
  const drafts = useRef(new Map<string, string>());
  current.current = selected;
  const [contextRefresh, setContextRefresh] = useState(0);
  const [active, setActive] = useState(0);
  const [scheduleSignal, setScheduleSignal] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const toast = useToast();
  const contextResult = useResource<ConversationContext>(
    selected ? `/conversations/${selected}/context` : null,
    {},
    revision * 1000 + contextRefresh,
  );
  const context = contextResult.data?.data;
  const thread = context?.threads[active];
  const handoverThread =
    thread?.claim &&
    thread.handover &&
    (thread.role === "OWNER" || thread.role === "CLAIMANT")
      ? thread
      : undefined;
  const canSchedule =
    handoverThread?.claim?.status === "APPROVED" &&
    handoverThread.item.status === "CLAIMED" &&
    !(
      handoverThread.handover?.dispute &&
      !handoverThread.handover.dispute.resolvedAt
    ) &&
    !handoverThread.handover?.ownerConfirmedAt &&
    !handoverThread.handover?.claimantConfirmedAt;
  async function postNote(content: string) {
    const id = current.current;
    if (!content || !id) return;
    try {
      const result = await api<Message>(`/conversations/${id}/messages`, {
        method: "POST",
        body: { clientId: crypto.randomUUID(), content },
      });
      if (current.current === id)
        setMessages((previous) =>
          previous.some((message) => message.id === result.data.id)
            ? previous
            : [...previous, result.data],
        );
    } catch {
      // The handover itself succeeded; the chat note is best effort.
    }
  }
  function handoverChanged(change: HandoverChange, handover: Handover) {
    setContextRefresh((value) => value + 1);
    if (handoverThread)
      void postNote(
        handoverMessage(
          change,
          handover,
          handoverThread.item.title,
          handoverThread.role as "OWNER" | "CLAIMANT",
        ),
      );
  }
  useEffect(() => {
    const controller = new AbortController();
    void api<Conversation[]>("/conversations", {
      query: { limit: 30 },
      signal: controller.signal,
    }).then(
      (result) => {
        setConversations((previous) => [
          ...result.data,
          ...previous.filter(
            (chat) => !result.data.some((latest) => latest.id === chat.id),
          ),
        ]);
        setMoreChats(result.data.length === 30);
        setLoading(false);
      },
      (e) => {
        if (!controller.signal.aborted) {
          setError(errorText(e));
          setLoading(false);
        }
      },
    );
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    setMessages([]);
    setOlder(false);
    newest.current = "";
    setText(drafts.current.get(selected) || "");
    setError("");
    setActive(0);
    setConfirmDelete(false);
    pending.current = null;
  }, [selected]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const synchronize = async () => {
      const rows: Message[] = [];
      let after = newest.current;
      const initial = !after;
      do {
        const result = await api<Message[]>(
          `/conversations/${selected}/messages`,
          {
            query: after ? { after, limit: 100 } : {},
            signal: controller.signal,
          },
        );
        const batch = after ? result.data : result.data.slice().reverse();
        rows.push(...batch);
        if (initial) {
          setOlder(result.data.length === 30);
          break;
        }
        if (batch.length < 100) break;
        after = batch.at(-1)!.id;
      } while (!controller.signal.aborted);
      if (controller.signal.aborted) return;
      if (rows.length) newest.current = rows.at(-1)!.id;
      setMessages((previous) => {
        const map = new Map(previous.map((message) => [message.id, message]));
        rows.forEach((message) => map.set(message.id, message));
        return [...map.values()].sort((a, b) =>
          BigInt(a.id) < BigInt(b.id) ? -1 : 1,
        );
      });
      if (document.visibilityState === "visible" && newest.current)
        void api(`/conversations/${selected}/read`, {
          method: "POST",
          body: { messageId: newest.current },
          signal: controller.signal,
        }).catch(() => {});
    };
    void synchronize().catch((e) => {
      if (!controller.signal.aborted) setError(errorText(e));
    });
    return () => controller.abort();
  }, [selected, revision]);
  // Scroll the history box itself (scrollIntoView also moved the page).
  const scrollToEnd = () => {
    const box = history.current;
    if (box) box.scrollTop = box.scrollHeight;
  };
  useEffect(() => {
    stick.current = true;
  }, [selected]);
  useLayoutEffect(() => {
    if (stick.current) scrollToEnd();
  }, [selected, messages, context]);
  // The handover card and day labels can grow after render; stay at the end.
  useEffect(() => {
    const box = history.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (stick.current) scrollToEnd();
    });
    for (const child of Array.from(box.children)) observer.observe(child);
    observer.observe(box);
    return () => observer.disconnect();
  }, [selected, messages.length, handoverThread?.claim?.id]);
  async function loadOlder() {
    if (historyBusy || !messages.length) return;
    const id = selected;
    setHistoryBusy(true);
    try {
      const result = await api<Message[]>(`/conversations/${id}/messages`, {
        query: { before: messages[0].id },
      });
      if (current.current !== id) return;
      setMessages((previous) => {
        const map = new Map(
          [...result.data.slice().reverse(), ...previous].map((message) => [
            message.id,
            message,
          ]),
        );
        return [...map.values()];
      });
      setOlder(result.data.length === 30);
    } catch (e) {
      if (current.current === id) setError(errorText(e));
    } finally {
      setHistoryBusy(false);
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !text.trim() || !selected) return;
    if (Array.from(text.trim()).length > 2000) {
      setError("Tin nhắn tối đa 2000 ký tự.");
      return;
    }
    const id = selected;
    lock.current = true;
    setSending(true);
    setError("");
    if (
      !pending.current ||
      pending.current.content !== text.trim() ||
      pending.current.conversationId !== id
    )
      pending.current = {
        clientId: crypto.randomUUID(),
        content: text.trim(),
        conversationId: id,
      };
    const payload = pending.current;
    try {
      const result = await api<Message>(`/conversations/${id}/messages`, {
        method: "POST",
        body: payload,
      });
      if (current.current !== id) return;
      setMessages((previous) =>
        previous.some((message) => message.id === result.data.id)
          ? previous
          : [...previous, result.data],
      );
      drafts.current.delete(id);
      stick.current = true;
      if (current.current === id) setText("");
      pending.current = null;
    } catch (e) {
      if (current.current === id) setError(errorText(e));
    } finally {
      lock.current = false;
      setSending(false);
    }
  }
  async function loadChats() {
    try {
      const result = await api<Conversation[]>("/conversations", {
        query: { before: conversations.at(-1)?.id, limit: 30 },
      });
      setConversations((previous) => [
        ...previous,
        ...result.data.filter(
          (row) => !previous.some((existing) => existing.id === row.id),
        ),
      ]);
      setMoreChats(result.data.length === 30);
    } catch (e) {
      setError(errorText(e));
    }
  }
  const frame = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let scheduled = 0;
    const measure = () => {
      cancelAnimationFrame(scheduled);
      scheduled = requestAnimationFrame(() => {
        const viewport = window.visualViewport;
        const bottom =
          (viewport?.height ?? innerHeight) + (viewport?.offsetTop ?? 0);
        const nav = document.querySelector<HTMLElement>(".bottom-nav");
        const box = nav?.getBoundingClientRect();
        const availableBottom =
          box && box.height > 0 ? Math.min(bottom, box.top) : bottom;
        const height = Math.max(
          120,
          availableBottom - element.getBoundingClientRect().top - 16,
        );
        element.style.setProperty("--chat-height", height + "px");
        element.dataset.compact = String(height < 420);
      });
    };
    const observer = new ResizeObserver(measure);
    const header = document.querySelector(".header");
    if (header) observer.observe(header);
    const nav = document.querySelector(".bottom-nav");
    if (nav) observer.observe(nav);
    const scroller = document.querySelector(".page-scroll");
    scroller?.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    measure();
    return () => {
      cancelAnimationFrame(scheduled);
      observer.disconnect();
      scroller?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
    };
  }, [selected]);
  // Desktop opens the most recent conversation instead of an empty pane.
  useEffect(() => {
    if (selected || loading || !conversations.length) return;
    if (!window.matchMedia("(min-width: 901px)").matches) return;
    const newest = conversations.reduce((best, chat) =>
      (chat.lastMessageAt ?? "") > (best.lastMessageAt ?? "") ? chat : best,
    );
    navigate(`/tin-nhan?hoi-thoai=${newest.id}`, { replace: true });
  }, [selected, loading, conversations, navigate]);
  // A conversation cleared earlier is not in the list until a new message.
  const peer =
    conversations.find((chat) => chat.id === selected)?.peer ?? context?.peer;
  // "Xóa cuộc trò chuyện" clears it for this user only; the other side keeps it.
  async function deleteConversation() {
    const id = selected;
    if (!id || deleting) return;
    setDeleting(true);
    try {
      await api(`/conversations/${id}`, { method: "DELETE" });
      drafts.current.delete(id);
      setConversations((previous) => previous.filter((chat) => chat.id !== id));
      setMessages([]);
      setConfirmDelete(false);
      toast("Đã xóa cuộc trò chuyện ở phía bạn.");
      navigate("/tin-nhan", { replace: true });
    } catch (e) {
      setConfirmDelete(false);
      toast(errorText(e), true);
    } finally {
      setDeleting(false);
    }
  }
  const keyword = search.trim().toLocaleLowerCase("vi");
  const visible = keyword
    ? conversations.filter((chat) =>
        chat.peer.fullName.toLocaleLowerCase("vi").includes(keyword),
      )
    : conversations;
  return (
    <section
      ref={frame}
      className="page-section messages-page"
      data-selected={Boolean(selected)}
    >
      <AccountHeader
        title="Tin nhắn"
        lead={
          <span role="status">
            {connected
              ? "Trao đổi và hẹn giờ trao đồ với người nhặt hoặc người mất."
              : "Đang kết nối lại… Tin nhắn sẽ tự đồng bộ."}
          </span>
        }
      />
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div
        className={`chat-layout acc-chat ${selected ? "chat-selected" : ""}`}
      >
        <aside
          className="panel chat-list"
          aria-label="Danh sách cuộc trò chuyện"
        >
          <label className="acc-chat-search">
            <Icon name="search" width="17" height="17" />
            <span className="sr-only">Tìm cuộc trò chuyện</span>
            <input
              type="search"
              value={search}
              placeholder="Tìm cuộc trò chuyện"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          {loading ? (
            <p role="status">Đang tải hội thoại…</p>
          ) : !conversations.length ? (
            <p className="muted">
              Chưa có cuộc trò chuyện. Mở bài đăng và chọn “Nhắn tin” để bắt
              đầu.
            </p>
          ) : !visible.length ? (
            <p className="muted">Không có cuộc trò chuyện nào khớp.</p>
          ) : (
            visible.map((chat) => (
              <Link
                key={chat.id}
                className={`chat-preview ${chat.id === selected ? "active" : ""}`}
                to={`/tin-nhan?hoi-thoai=${chat.id}`}
                aria-current={chat.id === selected ? "true" : undefined}
              >
                <span className="avatar" aria-hidden="true">
                  {initial(chat.peer.fullName)}
                </span>
                <span className="preview-body">
                  <span className="preview-top">
                    <strong>{chat.peer.fullName}</strong>
                    <small>{shortTime(chat.lastMessageAt)}</small>
                  </span>
                  <span className="preview-text">
                    {previewText(chat, user?.id)}
                  </span>
                  <ChatAbout conversationId={chat.id} revision={revision} />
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
            ))
          )}
          {moreChats && (
            <Button variant="secondary" onClick={loadChats}>
              Xem thêm hội thoại
            </Button>
          )}
        </aside>
        <div className="panel chat-main">
          {!selected ? (
            <div className="state">
              {conversations.length
                ? "Chọn một cuộc trò chuyện để xem tin nhắn."
                : "Tin nhắn với người nhặt hoặc người mất đồ sẽ hiện ở đây."}
            </div>
          ) : (
            <>
              <header className="chat-heading">
                <Link
                  className="chat-back"
                  to="/tin-nhan"
                  aria-label="Quay lại danh sách hội thoại"
                >
                  <Icon name="arrowLeft" />
                  <span>Hội thoại</span>
                </Link>
                <span className="avatar" aria-hidden="true">
                  {initial(peer?.fullName)}
                </span>
                <div>
                  <h2>{peer?.fullName || "Cuộc trò chuyện"}</h2>
                  <small className={connected ? "online" : "offline"}>
                    {thread ? peerRole(thread) : "Cuộc trò chuyện"}
                    {!connected && " · Đang kết nối lại…"}
                  </small>
                </div>
                <MoreMenu label="Thao tác với cuộc trò chuyện">
                  {peer && (
                    <ReportButton
                      targetType="USER"
                      targetId={Number(peer.id)}
                      targetName={peer.fullName}
                      label="Báo cáo người dùng"
                    />
                  )}
                  <button
                    type="button"
                    className="chat-delete"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Xóa cuộc trò chuyện
                  </button>
                </MoreMenu>
              </header>
              {thread && <ContextBar thread={thread} />}
              <div
                ref={history}
                onScroll={(event) => {
                  const box = event.currentTarget;
                  stick.current =
                    box.scrollHeight - box.scrollTop - box.clientHeight < 80;
                }}
                className="chat-history"
                role="log"
                aria-label="Lịch sử tin nhắn"
                aria-live="polite"
              >
                {older && messages.length > 0 && (
                  <Button
                    variant="secondary"
                    disabled={historyBusy}
                    onClick={loadOlder}
                  >
                    {historyBusy ? "Đang tải…" : "Tin nhắn cũ hơn"}
                  </Button>
                )}
                {!messages.length && (
                  <p className="muted">Chưa có tin nhắn. Hãy gửi lời chào!</p>
                )}
                {(() => {
                  const rows = messages.map((message, index) => {
                    const day = dayLabel(message.createdAt);
                    const newDay =
                      index === 0 ||
                      dayLabel(messages[index - 1].createdAt) !== day;
                    return (
                      <div className="acc-message" key={message.id}>
                        {newDay && (
                          <p className="acc-day">
                            <span>{day}</span>
                          </p>
                        )}
                        <article
                          className={`chat-bubble ${message.senderId === String(user?.id) ? "mine" : ""}`}
                        >
                          <p>{message.content}</p>
                          <time dateTime={message.createdAt}>
                            {clock(message.createdAt)}
                          </time>
                        </article>
                      </div>
                    );
                  });
                  if (!handoverThread?.claim) return rows;
                  // The card sits at its event time (approval, or the latest
                  // handed-over/received confirmation), not always last.
                  const slot = handoverSlot(
                    messages,
                    handoverAnchor(handoverThread),
                  );
                  rows.splice(
                    slot,
                    0,
                    <div
                      ref={handoverBox}
                      className="chat-handover-slot"
                      key={`handover-${handoverThread.claim.id}`}
                    >
                      <HandoverPanel
                        claimId={handoverThread.claim.id}
                        role={handoverThread.role as "OWNER" | "CLAIMANT"}
                        item={handoverThread.item}
                        ownerName={
                          handoverThread.role === "OWNER"
                            ? user?.fullName
                            : context?.peer?.fullName
                        }
                        claimantName={
                          handoverThread.role === "CLAIMANT"
                            ? user?.fullName
                            : context?.peer?.fullName
                        }
                        variant="chat"
                        openForm={scheduleSignal}
                        revision={revision}
                        onChanged={handoverChanged}
                      />
                    </div>,
                  );
                  return rows;
                })()}
              </div>
              <form className="chat-compose" onSubmit={send}>
                {canSchedule && (
                  <button
                    type="button"
                    className="chat-tool"
                    aria-label="Đề xuất lịch hẹn"
                    onClick={() => {
                      setScheduleSignal((value) => value + 1);
                      // Open the form where the card sits in the timeline.
                      requestAnimationFrame(() =>
                        handoverBox.current?.scrollIntoView({
                          block: "nearest",
                        }),
                      );
                    }}
                  >
                    <Icon name="calendar" width="16" height="16" /> Đề xuất lịch
                    hẹn
                  </button>
                )}
                <label htmlFor="chat-message" className="sr-only">
                  Tin nhắn
                </label>
                <textarea
                  id="chat-message"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    drafts.current.set(selected, e.target.value);
                  }}
                  onKeyDown={(e) => {
                    // Enter sends on desktop; Shift+Enter adds a new line.
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing &&
                      window.matchMedia("(pointer: fine)").matches
                    ) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder="Nhập tin nhắn…"
                  rows={2}
                  maxLength={2000}
                  disabled={sending}
                />
                <Button
                  disabled={sending || !text.trim()}
                  aria-label={sending ? "Đang gửi" : "Gửi tin nhắn"}
                >
                  <Icon name="send" />
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
      {confirmDelete && (
        <ConfirmDialog
          title="Xóa cuộc trò chuyện này?"
          busy={deleting}
          close={() => setConfirmDelete(false)}
          confirm={() => void deleteConversation()}
        >
          Toàn bộ tin nhắn hiện có sẽ bị xóa khỏi tài khoản của bạn.{" "}
          {peer?.fullName || "Người kia"} vẫn giữ cuộc trò chuyện. Nếu có tin
          nhắn mới, cuộc trò chuyện sẽ hiện lại với các tin mới.
        </ConfirmDialog>
      )}
    </section>
  );
}

const clock = (value: string) =>
  new Date(value).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });

/** The other person's part in this trade. */
function peerRole(thread: ConversationThread) {
  const ownerOfFound = thread.item.type === "FOUND";
  const iAmOwner = thread.role === "OWNER";
  return ownerOfFound === iAmOwner ? "Người mất đồ" : "Người nhặt đồ";
}

/** Thumbnail and title of the item a conversation is about. */
function ChatAbout({
  conversationId,
  revision,
}: {
  conversationId: string;
  revision: number;
}) {
  const result = useResource<ConversationContext>(
    `/conversations/${conversationId}/context`,
    {},
    revision,
  );
  const item = result.data?.data.threads[0]?.item;
  if (!item) return null;
  return (
    <span className="acc-chat-about">
      <span className="acc-thumb micro">
        <ItemImage
          src={item.imageUrl ?? undefined}
          title={item.title}
          category={item.category}
        />
      </span>
      <span>{item.title}</span>
    </span>
  );
}

function ContextBar({ thread }: { thread: ConversationThread }) {
  const { item, claim } = thread;
  const to = claim
    ? thread.role === "CLAIMANT"
      ? `/yeu-cau-cua-toi#claim-${claim.id}`
      : `/yeu-cau-cua-toi?tab=gui-den-toi#claim-${claim.id}`
    : `/do-vat/${item.id}`;
  return (
    <div className="acc-chat-context">
      <span className="acc-thumb">
        <ItemImage
          src={item.imageUrl ?? undefined}
          title={item.title}
          category={item.category}
        />
      </span>
      <div>
        <small>Đang trao đổi về</small>
        <strong>{item.title}</strong>
      </div>
      {claim ? (
        <StatusBadge status={claim.status} group="claim" />
      ) : (
        <StatusBadge status={item.status} group="item" />
      )}
      <Link className="button secondary acc-small" to={to}>
        {claim ? "Xem yêu cầu" : "Xem tin"}
      </Link>
    </div>
  );
}
