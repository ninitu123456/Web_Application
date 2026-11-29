import { useNotificationArrival } from "../lib/notification-navigation";
import { Icon } from "../components/Icon";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api, errorText, invalidate } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useResource } from "../lib/hooks";
import type { Item, ItemStats, SuggestionsData } from "../lib/types";
import {
  Button,
  ConfirmDialog,
  dateLabel,
  ErrorState,
  ItemCard,
  ItemImage,
  Loading,
  StatusBadge,
  useToast,
} from "../components/ui";
import { ClaimModal, ReceivedClaims } from "./Claims";
import { ReportButton } from "../components/ReportButton";
import { SaveButton } from "../components/SaveButton";
import { FoundItModal } from "../components/FoundItModal";
import { VisualSuggestions } from "../components/VisualSuggestions";
import { MoreMenu } from "../components/AccountShell";
import { canShowVisualSuggestions } from "../lib/visual-suggestions";
export function ItemDetailPage() {
  const { id } = useParams();
  const item = useResource<Item>(`/items/${id}`);
  if (item.loading) return <Loading />;
  if (item.error) return <ErrorState error={item.error} retry={invalidate} />;
  return item.data ? <Detail key={id} item={item.data.data} /> : null;
}
// One view per page load; StrictMode double effects must not double count.
const viewed = new Set<number>();
const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const visualFlag = () =>
  import.meta.env.VITE_AI_VISUAL_SUGGESTIONS_ENABLED === "true";

