import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useResource } from "../lib/hooks";
import { api, errorText, invalidate } from "../lib/api";
import type {
  Claim,
  Item,
  ItemStatus,
  SuggestionsData,
  UserStats,
} from "../lib/types";
import { itemProgress } from "../components/OverviewWidgets";
import { AccountHeader, MoreMenu, Segment } from "../components/AccountShell";
import { Icon } from "../components/Icon";
import {
  ConfirmDialog,
  dateLabel,
  EmptyState,
  ErrorState,
  ItemImage,
  Loading,
  Pagination,
  StatusBadge,
  useToast,
} from "../components/ui";

const STATUS: [ItemStatus, string][] = [
  ["OPEN", "Đang mở"],
  ["CLAIM_PENDING", "Chờ duyệt"],
  ["CLAIMED", "Chờ bàn giao"],
  ["RETURNED", "Đã trao lại"],
  ["CLOSED", "Đã đóng"],
];
const TYPES = [
  ["", "Tất cả"],
  ["LOST", "Bị mất"],
  ["FOUND", "Nhặt được"],
] as const;

export function MyItemsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get("trang-thai") || "";
  const type = params.get("loai") || "";
  const result = useResource<Item[]>("/items/mine", {
    page: params.get("page") || "1",
    limit: 12,
    status: status || undefined,
    type: type || undefined,
  });
  const stats = useResource<UserStats>("/users/me/stats").data?.data;
  const [closing, setClosing] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const toast = useToast();
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    setParams(next);
  };
  async function close() {
    if (!closing || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`/items/${closing.id}/close`, { method: "PATCH" });
      toast("Đã đóng bài đăng.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setClosing(null);
      invalidate();
      lock.current = false;
      setBusy(false);
    }
  }
  const total = stats?.posts.total;
  const waiting = stats?.incomingPendingClaims;
  return (
    <section className="page-section my-page">
      <AccountHeader
        title="Đồ của tôi"
        lead={
          typeof total === "number"
            ? `${total} tin đăng · ${waiting ?? 0} yêu cầu đang chờ bạn duyệt`
            : "Sửa, đóng bài và xử lý yêu cầu nhận lại ngay tại đây."
        }
        action={
          <Link className="button primary" to="/dang-bai">
            <Icon name="plus" width="17" height="17" /> Đăng tin mới
          </Link>
        }
      />
      <div className="acc-toolbar">
        <Segment
          label="Lọc theo trạng thái"
          value={status}
          onChange={(key) => setFilter("trang-thai", key)}
          options={[
            { key: "", label: "Tất cả", count: total },
            ...STATUS.map(([key, label]) => ({
              key,
              label,
              count: stats?.posts.byStatus?.[key],
            })),
          ]}
        />
        <label className="acc-select">
          <span>Loại:</span>
          <select
            value={type}
            aria-label="Lọc theo loại tin"
            onChange={(event) => setFilter("loai", event.target.value)}
          >
            {TYPES.map(([key, label]) => (
              <option key={key || "all"} value={key}>
                {label}
              </option>
            ))}
          </select>
          <Icon name="chevron" width="16" height="16" />
        </label>
      </div>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : result.data?.data.length ? (
        <div className="acc-card acc-list">
          {result.data.data.map((item) => (
            <MyItemRow
              key={item.id}
              item={item}
              busy={busy}
              close={() => setClosing(item)}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title={
            status || type
              ? "Không có tin nào khớp bộ lọc"
              : "Bạn chưa có bài đăng nào"
          }
        >
          <Link className="button secondary" to="/dang-bai">
            Đăng bài đầu tiên ↗
          </Link>
        </EmptyState>
      )}
      <Pagination
        data={result.data?.pagination}
        change={(page) => {
          const next = new URLSearchParams(params);
          next.set("page", String(page));
          setParams(next);
        }}
      />
      {closing && (
        <ConfirmDialog
          title={`Đóng tin “${closing.title}”?`}
          busy={busy}
          close={() => setClosing(null)}
          confirm={() => void close()}
        >
          Bài đăng sẽ ngừng nhận yêu cầu và gợi ý đồ vật liên quan. Nội dung vẫn
          có thể được xem công khai.
        </ConfirmDialog>
      )}
    </section>
  );
}

function MyItemRow({
  item,
  busy,
  close,
}: {
  item: Item;
  busy: boolean;
  close: () => void;
}) {
  const editable = item.status === "OPEN" && item.visibility !== "HIDDEN";
  const reviewing = item.type === "FOUND" && item.status === "CLAIM_PENDING";
  const searching = item.type === "LOST" && item.status === "OPEN";
  // Only fetch what this row shows: who is waiting, or how many AI suggestions.
  const claims = useResource<Claim[]>(
    reviewing ? `/items/${item.id}/claims` : null,
    { page: 1, limit: 10 },
  );
  const suggestions = useResource<SuggestionsData>(
    searching && item.visibility !== "HIDDEN"
      ? `/items/${item.id}/suggestions`
      : null,
    { page: 1, limit: 1 },
  );
  const waiting = (claims.data?.data ?? []).filter(
    (claim) => claim.status === "PENDING",
  );
  const found = suggestions.data?.data.totalUnique ?? 0;
  const views = item.stats?.views;
  return (
    <article className="acc-row">
      <Link
        className="acc-row-image"
        to={`/do-vat/${item.id}`}
        tabIndex={-1}
        aria-hidden="true"
      >
        <ItemImage
          src={item.images[0]?.url}
          title={item.title}
          category={item.category?.name}
        />
      </Link>
      <div className="acc-row-body">
        <div className="acc-chips">
          <StatusBadge status={item.type} group="itemTypeShort" />
          <StatusBadge status={item.status} group="item" />
          {item.visibility === "HIDDEN" && (
            <span className="badge">Đã gỡ khỏi công khai</span>
          )}
        </div>
        <h2>
          <Link to={`/do-vat/${item.id}`}>{item.title}</Link>
        </h2>
        <p className="acc-meta">
          <Icon name="pin" width="15" height="15" />
          {item.location?.name || "Chưa rõ địa điểm"} ·{" "}
          {item.type === "LOST" ? "Mất" : "Nhặt"} ngày{" "}
          {dateLabel(item.eventDate)}
          {typeof views === "number" && ` · ${views} lượt xem`}
        </p>
        {reviewing ? (
          <p className="acc-note warn">
            <Icon name="shield" width="15" height="15" />
            {waiting.length && waiting[0].claimant?.fullName
              ? `${waiting.length} yêu cầu từ ${waiting[0].claimant.fullName}${waiting.length > 1 ? " và người khác" : ""} đang chờ bạn`
              : itemProgress(item)}
          </p>
        ) : searching ? (
          <p className="acc-note info">
            <Icon name="sparkle" width="15" height="15" />
            AI đang so khớp với tin mới mỗi ngày
            {found > 0 && ` · ${found} gợi ý`}
          </p>
        ) : (
          <p className="acc-note">{itemProgress(item)}</p>
        )}
      </div>
      <div className="acc-row-actions">
        {reviewing && (
          <Link
            className="button primary acc-small"
            to={`/do-vat/${item.id}?tab=claims#received-claims`}
          >
            Duyệt yêu cầu
          </Link>
        )}
        {item.type === "FOUND" && item.status === "CLAIMED" && (
          <Link
            className="button secondary acc-small"
            to="/yeu-cau-cua-toi?tab=gui-den-toi"
          >
            Hẹn bàn giao
          </Link>
        )}
        {searching && found > 0 && (
          <Link
            className="button secondary acc-small"
            to={`/do-vat/${item.id}?tab=matches#suggestions-title`}
          >
            Xem gợi ý
          </Link>
        )}
        {editable && (
          <Link
            className="button secondary acc-small"
            to={`/do-vat/${item.id}/sua`}
            aria-label={`Sửa ${item.title}`}
          >
            Sửa
          </Link>
        )}
        <MoreMenu label={`Thao tác khác cho ${item.title}`}>
          <Link to={`/do-vat/${item.id}`}>Chi tiết</Link>
          {item.type === "FOUND" &&
            ["OPEN", "RETURNED"].includes(item.status) && (
              <Link to={`/do-vat/${item.id}?tab=claims`}>Yêu cầu nhận đồ</Link>
            )}
          {editable && (
            <button type="button" disabled={busy} onClick={close}>
              {item.type === "LOST" ? "Đã tìm thấy · Đóng tin" : "Đóng bài"}
            </button>
          )}
        </MoreMenu>
      </div>
    </article>
  );
}
