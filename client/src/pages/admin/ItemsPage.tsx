import { statusLabel } from "../../lib/display-labels";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useResource } from "../../lib/hooks";
import { invalidate } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { adminHasClaim } from "../../lib/claim-inspection";
import type {
  AdminClaim,
  AdminUser,
  Dashboard,
} from "../../lib/extended-types";
import type { Item } from "../../lib/types";
import {
  dateLabel,
  EmptyState,
  ErrorState,
  ItemImage,
  Loading,
  StatusBadge,
} from "../../components/ui";
import { Icon } from "../../components/Icon";
import { initial, MoreMenu } from "../../components/AccountShell";
import {
  clock,
  FilterBar,
  FilterChip,
  FilterSelect,
  number,
  PageHeader,
  ReasonDialog,
  SearchBox,
  Table,
  TableFooter,
  Thumb,
  useAdminQuery,
  useCrumb,
  useMutation,
} from "./shared";

const VISIBILITY = [
  ["", "Tất cả"],
  ["PUBLIC", "Công khai"],
  ["HIDDEN", "Đã gỡ"],
] as const;
const TYPES = [
  ["", "Tất cả"],
  ["LOST", "Bị mất"],
  ["FOUND", "Nhặt được"],
] as const;
const STATUSES = [
  ["", "Tất cả"],
  ...(["OPEN", "CLAIM_PENDING", "CLAIMED", "RETURNED", "CLOSED"] as const).map(
    (status) => [status, statusLabel(status, "item")] as const,
  ),
] as const;

export function Visibility({ hidden }: { hidden: boolean }) {
  return (
    <span className={`adm-visibility${hidden ? " hidden" : ""}`}>
      <Icon name="eye" width="16" height="16" />
      {hidden ? "Đã gỡ" : "Công khai"}
    </span>
  );
}