function Detail({ item }: { item: Item }) {
  const location = useLocation();
  const from = location.state?.exploreFrom;
  const exploreFrom =
    typeof from === "string" &&
    (from === "/kham-pha" || from.startsWith("/kham-pha?"))
      ? from
      : "/kham-pha";
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const [suggestionsReady, setSuggestionsReady] = useState(false);
  const [claimsReady, setClaimsReady] = useState(false);
  const arrival = useNotificationArrival({
    itemId: item.id,
    suggestionsReady,
    claimsReady,
  });
  const [selected, setSelected] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [claimOpen, setClaimOpen] = useState(false);
  const [foundOpen, setFoundOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const owner = item.userId === user?.id;
  useEffect(() => {
    if (owner || viewed.has(item.id) || item.visibility === "HIDDEN") return;
    viewed.add(item.id);
    void api(`/items/${item.id}/views`, { method: "POST" }).catch(() =>
      viewed.delete(item.id),
    );
  }, [item.id, owner, item.visibility]);
  const hidden = item.visibility === "HIDDEN";
  const isLost = item.type === "LOST";
  const canInspect = item.type === "FOUND" && (owner || user?.role === "ADMIN");
  const showSuggestions =
    owner &&
    !hidden &&
    ["OPEN", "CLAIM_PENDING", "CLAIMED"].includes(item.status);
  const visualEnabled = canShowVisualSuggestions({
    enabled: visualFlag(),
    owner,
    type: item.type,
    status: item.status,
  });
  const stats = useResource<ItemStats>(owner ? `/items/${item.id}/stats` : null)
    .data?.data;
  // Same request as the first page of the suggestions list: shares the read.
  const suggestionTotal = useResource<SuggestionsData>(
    showSuggestions ? `/items/${item.id}/suggestions` : null,
    { page: 1, limit: 6, visual: String(visualEnabled) },
    0,
  ).data?.data?.totalUnique;
  const pendingClaims =
    typeof stats?.pendingClaims === "number" ? stats.pendingClaims : 0;
  const requested = params.get("tab");
  const tab: "claims" | "matches" =
    canInspect &&
    (requested === "claims" ||
      !showSuggestions ||
      (requested !== "matches" && pendingClaims > 0))
      ? "claims"
      : "matches";
  async function startChat() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>("/conversations", {
        method: "POST",
        body: { userId: item.userId },
      });
      navigate(`/tin-nhan?hoi-thoai=${result.data.id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function closeItem() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`/items/${item.id}/close`, { method: "PATCH" });
      toast("Đã đóng bài đăng.");
      setConfirmClose(false);
      invalidate();
    } catch (e) {
      setError(errorText(e));
      setConfirmClose(false);
      invalidate();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const open = !hidden && ["OPEN", "CLAIM_PENDING"].includes(item.status);
  const loginTo = `/dang-nhap?next=${encodeURIComponent(`/do-vat/${item.id}`)}`;
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: item.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Đã sao chép đường dẫn tin đăng.");
      }
    } catch {
      /* The person closed the share sheet. */
    }
  }
  function showClaims() {
    setParams({ tab: "claims" });
    requestAnimationFrame(() => {
      const target = document.getElementById("received-claims");
      target?.scrollIntoView({
        behavior: reducedMotion() ? "auto" : "smooth",
        block: "start",
      });
      target?.focus({ preventScroll: true });
    });
  }
  const questionCount = item.verificationQuestions?.length ?? 0;
  const facts = [
    {
      icon: "pin" as const,
      label: isLost ? "Nơi có thể bị mất" : "Nơi nhặt được",
      value: item.location?.name || "Chưa rõ địa điểm",
    },
    {
      icon: "clock" as const,
      label: isLost ? "Ngày bị mất" : "Ngày nhặt được",
      value: dateLabel(item.eventDate),
    },
    ...(item.color
      ? [{ icon: "image" as const, label: "Màu sắc", value: item.color }]
      : []),
    // The owner sees the posting date in "Tin của bạn" instead.
    ...(!owner
      ? [
          {
            icon: "calendar" as const,
            label: "Ngày đăng",
            value: dateLabel(item.createdAt),
          },
        ]
      : []),
  ];
  const shareButton = (
    <Button variant="secondary" onClick={() => void share()}>
      <Icon name="share" width="18" height="18" /> Chia sẻ
    </Button>
  );
  return (
    <section className="page-section detail-page pd">
      {arrival.error && (
        <p className="notice" role="alert">
          {arrival.error}
        </p>
      )}
      <nav className="crumbs" aria-label="Vị trí trang">
        <Link
          className="back-link"
          to={owner && !from ? "/bai-dang-cua-toi" : exploreFrom}
        >
          <Icon name="arrowLeft" width="16" height="16" />
          {owner && !from ? "Đồ của tôi" : "Khám phá"}
        </Link>
        <span aria-hidden="true">/</span>
        <span>{isLost ? "Bị mất" : "Nhặt được"}</span>
        <span aria-hidden="true">/</span>
        <span className="crumb-current" aria-current="page">
          {item.title}
        </span>
      </nav>
      {hidden && (
        <p className="notice" role="status">
          Bài đã được quản trị viên gỡ khỏi phần công khai. Chỉ chủ bài và quản
          trị viên xem được trang này. Bạn vẫn có thể xử lý yêu cầu nhận đồ và
          bàn giao hiện có.
        </p>
      )}
      <div className="detail-grid">
        <div className="pd-left">
          <div className="gallery">
            <div
              className="gallery-main"
              role={item.images.length > 1 ? "region" : undefined}
              aria-label={item.images.length > 1 ? "Ảnh đồ vật" : undefined}
              tabIndex={item.images.length > 1 ? 0 : undefined}
              onKeyDown={(event) => {
                if (
                  item.images.length < 2 ||
                  !["ArrowLeft", "ArrowRight"].includes(event.key)
                )
                  return;
                event.preventDefault();
                setSelected(
                  (index) =>
                    (index +
                      (event.key === "ArrowRight" ? 1 : -1) +
                      item.images.length) %
                    item.images.length,
                );
              }}
              onTouchStart={(event) => {
                const point = event.touches[0];
                touch.current = { x: point.clientX, y: point.clientY };
              }}
              onTouchEnd={(event) => {
                const start = touch.current;
                touch.current = null;
                const point = event.changedTouches[0];
                if (!start || !point || item.images.length < 2) return;
                const dx = point.clientX - start.x,
                  dy = point.clientY - start.y;
                if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy))
                  setSelected(
                    (index) =>
                      (index + (dx < 0 ? 1 : -1) + item.images.length) %
                      item.images.length,
                  );
              }}
            >
              <ItemImage
                src={
                  item.images[Math.min(selected, item.images.length - 1)]?.url
                }
                title={item.title}
                category={item.category?.name}
              />
              {item.images.length > 1 && (
                <span
                  className="gallery-count"
                  role="status"
                  aria-live="polite"
                >
                  {Math.min(selected, item.images.length - 1) + 1} /{" "}
                  {item.images.length}
                </span>
              )}
            </div>
            {item.images.length > 1 && (
              <div className="thumbnails" aria-label="Chọn ảnh">
                {item.images.map((image, index) => (
                  <button
                    key={image.id}
                    aria-label={`Xem ảnh ${index + 1}`}
                    aria-pressed={selected === index}
                    onClick={() => setSelected(index)}
                  >
                    <ItemImage
                      src={image.url}
                      title={`Ảnh ${index + 1} của ${item.title}`}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
          {!owner && !isLost && <HowToClaim legacy={questionCount === 0} />}
        </div>
        <div className="detail-info detail-panel">
          <div className="badge-row">
            <StatusBadge status={item.type} group="itemTypeShort" />
            {item.category?.name && (
              <span className="badge">{item.category.name}</span>
            )}
            <StatusBadge status={item.status} group="item" />
          </div>
          <h1>{item.title}</h1>
          <p className="description">{item.description}</p>
          <dl
            className="pd-facts"
            // Columns follow the number of cells; four cells sit as 2 x 2.
            style={{
              gridTemplateColumns: `repeat(${facts.length === 4 ? 2 : facts.length}, minmax(0, 1fr))`,
            }}
          >
            {facts.map((fact) => (
              <div key={fact.label}>
                <dt>
                  <Icon name={fact.icon} width="18" height="18" />
                  {fact.label}
                </dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
          {owner && !isLost && <ProgressBar item={item} />}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          {owner && !hidden && (
            <OwnerStats
              item={item}
              stats={stats}
              suggestionTotal={showSuggestions ? suggestionTotal : undefined}
            />
          )}
          {owner && !hidden && (
            <div className="pd-actions">
              {isLost ? (
                item.status === "OPEN" ? (
                  <>
                    <Button
                      className="pd-main"
                      disabled={busy}
                      onClick={() => setConfirmClose(true)}
                    >
                      <Icon name="check" width="18" height="18" /> Đã tìm thấy ·
                      Đóng tin
                    </Button>
                    <Link
                      className="button secondary"
                      to={`/do-vat/${item.id}/sua`}
                    >
                      <Icon name="cog" width="18" height="18" /> Sửa tin
                    </Link>
                  </>
                ) : (
                  shareButton
                )
              ) : (
                <>
                  <Button className="pd-main" onClick={showClaims}>
                    <Icon name="shield" width="18" height="18" /> Xem yêu cầu
                    {typeof stats?.claims === "number"
                      ? ` (${stats.claims})`
                      : ""}
                  </Button>
                  {shareButton}
                </>
              )}
              {(!isLost || item.status === "OPEN") && (
                <MoreMenu label="Thao tác khác cho tin đăng">
                  {isLost ? (
                    <button type="button" onClick={() => void share()}>
                      Chia sẻ
                    </button>
                  ) : (
                    item.status === "OPEN" && (
                      <>
                        <Link to={`/do-vat/${item.id}/sua`}>Sửa tin</Link>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmClose(true)}
                        >
                          Đóng tin
                        </button>
                      </>
                    )
                  )}
                  <Link to="/bai-dang-cua-toi">Tất cả đồ của tôi</Link>
                </MoreMenu>
              )}
            </div>
          )}
          {item.owner && !owner && (
            <div className="pd-poster">
              <span className="avatar" aria-hidden="true">
                {item.owner.fullName.trim().slice(0, 1).toLocaleUpperCase("vi")}
              </span>
              <div>
                <strong>{item.owner.fullName}</strong>
                <small>
                  {isLost ? "Người bị mất" : "Người nhặt được"}
                  {item.owner.returnedCount > 0
                    ? ` · đã trả lại ${item.owner.returnedCount} món`
                    : " · thành viên FindIt"}
                </small>
              </div>
              {!hidden && user && !isLost && (
                <Button
                  id="contact-action"
                  variant="secondary"
                  disabled={busy}
                  onClick={startChat}
                >
                  <Icon name="message" width="17" height="17" />
                  {arrival.target?.kind === "CLAIM_CONTACT"
                    ? "Liên hệ người nhặt"
                    : "Nhắn tin"}
                </Button>
              )}
            </div>
          )}
          {!item.owner && !owner && !hidden && user && !isLost && (
            <Button
              id="contact-action"
              className="wide"
              variant="secondary"
              disabled={busy}
              onClick={startChat}
            >
              <Icon name="message" /> Nhắn tin
            </Button>
          )}
          {open && !owner && !isLost && (
            <div className="cta-box dark pd-claim-cta">
              <strong>Đây là đồ của bạn?</strong>
              <p>
                {questionCount
                  ? `Trả lời ${questionCount} câu hỏi xác minh của người nhặt để gửi yêu cầu nhận lại.`
                  : "Mô tả đặc điểm chỉ chủ thật mới biết để gửi yêu cầu nhận lại. Chỉ người nhặt và quản trị viên xem được."}
              </p>
              {user ? (
                <Button
                  className="light"
                  disabled={busy}
                  onClick={() => setClaimOpen(true)}
                >
                  <Icon name="shield" /> Gửi yêu cầu nhận lại
                </Button>
              ) : (
                <Link className="button light" to={loginTo}>
                  Đăng nhập để gửi yêu cầu
                </Link>
              )}
            </div>
          )}
          {open && !owner && isLost && (
            <div className="cta-box green">
              <strong>Bạn đã nhặt được món này?</strong>
              <p>
                Báo cho chủ đồ kèm nơi bạn nhặt được. FindIt mở cuộc trò chuyện
                riêng giữa hai bạn.
              </p>
              {user ? (
                <Button
                  className="success"
                  disabled={busy}
                  onClick={() => setFoundOpen(true)}
                >
                  <Icon name="box" /> Tôi đã nhặt được món này
                </Button>
              ) : (
                <Link className="button success" to={loginTo}>
                  Đăng nhập để báo cho chủ đồ
                </Link>
              )}
            </div>
          )}
          {["CLAIMED", "RETURNED", "CLOSED"].includes(item.status) && (
            <p className="notice">
              {item.status === "CLAIMED"
                ? "Đồ vật đang chờ bàn giao cho người đã được xác minh."
                : item.status === "RETURNED"
                  ? "Đồ vật đã được trao lại. Bài đăng được giữ để lưu lịch sử."
                  : "Bài đăng đã đóng và không tiếp nhận yêu cầu mới."}
            </p>
          )}
          {!owner && (
            <div className="pd-utils">
              {!hidden && (
                <SaveButton
                  itemId={item.id}
                  ownerId={item.userId}
                  variant="detail"
                />
              )}
              {shareButton}
              {user && (
                <MoreMenu label="Thao tác khác cho tin đăng">
                  <ReportButton
                    targetType="ITEM"
                    targetId={item.id}
                    targetName={item.title}
                    label="Báo cáo tin"
                  />
                  <ReportButton
                    targetType="USER"
                    targetId={item.userId}
                    targetName={item.owner?.fullName}
                    label="Báo cáo người đăng"
                  />
                </MoreMenu>
              )}
            </div>
          )}
        </div>
      </div>
      {!owner && <RelatedItems item={item} />}
      {owner && isLost && showSuggestions && (
        <div className="pd-card">
          <VisualSuggestions
            key={item.id + ":" + user?.id}
            itemId={item.id}
            item={item}
            onReady={() => setSuggestionsReady(true)}
            enabled={visualEnabled}
            previewFixture={
              import.meta.env.VITE_AI_VISUAL_SUGGESTIONS_PREVIEW_FIXTURE ===
              "true"
            }
          />
        </div>
      )}
      {canInspect && (
        <div className="pd-card pd-tabs" id="received-claims" tabIndex={-1}>
          <div
            className="pd-tablist"
            role="tablist"
            aria-label="Yêu cầu và gợi ý"
            onKeyDown={(event) => {
              if (
                !showSuggestions ||
                !["ArrowLeft", "ArrowRight"].includes(event.key)
              )
                return;
              event.preventDefault();
              const next = tab === "claims" ? "matches" : "claims";
              setParams({ tab: next });
              requestAnimationFrame(() =>
                document.getElementById(`tab-${next}`)?.focus(),
              );
            }}
          >
            <button
              role="tab"
              id="tab-claims"
              aria-controls="panel-claims"
              aria-selected={tab === "claims"}
              tabIndex={tab === "claims" ? 0 : -1}
              className={tab === "claims" ? "active" : ""}
              onClick={() => setParams({ tab: "claims" })}
            >
              <Icon name="shield" width="18" height="18" />
              Yêu cầu nhận được
              {pendingClaims > 0 && (
                <span className="pd-tab-badge alert">
                  {pendingClaims}
                  <span className="sr-only"> chờ duyệt</span>
                </span>
              )}
            </button>
            {showSuggestions && (
              <button
                role="tab"
                id="tab-matches"
                aria-controls="panel-matches"
                aria-selected={tab === "matches"}
                tabIndex={tab === "matches" ? 0 : -1}
                className={tab === "matches" ? "active" : ""}
                onClick={() => setParams({ tab: "matches" })}
              >
                <Icon name="sparkle" width="18" height="18" />
                Gợi ý từ AI
                {typeof suggestionTotal === "number" && suggestionTotal > 0 && (
                  <span className="pd-tab-badge">{suggestionTotal}</span>
                )}
              </button>
            )}
          </div>
          <div
            className="pd-tabpanel"
            role="tabpanel"
            id={tab === "claims" ? "panel-claims" : "panel-matches"}
            aria-labelledby={tab === "claims" ? "tab-claims" : "tab-matches"}
          >
            {tab === "claims" ? (
              <ReceivedClaims
                itemId={item.id}
                item={item}
                canAct={owner}
                onReady={setClaimsReady}
              />
            ) : (
              <VisualSuggestions
                key={item.id + ":" + user?.id}
                itemId={item.id}
                item={item}
                layout="tab"
                onReady={() => setSuggestionsReady(true)}
                enabled={visualEnabled}
                previewFixture={
                  import.meta.env.VITE_AI_VISUAL_SUGGESTIONS_PREVIEW_FIXTURE ===
                  "true"
                }
              />
            )}
          </div>
        </div>
      )}
      {claimOpen && (
        <ClaimModal item={item} close={() => setClaimOpen(false)} />
      )}
      {foundOpen && (
        <FoundItModal item={item} close={() => setFoundOpen(false)} />
      )}
      {confirmClose && (
        <ConfirmDialog
          title="Đóng bài đăng này?"
          busy={busy}
          close={() => setConfirmClose(false)}
          confirm={() => void closeItem()}
        >
          Bài đăng sẽ ngừng nhận yêu cầu và gợi ý đồ vật liên quan. Nội dung vẫn
          có thể được xem công khai.
        </ConfirmDialog>
      )}
    </section>
  );
}

/** "Tin của bạn": posting date and three big numbers, all from the API. */
function OwnerStats({
  item,
  stats,
  suggestionTotal,
}: {
  item: Item;
  stats?: ItemStats;
  suggestionTotal?: number;
}) {
  const number = (value: unknown) => (typeof value === "number" ? value : "–");
  const lost = item.type === "LOST";
  return (
    <section className="pd-owner" aria-label="Tin của bạn">
      <header>
        <span>
          <Icon name="user" width="18" height="18" /> Tin của bạn
        </span>
        <small>Đăng {dateLabel(item.createdAt)}</small>
      </header>
      <dl>
        <div>
          <dd>{number(stats?.views)}</dd>
          <dt>lượt xem</dt>
        </div>
        <div>
          <dd>{number(stats?.saves)}</dd>
          <dt>lượt lưu</dt>
        </div>
        {lost ? (
          suggestionTotal !== undefined && (
            <div className="violet">
              <dd>{number(suggestionTotal)}</dd>
              <dt>gợi ý AI</dt>
            </div>
          )
        ) : (
          <div className="orange">
            <dd>{number(stats?.pendingClaims)}</dd>
            <dt>chờ bạn duyệt</dt>
          </div>
        )}
      </dl>
    </section>
  );
}

const PROGRESS = ["Đã đăng", "Có yêu cầu", "Xác minh", "Bàn giao"];
/** Owner's FOUND post: four segments, the current one in orange. */
function ProgressBar({ item }: { item: Item }) {
  if (item.status === "CLOSED") return null;
  const done =
    { OPEN: 1, CLAIM_PENDING: 2, CLAIMED: 3, RETURNED: 4 }[
      item.status as "OPEN" | "CLAIM_PENDING" | "CLAIMED" | "RETURNED"
    ] ?? 1;
  return (
    <ol className="pd-progress" aria-label="Tiến trình bàn giao">
      {PROGRESS.map((label, index) => {
        const state =
          index < done ? "done" : index === done ? "current" : "todo";
        return (
          <li
            key={label}
            className={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="pd-progress-bar" aria-hidden="true" />
            {label}
            {state === "done" && <span className="sr-only"> (đã xong)</span>}
          </li>
        );
      })}
    </ol>
  );
}

function HowToClaim({ legacy }: { legacy: boolean }) {
  const steps = [
    [
      legacy ? "Mô tả bằng chứng" : "Trả lời câu hỏi",
      "Câu trả lời là bằng chứng sở hữu, chỉ người nhặt và quản trị viên thấy.",
    ],
    [
      "Người nhặt duyệt",
      "Bạn nhận thông báo khi yêu cầu được chấp thuận hoặc từ chối.",
    ],
    [
      "Hẹn & trao đồ",
      "Gặp ở nơi công cộng trong trường, hai bên xác nhận đã trao.",
    ],
  ];
  return (
    <section className="pd-card pd-howto" aria-labelledby="howto-title">
      <h2 id="howto-title">Nhận lại đồ như thế nào?</h2>
      <ol>
        {steps.map(([title, text], index) => (
          <li key={title}>
            <span className="pd-step-number" aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <strong>{title}</strong>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function RelatedItems({ item }: { item: Item }) {
  const lost = item.type === "LOST";
  const related = useResource<Item[]>("/items", {
    limit: 5,
    category: item.categoryId,
    ...(lost ? { type: "FOUND" } : {}),
  });
  const list = (related.data?.data ?? [])
    .filter((other) => other.id !== item.id)
    .slice(0, 4);
  if (!list.length) return null;
  return (
    <section className="related" aria-labelledby="related-title">
      <div className="section-row">
        <h2 id="related-title">
          {lost ? "Đồ nhặt được gần giống" : "Tin khác cùng danh mục"}
        </h2>
        <Link
          className="link-more"
          to={`/kham-pha?category=${item.categoryId}${lost ? "&type=FOUND" : ""}`}
        >
          Xem thêm <Icon name="arrow" width="16" height="16" />
        </Link>
      </div>
      <div className="item-grid four">
        {list.map((other) => (
          <ItemCard key={other.id} item={other} />
        ))}
      </div>
    </section>
  );
}
