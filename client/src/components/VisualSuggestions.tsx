import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, errorText, invalidate } from "../lib/api";
import { useResource } from "../lib/hooks";
import type { Item, Suggestion, SuggestionsData } from "../lib/types";
import { Icon } from "./Icon";
import {
  dateLabel,
  EmptyState,
  ErrorState,
  ItemImage,
  Pagination,
  StatusBadge,
} from "./ui";

const bandLabels = {
  VERY_HIGH: "Rất giống",
  HIGH: "Khá giống",
  MEDIUM: "Có thể liên quan",
};
/** The information score (0-100) rounded for display: 83.64 → 84. */
export function matchPercent(score: number) {
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * AI suggestions for the owner's own post, one horizontal row per suggestion.
 * "card" renders its own titled card (LOST page); "tab" sits inside the
 * FOUND page's tab panel, where the tab already names it.
 */
export function VisualSuggestions({
  itemId,
  item,
  enabled = true,
  previewFixture = false,
  onReady,
  layout = "card",
}: {
  itemId: number;
  /** The owner's own post, shown on the left of every pair. */
  item?: Item;
  enabled?: boolean;
  previewFixture?: boolean;
  onReady?: () => void;
  layout?: "card" | "tab";
}) {
  const [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0);
  const result = useResource<SuggestionsData>(
    `/items/${itemId}/suggestions`,
    { page, limit: 6, visual: String(enabled) },
    refresh,
  );
  const state = result.data?.visualState;
  useEffect(() => {
    if (result.data && !result.loading && !result.error) onReady?.();
  }, [result.data, result.loading, result.error, onReady]);
  useEffect(() => {
    if (!enabled || !result.data || result.error || state === "disabled")
      return;
    const timer = setTimeout(
      () => setRefresh((value) => value + 1),
      state === "processing" ? 10000 : 30000,
    );
    return () => clearTimeout(timer);
  }, [enabled, refresh, result.data, result.error, state]);
  useEffect(() => {
    if (
      result.data?.pagination &&
      page > Math.max(1, result.data.pagination.totalPages)
    )
      setPage(Math.max(1, result.data.pagination.totalPages));
  }, [page, result.data]);
  const data = result.data?.data;
  const showVisual = enabled && state !== "disabled";
  // Visual matches first, then information-only matches; one row per item.
  const rows: Suggestion[] = [];
  for (const entry of [
    ...(showVisual ? (data?.visual ?? []) : []),
    ...(data?.information ?? []),
  ])
    if (!rows.some((row) => row.item.id === entry.item.id)) rows.push(entry);
  const total = data?.totalUnique;
  return (
    <section
      className={`ai-suggestions ${layout}`}
      aria-labelledby="suggestions-title"
    >
      {layout === "card" ? (
        <header className="ai-head">
          <h2 id="suggestions-title" tabIndex={-1}>
            <Icon name="sparkle" width="22" height="22" />
            Gợi ý từ AI
            {typeof total === "number" && total > 0 && (
              <span className="ai-count">{total}</span>
            )}
          </h2>
          <p>
            Các tin {item?.type === "FOUND" ? "Bị mất" : "Nhặt được"} giống món
            đồ của bạn. Gợi ý chỉ để tham khảo, không phải xác nhận quyền sở
            hữu.
          </p>
        </header>
      ) : (
        <header className="ai-head">
          <h2 id="suggestions-title" tabIndex={-1} className="sr-only">
            Gợi ý từ AI
          </h2>
          <p>
            Các tin {item?.type === "FOUND" ? "Bị mất" : "Nhặt được"} giống món
            đồ của bạn. Gợi ý chỉ để tham khảo, không phải xác nhận quyền sở
            hữu.
          </p>
        </header>
      )}
      {previewFixture && enabled && (
        <p className="visual-suggestions-preview-note" role="note">
          Dữ liệu minh họa: điểm số cố định, không phải kết quả CLIP thực tế.
        </p>
      )}
      {result.loading ? (
        <div className="ai-rows" role="status" aria-label="Đang tải gợi ý">
          {[1, 2].map((id) => (
            <div className="ai-row card-skeleton suggestion-skeleton" key={id}>
              <span />
              <i />
              <i />
            </div>
          ))}
        </div>
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : (
        <>
          {showVisual && state === "processing" && (
            <div className="ai-state" role="status">
              <Icon name="clock" width="18" height="18" />
              <p>
                Ảnh đang được phân tích. Gợi ý sẽ cập nhật khi xử lý hoàn tất.
              </p>
              <button className="button secondary" onClick={invalidate}>
                Kiểm tra lại
              </button>
            </div>
          )}
          {showVisual && state === "error" && (
            <div className="ai-state error" role="alert">
              <Icon name="alert" width="18" height="18" />
              <p>Chưa thể phân tích ảnh. Vui lòng thử kiểm tra lại sau.</p>
              <button className="button secondary" onClick={invalidate}>
                Thử tải lại
              </button>
            </div>
          )}
          {rows.length ? (
            <ul className="ai-rows">
              {rows.map((entry) => (
                <SuggestionRow key={entry.item.id} entry={entry} own={item} />
              ))}
            </ul>
          ) : (
            <EmptyState title="Chưa có gợi ý đồ vật phù hợp">
              FindIt sẽ tiếp tục so khớp khi có tin mới.
            </EmptyState>
          )}
          <Pagination data={result.data?.pagination} change={setPage} />
        </>
      )}
      <p className="ai-foot">
        <Icon name="bell" width="17" height="17" />
        Khi có tin mới giống đồ của bạn, FindIt sẽ gửi thông báo.
      </p>
    </section>
  );
}

function SuggestionRow({ entry, own }: { entry: Suggestion; own?: Item }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const other = entry.item;
  const found = other.type === "FOUND";
  const score =
    entry.informationScore !== undefined
      ? matchPercent(entry.informationScore)
      : undefined;
  async function message() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>("/conversations", {
        method: "POST",
        body: { userId: other.userId },
      });
      navigate(`/tin-nhan?hoi-thoai=${result.data.id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <li
      className={
        entry.reasons.includes("IMAGE") ? "ai-row visual-suggestion" : "ai-row"
      }
      data-item-id={other.id}
    >
      <div className="ai-pair" aria-hidden="true">
        <span className="ai-thumb">
          <ItemImage
            src={own?.images[0]?.url}
            title={own?.title ?? "Đồ của bạn"}
            category={own?.category?.name}
          />
        </span>
        <span className="ai-ring">
          {score !== undefined ? (
            <svg viewBox="0 0 36 36">
              <circle className="ai-ring-track" cx="18" cy="18" r="15.5" />
              <circle
                className="ai-ring-value"
                cx="18"
                cy="18"
                r="15.5"
                pathLength="100"
                strokeDasharray={`${score} 100`}
              />
            </svg>
          ) : (
            <svg viewBox="0 0 36 36">
              <circle className="ai-ring-band" cx="18" cy="18" r="15.5" />
            </svg>
          )}
          <span className="ai-ring-text">
            {score !== undefined ? (
              <>
                <strong>{score}%</strong>
                <small>trùng khớp</small>
              </>
            ) : (
              <small className="ai-ring-band-text">
                {entry.similarityBand
                  ? bandLabels[entry.similarityBand]
                  : "Giống ảnh"}
              </small>
            )}
          </span>
        </span>
        <span className="ai-thumb">
          <ItemImage
            src={other.images[0]?.url}
            title={other.title}
            category={other.category?.name}
          />
        </span>
      </div>
      <div className="ai-info">
        <div className="ai-chips">
          <StatusBadge status={other.type} group="itemTypeShort" />
          <StatusBadge status={other.status} group="item" />
          {entry.reasons.includes("IMAGE") && (
            <span className="ai-source">
              Giống về hình ảnh
              {entry.similarityBand
                ? ` · ${bandLabels[entry.similarityBand]}`
                : ""}
            </span>
          )}
          {entry.reasons.includes("INFORMATION") && (
            <span className="ai-source">Trùng thông tin</span>
          )}
        </div>
        <h3>
          <Link to={`/do-vat/${other.id}`}>{other.title}</Link>
        </h3>
        <p className="ai-meta">
          <Icon name="pin" width="15" height="15" />
          {[
            other.location?.name,
            `${found ? "nhặt" : "mất"} ngày ${dateLabel(other.eventDate)}`,
            other.owner?.fullName,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {score !== undefined && (
          <span className="sr-only">Trùng khớp {score}% về thông tin.</span>
        )}
        {entry.informationReasons && entry.informationReasons.length > 0 && (
          <ul className="ai-reasons" aria-label="Lý do trùng">
            {entry.informationReasons.map((reason) => (
              <li key={reason}>
                <Icon name="check" width="14" height="14" />
                {reason}
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="ai-actions">
        <Link className="button primary" to={`/do-vat/${other.id}`}>
          Xem tin <Icon name="arrow" width="16" height="16" />
        </Link>
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={() => void message()}
        >
          <Icon name="message" width="17" height="17" />
          {found ? "Nhắn người nhặt" : "Nhắn người đăng"}
        </button>
      </div>
    </li>
  );
}
