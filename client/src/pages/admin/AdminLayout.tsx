import {
  startTransition,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { useResource } from "../../lib/hooks";
import type { AdminQueue } from "../../lib/extended-types";
import { BrandMark } from "../../components/Brand";
import { ErrorState, Modal } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { initial } from "../../components/AccountShell";
import { ApiError, getRevision, subscribe } from "../../lib/api";
import { clock, CrumbProvider } from "./shared";
import "./admin.css";

type IconName = Parameters<typeof Icon>[0]["name"];
const GROUPS: {
  label?: string;
  links: [path: string, label: string, icon: IconName][];
}[] = [
  { links: [["", "Tổng quan", "grid"]] },
  {
    label: "Cần xử lý",
    links: [
      ["/bao-cao", "Báo cáo vi phạm", "flag"],
      ["/khieu-nai", "Khiếu nại bàn giao", "alert"],
      ["/lien-he", "Hộp thư liên hệ", "message"],
    ],
  },
  {
    label: "Quản lý",
    links: [
      ["/nguoi-dung", "Người dùng", "users"],
      ["/bai-dang", "Bài đăng", "box"],
      ["/claims", "Yêu cầu nhận đồ", "shield"],
    ],
  },
  {
    label: "Hệ thống",
    links: [
      ["/danh-muc-dia-diem", "Danh mục & địa điểm", "pin"],
      ["/nhat-ky", "Nhật ký hoạt động", "chart"],
    ],
  },
];
const LINKS = GROUPS.flatMap((group) => group.links);
const QUEUE_KEYS: Record<string, keyof AdminQueue> = {
  "/bao-cao": "reports",
  "/khieu-nai": "disputes",
  "/lien-he": "contacts",
};
function AdminNavigation({
  close,
  queue,
}: {
  close?: () => void;
  queue?: AdminQueue;
}) {
  return (
    <nav aria-label="Quản trị" className="adm-nav">
      {GROUPS.map((group, index) => (
        <div className="adm-nav-group" key={group.label ?? index}>
          {group.label && <span className="adm-nav-label">{group.label}</span>}
          {group.links.map(([path, label, icon]) => {
            const key = QUEUE_KEYS[path];
            const count = queue && key ? queue[key] : 0;
            return (
              <NavLink
                key={path}
                end={!path}
                to={`/quan-tri${path}`}
                onClick={close}
              >
                <Icon name={icon} width="19" height="19" />
                <span className="adm-nav-text">{label}</span>
                {count > 0 && (
                  <span
                    className="adm-nav-count"
                    aria-label={`${count} cần xử lý`}
                  >
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
/** Time of the last data refresh: any invalidate() moves it forward. */
function useUpdatedAt() {
  const revision = useSyncExternalStore(subscribe, getRevision);
  const location = useLocation();
  const [at, setAt] = useState(() => new Date());
  useEffect(() => setAt(new Date()), [revision, location.key]);
  return at;
}
export function AdminLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const queueResult = useResource<AdminQueue>(
    user?.role === "ADMIN" ? "/admin/queue" : null,
  );
  const queue = queueResult.data?.data;
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [crumb, setCrumb] = useState<string | null>(null);
  const updatedAt = useUpdatedAt();
  useEffect(() => setOpen(false), [location.pathname]);
  if (user?.role !== "ADMIN")
    return (
      <ErrorState
        error={new ApiError(403, "Khu vực này chỉ dành cho quản trị viên.")}
      />
    );
  const current = LINKS.find(([path]) =>
    path
      ? location.pathname.startsWith(`/quan-tri${path}`)
      : location.pathname === "/quan-tri",
  );
  const record = /\/\d+$/.test(location.pathname);
  return (
    <div className="admin-shell adm-shell">
      <a className="skip-link" href="#admin-main">
        Đến nội dung chính
      </a>
      <aside className="adm-rail">
        <div className="adm-rail-inner">
          <Link
            className="adm-brand"
            to="/quan-tri"
            aria-label="FindIt quản trị"
          >
            <BrandMark size={34} />
            <span>
              <b>
                Find<i>It</i>
              </b>
              <small>Quản trị hệ thống</small>
            </span>
          </Link>
          <AdminNavigation queue={queue} />
          <div className="adm-rail-bottom">
            <Link to="/" className="adm-back">
              <Icon name="arrow" className="flip" width="18" height="18" />
              Về trang người dùng
            </Link>
            <div className="adm-identity">
              <span className="avatar" aria-hidden="true">
                {initial(user.fullName)}
              </span>
              <span>
                <strong>{user.fullName}</strong>
                <small>{user.email}</small>
              </span>
              <button
                type="button"
                className="adm-logout"
                aria-label="Đăng xuất"
                title="Đăng xuất"
                onClick={() => {
                  // Keep auth and BrowserRouter location updates in one transition.
                  startTransition(() => {
                    logout();
                    navigate("/", { replace: true });
                  });
                }}
              >
                <Icon name="exit" width="18" height="18" />
              </button>
            </div>
          </div>
        </div>
      </aside>
      <div className="adm-workspace">
        <header className="adm-topbar">
          <button
            className="icon-button adm-menu-toggle"
            aria-label="Mở điều hướng quản trị"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <nav className="adm-breadcrumb" aria-label="Đường dẫn">
            <Link to="/quan-tri">
              <Icon name="home" width="17" height="17" />
              <span>Quản trị</span>
            </Link>
            {current && current[0] !== "" && (
              <>
                <span aria-hidden="true">/</span>
                {record ? (
                  <Link to={`/quan-tri${current[0]}`}>{current[1]}</Link>
                ) : (
                  <strong aria-current="page">{current[1]}</strong>
                )}
              </>
            )}
            {current?.[0] === "" && (
              <>
                <span aria-hidden="true">/</span>
                <strong aria-current="page">Tổng quan</strong>
              </>
            )}
            {record && (
              <>
                <span aria-hidden="true">/</span>
                <strong aria-current="page">{crumb ?? "…"}</strong>
              </>
            )}
          </nav>
          <span className="adm-updated" role="status">
            <Icon name="clock" width="16" height="16" />
            Cập nhật {clock(updatedAt)}
          </span>
        </header>
        <main id="admin-main" className="adm-content" tabIndex={-1}>
          <CrumbProvider value={setCrumb}>
            <Outlet />
          </CrumbProvider>
        </main>
      </div>
      {open && (
        <Modal
          className="admin-nav-dialog"
          title="Điều hướng quản trị"
          close={() => setOpen(false)}
        >
          <AdminNavigation close={() => setOpen(false)} queue={queue} />
          <Link
            className="button secondary"
            to="/"
            onClick={() => setOpen(false)}
          >
            Về trang người dùng
          </Link>
        </Modal>
      )}
    </div>
  );
}
