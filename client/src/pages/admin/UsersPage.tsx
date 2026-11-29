import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useResource } from "../../lib/hooks";
import { invalidate } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type {
  ActivityLog,
  AdminUser,
  Dashboard,
} from "../../lib/extended-types";
import type { Item } from "../../lib/types";
import {
  ConfirmDialog,
  dateLabel,
  EmptyState,
  ErrorState,
  Loading,
  StatusBadge,
} from "../../components/ui";
import { Icon } from "../../components/Icon";
import { initial, MoreMenu } from "../../components/AccountShell";
import { activityVerb } from "./activity-text";
import {
  clock,
  FilterBar,
  FilterSelect,
  MutationError,
  number,
  PageHeader,
  Person,
  SearchBox,
  Table,
  TableFooter,
  Thumb,
  useAdminQuery,
  useCrumb,
  useMutation,
} from "./shared";

/** Suspend or restore, behind the existing confirmation dialog. */
function AccountStatusAction({
  user,
  look,
}: {
  user: AdminUser;
  look: "danger-zone" | "menu";
}) {
  const { user: current } = useAuth();
  const mutation = useMutation();
  const [confirm, setConfirm] = useState(false);
  const next = user.accountStatus === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
  const self = current?.id === user.id;
  const label =
    next === "SUSPENDED" ? "Đình chỉ tài khoản" : "Khôi phục tài khoản";
  return (
    <>
      {look === "danger-zone" && <MutationError error={mutation.error} />}
      {look === "danger-zone" && self && (
        <p className="adm-fine">
          Đây là tài khoản của bạn. Không thể tự thay đổi trạng thái tài khoản.
        </p>
      )}
      <button
        type="button"
        className={
          look === "danger-zone"
            ? `adm-danger-button${next === "ACTIVE" ? " restore" : ""}`
            : undefined
        }
        disabled={self || mutation.busy}
        onClick={() => setConfirm(true)}
      >
        {label}
      </button>
      {confirm && (
        <ConfirmDialog
          title={
            next === "SUSPENDED"
              ? `Đình chỉ tài khoản ${user.fullName}?`
              : `Khôi phục tài khoản ${user.fullName}?`
          }
          close={() => setConfirm(false)}
          busy={mutation.busy}
          confirm={() => {
            void mutation
              .run(`/admin/users/${user.id}/status`, { status: next })
              .then((success) => {
                if (success) setConfirm(false);
              });
          }}
        >
          {mutation.error ||
            (next === "SUSPENDED"
              ? "Tài khoản sẽ không thể đăng nhập hoặc tiếp tục sử dụng FindIt, kể cả khi đang đăng nhập. Không thể đình chỉ quản trị viên đang hoạt động cuối cùng."
              : "Tài khoản có thể đăng nhập và sử dụng lại hệ thống.")}
        </ConfirmDialog>
      )}
    </>
  );
}
function RoleCell({ role }: { role: AdminUser["role"] }) {
  return role === "ADMIN" ? (
    <StatusBadge status={role} group="role" />
  ) : (
    <span className="muted">Người dùng</span>
  );
}

const ROLES = [
  ["", "Tất cả"],
  ["USER", "Người dùng"],
  ["ADMIN", "Quản trị viên"],
] as const;
const STATES = [
  ["", "Tất cả"],
  ["ACTIVE", "Đang hoạt động"],
  ["SUSPENDED", "Đã đình chỉ"],
] as const;