export function AdminItemsPage() {
  const filters = useAdminQuery([
    "type",
    "status",
    "visibility",
    "keyword",
    "userId",
  ]);
  const result = useResource<Item[]>("/admin/items", filters.query);
  const totals = useResource<Dashboard>("/admin/dashboard").data?.data.items;
  const userId = filters.params.get("userId");
  const poster = useResource<AdminUser>(
    userId ? `/admin/users/${userId}` : null,
  );
  return (
    <>
      <PageHeader
        title="Bài đăng"
        lead={
          totals &&
          `${number(totals.total)} bài · ${number(totals.reported ?? 0)} bài đang bị báo cáo`
        }
      />
      <FilterBar>
        <SearchBox
          value={filters.params.get("keyword") || ""}
          change={(value) => filters.change("keyword", value)}
          placeholder="Tìm tiêu đề, mô tả…"
        />
        <FilterSelect
          label="Hiển thị"
          value={filters.params.get("visibility") || ""}
          onChange={(value) => filters.change("visibility", value)}
          options={VISIBILITY}
        />
        <FilterSelect
          label="Loại"
          value={filters.params.get("type") || ""}
          onChange={(value) => filters.change("type", value)}
          options={TYPES}
        />
        <FilterSelect
          label="Trạng thái"
          value={filters.params.get("status") || ""}
          onChange={(value) => filters.change("status", value)}
          options={STATUSES}
        />
        {userId && (
          <FilterChip
            label="Người đăng"
            name={poster.data?.data.fullName ?? "…"}
            clear={() => filters.change("userId", "")}
          />
        )}
      </FilterBar>
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : result.data?.data.length ? (
        <Table
          columns={[
            "Bài đăng",
            "Loại",
            "Người đăng",
            "Trạng thái",
            "Hiển thị",
            { label: "Xem", numeric: true },
            { label: "Báo cáo", numeric: true },
            "",
          ]}
          footer={
            <TableFooter
              data={result.data.pagination}
              noun="bài"
              change={filters.page}
            />
          }
        >
          {result.data.data.map((item) => (
            <tr
              key={item.id}
              className={item.stats?.reports ? "adm-flagged" : undefined}
            >
              <td>
                <span className="adm-item">
                  <Thumb
                    src={item.images[0]?.url}
                    title={item.title}
                    category={item.category?.name}
                  />
                  <span>
                    <strong>{item.title}</strong>
                    <small>
                      {item.category?.name ?? "Đồ vật"} ·{" "}
                      {dateLabel(item.eventDate)}
                    </small>
                  </span>
                </span>
              </td>
              <td>
                <StatusBadge status={item.type} group="itemTypeShort" />
              </td>
              <td>
                <Link
                  className="adm-dotted"
                  to={`/quan-tri/nguoi-dung/${item.userId}`}
                >
                  {item.ownerName ?? "Xem người đăng"}
                </Link>
              </td>
              <td>
                <StatusBadge status={item.status} group="item" />
              </td>
              <td>
                <Visibility hidden={item.visibility === "HIDDEN"} />
              </td>
              <td className="num">{item.stats?.views ?? "—"}</td>
              <td className={`num${item.stats?.reports ? " adm-alert" : ""}`}>
                {item.stats?.reports ?? "—"}
              </td>
              <td className="adm-actions">
                <Link
                  className="button secondary adm-small"
                  to={`/quan-tri/bai-dang/${item.id}`}
                >
                  Kiểm tra
                </Link>
                <MoreMenu label={`Thao tác khác cho ${item.title}`}>
                  {item.visibility !== "HIDDEN" && (
                    <Link to={`/do-vat/${item.id}`}>Xem trang công khai</Link>
                  )}
                  {item.type === "FOUND" && (
                    <Link to={`/quan-tri/claims?itemId=${item.id}`}>
                      Xem yêu cầu nhận đồ
                    </Link>
                  )}
                  <Link
                    to={`/quan-tri/nhat-ky?entityType=ITEM&entityId=${item.id}`}
                  >
                    Lịch sử xử lý
                  </Link>
                </MoreMenu>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="Không có bài đăng phù hợp" />
      )}
    </>
  );
}

export function useRecusal(
  itemId: number | undefined,
  ownerId: number | undefined,
) {
  const { user } = useAuth();
  const scope = `${itemId}:${ownerId}:${user?.id}`;
  const [state, setState] = useState<{
    related?: boolean;
    error?: unknown;
    loading: boolean;
    scope?: string;
  }>({ loading: true });
  useEffect(() => {
    const controller = new AbortController();
    if (!itemId || !user) return;
    if (ownerId === user.id) {
      setState({ related: true, loading: false, scope });
      return;
    }
    setState({ loading: true, scope });
    adminHasClaim(itemId, user.id, controller.signal).then(
      (related) => {
        if (!controller.signal.aborted)
          setState({ related, loading: false, scope });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setState({ error, loading: false, scope });
      },
    );
    return () => controller.abort();
  }, [itemId, ownerId, user?.id, scope]);
  return state.scope === scope ? state : { loading: true };
}
/** Only speaks up when the admin may not act: related to the post, or unknown. */
export function RecusalNotice({
  related,
  error,
  loading,
}: {
  related?: boolean;
  error?: unknown;
  loading: boolean;
}) {
  return loading ? (
    <p className="adm-fine">Đang kiểm tra quyền xử lý…</p>
  ) : related ? (
    <p className="notice">
      Bạn là chủ bài hoặc đã gửi yêu cầu nhận đồ cho bài này. Cần quản trị viên
      khác xử lý.
    </p>
  ) : error ? (
    <p className="notice">Chưa xác định được quyền xử lý. Vui lòng thử lại.</p>
  ) : null;
}

function ItemClaims({ item }: { item: Item }) {
  const claims = useResource<AdminClaim[]>("/admin/claims", {
    itemId: item.id,
    limit: 5,
  });
  const rows = claims.data?.data ?? [];
  const total = claims.data?.pagination?.total ?? rows.length;
  return (
    <section className="adm-item-claims" aria-labelledby="item-claims-title">
      <div className="adm-card-head">
        <h2 id="item-claims-title">
          Yêu cầu nhận đồ{" "}
          {total > 0 && <b className="adm-soft-count">{total}</b>}
        </h2>
        <Link className="adm-link" to={`/quan-tri/claims?itemId=${item.id}`}>
          Mở trong Yêu cầu nhận đồ <Icon name="arrow" width="16" height="16" />
        </Link>
      </div>
      {claims.loading ? (
        <Loading />
      ) : rows.length ? (
        <ul className="adm-list">
          {rows.map((claim) => (
            <li key={claim.id}>
              <span className="avatar" aria-hidden="true">
                {initial(claim.claimant?.fullName ?? "?")}
              </span>
              <span className="adm-list-body">
                <strong>{claim.claimant?.fullName ?? "Người gửi"}</strong>
                <small>
                  Gửi lúc {clock(claim.submittedAt)} ·{" "}
                  {dateLabel(claim.submittedAt)}
                </small>
              </span>
              <StatusBadge status={claim.status} group="claim" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Chưa có yêu cầu nhận đồ.</p>
      )}
    </section>
  );
}

export function AdminItemDetailPage() {
  const { id } = useParams();
  const result = useResource<Item>(`/admin/items/${id}`);
  const item = result.data?.data;
  useCrumb(item?.title);
  const recusal = useRecusal(item?.id, item?.userId);
  const mutation = useMutation();
  const [open, setOpen] = useState(false);
  const [visibilityTarget, setVisibilityTarget] = useState<
    "PUBLIC" | "HIDDEN" | null
  >(null);
  if (result.loading) return <Loading />;
  if (result.error)
    return <ErrorState error={result.error} retry={invalidate} />;
  if (!item) return null;
  const eligible =
    item.status === "OPEN" ||
    (item.type === "FOUND" && item.status === "CLAIM_PENDING");
  const hidden = item.visibility === "HIDDEN";
  const blocked = recusal.related === true || recusal.loading || mutation.busy;
  const poster = item.ownerName ?? item.owner?.fullName;
  return (
    <>
      <PageHeader title="Chi tiết bài đăng" />
      <div className="adm-detail-grid item">
        <section className="adm-card adm-item-detail" aria-label={item.title}>
          <div className="adm-item-top">
            <div className="adm-item-photo">
              <ItemImage
                src={item.images[0]?.url}
                title={item.title}
                category={item.category?.name}
              />
            </div>
            <div>
              <div className="adm-chips">
                <StatusBadge status={item.type} group="itemTypeShort" />
                <StatusBadge status={item.status} group="item" />
                <span className={`adm-visibility${hidden ? " hidden" : ""}`}>
                  <Icon name="eye" width="16" height="16" />
                  {hidden ? "Đã gỡ khỏi công khai" : "Đang công khai"}
                </span>
              </div>
              <h2>{item.title}</h2>
              <p className="pre-wrap muted">{item.description}</p>
            </div>
          </div>
          {item.images.length > 1 && (
            <div className="adm-item-gallery">
              {item.images.slice(1).map((image) => (
                <span key={image.id}>
                  <ItemImage src={image.url} title={item.title} />
                </span>
              ))}
            </div>
          )}
          <dl className="adm-info-grid">
            <div>
              <dt>Người đăng</dt>
              <dd>
                <Link to={`/quan-tri/nguoi-dung/${item.userId}`}>
                  {poster ?? "Xem tài khoản"}
                  <Icon name="external" width="14" height="14" />
                </Link>
              </dd>
            </div>
            <div>
              <dt>Danh mục</dt>
              <dd>{item.category?.name ?? "—"}</dd>
            </div>
            <div>
              <dt>Địa điểm</dt>
              <dd>{item.location?.name ?? "Chưa rõ địa điểm"}</dd>
            </div>
            <div>
              <dt>{item.type === "LOST" ? "Ngày mất" : "Ngày nhặt được"}</dt>
              <dd>{dateLabel(item.eventDate)}</dd>
            </div>
            <div>
              <dt>Lượt xem</dt>
              <dd>{item.stats?.views ?? "—"}</dd>
            </div>
            <div>
              <dt>Báo cáo</dt>
              <dd className={item.stats?.reports ? "adm-alert" : undefined}>
                {item.stats?.reports ?? "—"}
              </dd>
            </div>
          </dl>
          {item.type === "FOUND" && <ItemClaims item={item} />}
        </section>
        <aside className="adm-side">
          <section className="adm-card" aria-labelledby="item-actions-title">
            <h2 id="item-actions-title">Thao tác</h2>
            <div className="adm-side-links">
              {!hidden && (
                <Link to={`/do-vat/${item.id}`}>
                  <Icon name="external" width="18" height="18" /> Xem trang công
                  khai
                </Link>
              )}
              <Link
                to={`/quan-tri/nhat-ky?entityType=ITEM&entityId=${item.id}`}
              >
                <Icon name="clock" width="18" height="18" /> Lịch sử xử lý
              </Link>
            </div>
          </section>
          <section
            className="adm-card adm-moderation"
            aria-labelledby="moderation-title"
          >
            <h2 id="moderation-title">Kiểm duyệt</h2>
            <RecusalNotice {...recusal} />
            <div className="adm-choice">
              <div>
                <strong>
                  <Icon
                    name={hidden ? "eye" : "close"}
                    width="18"
                    height="18"
                  />
                  {hidden ? "Khôi phục hiển thị" : "Gỡ khỏi công khai"}
                </strong>
                <p>
                  {hidden
                    ? "Bài đang ẩn khỏi tìm kiếm, gợi ý và link công khai. Khôi phục không mở lại bài đã đóng hoặc đã bàn giao."
                    : "Ẩn khỏi tìm kiếm, gợi ý và link công khai. Dữ liệu, bằng chứng và tiến trình bàn giao giữ nguyên."}
                </p>
              </div>
              <button
                type="button"
                className={`adm-outline ${hidden ? "restore" : "warn"}`}
                disabled={blocked}
                onClick={() =>
                  setVisibilityTarget(hidden ? "PUBLIC" : "HIDDEN")
                }
              >
                {hidden ? "Khôi phục" : "Gỡ bài"}
              </button>
            </div>
            <div className="adm-choice">
              <div>
                <strong>
                  <Icon name="lock" width="18" height="18" /> Đóng bài có lý do
                </strong>
                <p>
                  Không xóa nội dung. Bài đang chờ xác minh thì mọi yêu cầu chờ
                  duyệt sẽ bị từ chối.
                  {!eligible &&
                    " Chỉ đóng được bài đang mở hoặc đang chờ xác minh."}
                </p>
              </div>
              <button
                type="button"
                className="adm-solid-danger"
                disabled={!eligible || blocked}
                onClick={() => setOpen(true)}
              >
                Đóng bài
              </button>
            </div>
          </section>
        </aside>
      </div>
      {visibilityTarget && (
        <ReasonDialog
          title={
            visibilityTarget === "PUBLIC"
              ? "Xác nhận khôi phục hiển thị"
              : "Xác nhận gỡ khỏi công khai"
          }
          confirmVariant={visibilityTarget === "PUBLIC" ? "primary" : "danger"}
          close={() => setVisibilityTarget(null)}
          busy={mutation.busy}
          error={mutation.error}
          blocked={
            recusal.loading ||
            recusal.related === true ||
            (item.visibility ?? "PUBLIC") === visibilityTarget
          }
          note={
            (item.visibility ?? "PUBLIC") === visibilityTarget ? (
              <p className="notice">
                Bài hiện đã ở chế độ hiển thị được yêu cầu. Đóng hộp thoại để
                kiểm tra kết quả trước khi thực hiện thao tác khác.
              </p>
            ) : undefined
          }
          submit={async (reason) => {
            if (
              await mutation.run(`/admin/items/${item.id}/visibility`, {
                visibility: visibilityTarget,
                reason,
              })
            )
              setVisibilityTarget(null);
          }}
        >
          {visibilityTarget === "PUBLIC"
            ? "Bài sẽ xuất hiện lại công khai theo trạng thái hiện tại. Khôi phục không mở lại bài đã đóng hoặc đã bàn giao. Chủ bài sẽ nhận được thông báo."
            : "Người ngoài sẽ không tìm thấy hoặc mở được bài, kể cả bằng link trực tiếp. Chủ bài và admin vẫn có thể xem lại; yêu cầu nhận đồ, bằng chứng và bàn giao hiện có không bị thay đổi. Chủ bài sẽ nhận được thông báo."}
        </ReasonDialog>
      )}
      {open && (
        <ReasonDialog
          title="Xác nhận đóng bài"
          close={() => setOpen(false)}
          busy={mutation.busy}
          error={mutation.error}
          submit={async (reason) => {
            if (await mutation.run(`/admin/items/${item.id}/close`, { reason }))
              setOpen(false);
          }}
        >
          Bài đăng sẽ ngừng nhận yêu cầu và gợi ý đồ vật liên quan. Các yêu cầu
          nhận đồ đang chờ duyệt sẽ bị từ chối. Nội dung vẫn có thể xem công
          khai.
        </ReasonDialog>
      )}
    </>
  );
}
