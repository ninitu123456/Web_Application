import { Link, useSearchParams } from "react-router-dom";
import { invalidate } from "../lib/api";
import { useResource } from "../lib/hooks";
import { useSaved } from "../lib/saved";
import { timeAgo } from "../lib/time";
import type { Item } from "../lib/types";
import { AccountHeader, Segment } from "../components/AccountShell";
import {
  EmptyState,
  ErrorState,
  ItemCard,
  Loading,
  Pagination,
} from "../components/ui";

const OPEN = new Set(["OPEN", "CLAIM_PENDING"]);

export function SavedItemsPage() {
  const [params, setParams] = useSearchParams();
  const saved = useSaved();
  const type = params.get("loai") || "";
  const sort = params.get("sap-xep") || "";
  // Filters and sorting run on the loaded page, so load a generous page.
  const result = useResource<Item[]>("/saved-items", {
    page: params.get("page") || "1",
    limit: 48,
  });
  // Unsaving on this page hides the card immediately; the list refetches on next visit.
  const items = (result.data?.data ?? []).filter((item) =>
    saved.isSaved(item.id),
  );
  const shown = items
    .filter((item) => !type || item.type === type)
    .map((item, index) => ({ item, index }))
    .sort((a, b) =>
      sort === "dang-mo"
        ? Number(OPEN.has(b.item.status)) - Number(OPEN.has(a.item.status)) ||
          a.index - b.index
        : a.index - b.index,
    )
    .map(({ item }) => item);
  const total = result.data?.pagination?.total;
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };
  return (
    <section className="page-section">
      <AccountHeader
        title="Đã lưu"
        lead={`${typeof total === "number" ? `${total} tin bạn đang theo dõi. ` : ""}Bấm trái tim trên bất kỳ tin nào để lưu.`}
      />
      <div className="acc-toolbar">
        <Segment
          label="Lọc theo loại tin"
          value={type}
          onChange={(key) => set("loai", key)}
          options={[
            { key: "", label: "Tất cả", count: items.length },
            {
              key: "LOST",
              label: "Bị mất",
              count: items.filter((item) => item.type === "LOST").length,
            },
            {
              key: "FOUND",
              label: "Nhặt được",
              count: items.filter((item) => item.type === "FOUND").length,
            },
          ]}
        />
        <Segment
          label="Sắp xếp"
          value={sort}
          onChange={(key) => set("sap-xep", key)}
          options={[
            { key: "", label: "Mới lưu" },
            { key: "dang-mo", label: "Đang mở trước" },
          ]}
        />
      </div>
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : shown.length ? (
        <div className="item-grid acc-saved-grid">
          {shown.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              footer={item.savedAt ? `Lưu ${timeAgo(item.savedAt)}` : undefined}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title={
            items.length
              ? "Không có tin nào trong mục này"
              : "Bạn chưa lưu tin nào"
          }
        >
          <Link className="button secondary" to="/kham-pha">
            Khám phá đồ vật ↗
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
    </section>
  );
}