export function AdminUsersPage() {
  const filters = useAdminQuery(["accountStatus", "role", "keyword"]);
  const result = useResource<AdminUser[]>("/admin/users", filters.query);
  const totals = useResource<Dashboard>("/admin/dashboard").data?.data.users;
  const rows = result.data?.data ?? [];
  return (
    <>
      <PageHeader
        title="Người dùng"
        lead={
          totals &&
          `${number(totals.total)} tài khoản · ${number(totals.admins ?? 0)} quản trị viên · ${number(totals.suspended)} bị đình chỉ`
        }
      />
      <FilterBar>
        <SearchBox
          value={filters.params.get("keyword") || ""}
          change={(value) => filters.change("keyword", value)}
          placeholder="Tìm theo tên hoặc email…"
        />
        <FilterSelect
          label="Vai trò"
          value={filters.params.get("role") || ""}
          onChange={(value) => filters.change("role", value)}
          options={ROLES}
        />
        <FilterSelect
          label="Trạng thái"
          value={filters.params.get("accountStatus") || ""}
          onChange={(value) => filters.change("accountStatus", value)}
          options={STATES}
        />
      </FilterBar>
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : rows.length ? (
        <Table
          columns={[
            "Người dùng",
            "Vai trò",
            "Trạng thái",
            { label: "Bài đăng", numeric: true },
            { label: "Bị báo cáo", numeric: true },
            "Tham gia",
            "",
          ]}
          footer={
            <TableFooter
              data={result.data?.pagination}
              noun="tài khoản"
              change={filters.page}
            />
          }
        >
          {rows.map((user) => (
            <tr key={user.id}>
              <td>
                <Person name={user.fullName} sub={user.email} />
              </td>
              <td>
                <RoleCell role={user.role} />
              </td>
              <td>
                <StatusBadge status={user.accountStatus} group="account" />
              </td>
              <td className="num">{user.stats?.items ?? "—"}</td>
              <td className={`num${user.stats?.reports ? " adm-alert" : ""}`}>
                {user.stats?.reports ?? "—"}
              </td>
              <td>{dateLabel(user.createdAt)}</td>
              <td className="adm-actions">
                <Link
                  className="button secondary adm-small"
                  to={`/quan-tri/nguoi-dung/${user.id}`}
                >
                  Chi tiết
                </Link>
                <MoreMenu label={`Thao tác khác cho ${user.fullName}`}>
                  <AccountStatusAction user={user} look="menu" />
                  <Link to={`/quan-tri/bai-dang?userId=${user.id}`}>
                    Xem bài đăng
                  </Link>
                  <Link to={`/quan-tri/nhat-ky?actorId=${user.id}`}>
                    Xem nhật ký hoạt động
                  </Link>
                </MoreMenu>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="Không có tài khoản phù hợp" />
      )}
    </>
  );
}

export function AdminUserDetailPage() {
  const { id } = useParams();
  const result = useResource<AdminUser>(`/admin/users/${id}`);
  const user = result.data?.data;
  useCrumb(user?.fullName);
  const posts = useResource<Item[]>(user ? "/admin/items" : null, {
    userId: id,
    limit: 5,
  });
  const logs = useResource<ActivityLog[]>(
    user ? "/admin/activity-logs" : null,
    { actorId: id, limit: 5 },
  );
  if (result.loading) return <Loading />;
  if (result.error)
    return <ErrorState error={result.error} retry={invalidate} />;
  if (!user) return null;
  const stats = [
    {
      icon: "box",
      tone: "blue",
      value: user.stats?.items ?? 0,
      label: "Bài đăng",
    },
    {
      icon: "shield",
      tone: "violet",
      value: user.stats?.claims ?? 0,
      label: "Yêu cầu đã gửi",
    },
    {
      icon: "flag",
      tone: "red",
      value: user.stats?.reports ?? 0,
      label: "Bị báo cáo",
    },
    {
      icon: "calendar",
      tone: "green",
      value: dateLabel(user.createdAt),
      label: "Tham gia",
    },
  ] as const;
  return (
    <>
      <PageHeader title={user.fullName} />
      <div className="adm-detail-grid">
        <section className="adm-card adm-profile" aria-label="Hồ sơ">
          <span className="avatar xl" aria-hidden="true">
            {initial(user.fullName)}
          </span>
          <h2>{user.fullName}</h2>
          <p className="muted">{user.email}</p>
          <div className="adm-chips">
            <span
              className={`badge ${user.role === "ADMIN" ? "status-approved" : "status-open"}`}
            >
              {user.role === "ADMIN" ? "Quản trị viên" : "Người dùng"}
            </span>
            <StatusBadge status={user.accountStatus} group="account" />
          </div>
          <dl className="adm-facts">
            <div>
              <dt>Vai trò</dt>
              <dd>{user.role === "ADMIN" ? "Quản trị viên" : "Người dùng"}</dd>
            </div>
            <div>
              <dt>Tham gia</dt>
              <dd>{dateLabel(user.createdAt)}</dd>
            </div>
          </dl>
          <div className="adm-danger">
            <strong>Vùng nguy hiểm</strong>
            <p>
              {user.accountStatus === "ACTIVE"
                ? "Tài khoản bị đình chỉ sẽ không đăng nhập được. Có thể khôi phục sau."
                : "Tài khoản đang bị đình chỉ. Khôi phục để người dùng đăng nhập lại."}
            </p>
            <AccountStatusAction user={user} look="danger-zone" />
          </div>
        </section>
        <div className="adm-detail-main">
          <div className="adm-stat-tiles">
            {stats.map((stat) => (
              <div className="adm-card adm-tile" key={stat.label}>
                <span className={`adm-icon ${stat.tone}`}>
                  <Icon name={stat.icon} width="19" height="19" />
                </span>
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>
          <section className="adm-card" aria-labelledby="posts-title">
            <div className="adm-card-head">
              <h2 id="posts-title">Bài đăng của người này</h2>
              <Link
                className="adm-link"
                to={`/quan-tri/bai-dang?userId=${user.id}`}
              >
                Xem trong Bài đăng <Icon name="arrow" width="16" height="16" />
              </Link>
            </div>
            {posts.loading ? (
              <Loading />
            ) : posts.data?.data.length ? (
              <ul className="adm-list">
                {posts.data.data.map((item) => (
                  <li key={item.id}>
                    <Thumb
                      src={item.images[0]?.url}
                      title={item.title}
                      category={item.category?.name}
                      size={48}
                    />
                    <span className="adm-list-body">
                      <strong>{item.title}</strong>
                      <span className="adm-chips">
                        <StatusBadge status={item.type} group="itemTypeShort" />
                        <StatusBadge status={item.status} group="item" />
                      </span>
                    </span>
                    <Link
                      className="adm-icon-link"
                      to={`/quan-tri/bai-dang/${item.id}`}
                      aria-label={`Kiểm tra ${item.title}`}
                    >
                      <Icon name="external" width="16" height="16" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Người này chưa đăng tin nào.</p>
            )}
          </section>
          <section className="adm-card" aria-labelledby="logs-title">
            <div className="adm-card-head">
              <h2 id="logs-title">Hoạt động gần đây</h2>
              <Link
                className="adm-link"
                to={`/quan-tri/nhat-ky?actorId=${user.id}`}
              >
                Mở nhật ký đầy đủ <Icon name="arrow" width="16" height="16" />
              </Link>
            </div>
            {logs.loading ? (
              <Loading />
            ) : logs.data?.data.length ? (
              <ul className="adm-timeline">
                {logs.data.data.map((log) => (
                  <li key={log.id}>
                    <p>
                      {activityVerb(log)}
                      {log.target && (
                        <>
                          {" "}
                          <strong>{log.target.title}</strong>
                        </>
                      )}
                    </p>
                    <time dateTime={log.createdAt}>
                      {clock(log.createdAt)} ·{" "}
                      {dateLabel(log.createdAt).slice(0, 5)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Chưa có hoạt động được ghi nhật ký.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
