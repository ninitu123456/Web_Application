import { statusLabel } from "../../lib/display-labels";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useResource } from "../../lib/hooks";
import { invalidate } from "../../lib/api";
import type { Dashboard, Report, ReportStatus } from "../../lib/extended-types";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Loading,
  StatusBadge,
} from "../../components/ui";
import { Icon } from "../../components/Icon";
import { initial } from "../../components/AccountShell";
import {
  ago,
  clock,
  fullDate,
  MutationError,
  number,
  PageHeader,
  PageNumbers,
  Thumb,
  useAdminQuery,
  useCrumb,
  useMutation,
} from "./shared";

const KIND: Record<string, string> = {
  ITEM: "Bài đăng",
  USER: "Người dùng",
  CLAIM: "Yêu cầu nhận đồ",
};
const STATUS_CARDS: [ReportStatus, string][] = [
  ["PENDING", "Chờ xem xét"],
  ["REVIEWING", "Đang xem xét"],
  ["RESOLVED", "Đã xử lý"],
  ["DISMISSED", "Không vi phạm"],
];
/** What the report is about, by name. */
export function targetName(report: Report) {
  const target = report.target;
  if (!target) return "Nội dung không còn tồn tại";
  if (report.targetType === "USER") return target.fullName ?? "Người dùng";
  if (report.targetType === "CLAIM")
    return `Nhận “${target.itemTitle ?? "một món đồ"}”`;
  return target.title ?? "Bài đăng";
}

export function AdminReportsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const list = useRef<HTMLElement>(null);
  const filters = useAdminQuery(["status"]);
  const result = useResource<Report[]>("/admin/reports", filters.query);
  const summary = useResource<Dashboard>("/admin/dashboard");
  const totals = summary.data?.data.reports;
  const [search, setSearch] = useState("");
  const status = filters.params.get("status") || "";
  const suffix = filters.params.size ? `?${filters.params}` : "";
  const rows = (result.data?.data ?? []).filter((report) => {
    const keyword = search.trim().toLocaleLowerCase("vi");
    return (
      !keyword ||
      [report.reason, targetName(report), report.reporter?.fullName ?? ""]
        .join(" ")
        .toLocaleLowerCase("vi")
        .includes(keyword)
    );
  });
  // Move focus to the detail only when the admin picked a report, not on auto-select.
  const previous = useRef(id);
  const picked = Boolean(previous.current && previous.current !== id);
  useEffect(() => {
    previous.current = id;
  }, [id]);
  // Open the first report instead of an empty detail pane.
  const first = result.data?.data[0]?.id;
  useEffect(() => {
    if (!id && first)
      navigate(`/quan-tri/bao-cao/${first}${suffix}`, { replace: true });
  }, [id, first, suffix, navigate]);
  return (
    <>
      <PageHeader
        title="Báo cáo vi phạm"
        lead="Xem xét các báo cáo người dùng gửi lên."
      />
      <div
        className="adm-status-cards"
        role="group"
        aria-label="Lọc theo trạng thái báo cáo"
      >
        {STATUS_CARDS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="adm-card"
            aria-pressed={status === key}
            onClick={() => {
              const next = status === key ? "" : key;
              navigate(`/quan-tri/bao-cao${next ? `?status=${next}` : ""}`);
            }}
          >
            <strong>{totals ? number(totals.byStatus[key]) : "…"}</strong>
            <span>{label}</span>
          </button>
        ))}
      </div>
      {summary.error && (
        <p className="notice">
          Chưa tải được số liệu tổng báo cáo.{" "}
          <button className="link-button" onClick={invalidate}>
            Thử lại
          </button>
        </p>
      )}
      <div className="adm-split">
        <section
          ref={list}
          tabIndex={-1}
          className="adm-card adm-split-list"
          aria-label="Danh sách báo cáo"
        >
          <label className="adm-search wide">
            <span className="sr-only">Tìm báo cáo</span>
            <Icon name="search" width="18" height="18" />
            <input
              type="search"
              value={search}
              placeholder="Tìm báo cáo…"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          {result.loading ? (
            <Loading />
          ) : result.error ? (
            <ErrorState error={result.error} retry={invalidate} />
          ) : rows.length ? (
            <ul>
              {rows.map((report) => (
                <li key={report.id}>
                  <Link
                    className="adm-split-row"
                    aria-current={String(report.id) === id ? "page" : undefined}
                    to={`/quan-tri/bao-cao/${report.id}${suffix}`}
                  >
                    <span className="adm-split-top">
                      <strong>{report.reason}</strong>
                      <StatusBadge status={report.status} group="report" />
                    </span>
                    <span className="adm-split-target">
                      <span className="adm-tag">{KIND[report.targetType]}</span>
                      {targetName(report)}
                    </span>
                    <small>
                      Gửi bởi {report.reporter?.fullName ?? "người dùng"} ·{" "}
                      {ago(report.createdAt)} trước
                    </small>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Không có báo cáo phù hợp" />
          )}
          {result.data?.pagination && result.data.pagination.totalPages > 1 && (
            <PageNumbers data={result.data.pagination} change={filters.page} />
          )}
        </section>
        <section className="adm-split-detail" aria-label="Chi tiết báo cáo">
          {id ? (
            <ReportDetail key={id} id={id} focus={picked} />
          ) : !result.loading && !result.data?.data.length ? (
            <div className="adm-card">
              <EmptyState title="Không có báo cáo để xem xét" />
            </div>
          ) : (
            <Loading />
          )}
        </section>
      </div>
    </>
  );
}
export const AdminReportDetailPage = AdminReportsPage;

const STEPS = ["Đã nhận", "Xem xét", "Kết luận"];
function ReportSteps({ status }: { status: ReportStatus }) {
  const states: ("done" | "current" | "todo")[] =
    status === "PENDING"
      ? ["done", "current", "todo"]
      : status === "REVIEWING"
        ? ["done", "done", "current"]
        : ["done", "done", "done"];
  return (
    <ol className="acc-steps adm-steps3" aria-label="Tiến trình xử lý báo cáo">
      {STEPS.map((label, index) => {
        const state = states[index];
        return (
          <li
            key={label}
            className={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="acc-step-dot" aria-hidden="true">
              {state === "done" ? (
                <Icon name="check" width="15" height="15" />
              ) : (
                index + 1
              )}
            </span>
            <span className="acc-step-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function ReportedObject({ report }: { report: Report }) {
  const target = report.target;
  if (!target)
    return <p className="muted">Đối tượng bị báo cáo không còn tồn tại.</p>;
  if (report.targetType === "USER")
    return (
      <div className="adm-object">
        <span className="avatar large" aria-hidden="true">
          {initial(target.fullName ?? "?")}
        </span>
        <div>
          <strong>{target.fullName}</strong>
          <small>Tài khoản người dùng</small>
        </div>
        <Link
          className="button secondary adm-small"
          to={`/quan-tri/nguoi-dung/${report.targetId}`}
        >
          Mở tài khoản <Icon name="external" width="14" height="14" />
        </Link>
      </div>
    );
  if (report.targetType === "CLAIM")
    return (
      <div className="adm-object">
        <span className="adm-icon violet">
          <Icon name="shield" width="20" height="20" />
        </span>
        <div>
          <strong>{targetName(report)}</strong>
          <small>Yêu cầu nhận đồ</small>
        </div>
        <Link
          className="button secondary adm-small"
          to={`/quan-tri/claims?claim=${report.targetId}${target.itemId ? `&itemId=${target.itemId}` : ""}`}
        >
          Mở yêu cầu <Icon name="external" width="14" height="14" />
        </Link>
      </div>
    );
  return (
    <div className="adm-object">
      <Thumb
        src={target.imageUrl}
        title={target.title ?? ""}
        category={target.category}
        size={64}
      />
      <div>
        <strong>{target.title}</strong>
        <span className="adm-chips">
          {target.type && (
            <StatusBadge status={target.type} group="itemTypeShort" />
          )}
          {target.status && <StatusBadge status={target.status} group="item" />}
        </span>
        <small>
          {target.ownerName && `Đăng bởi ${target.ownerName}`}
          {target.reportCount !== undefined &&
            ` · ${target.reportCount} báo cáo`}
        </small>
      </div>
      <Link
        className="button secondary adm-small"
        to={`/quan-tri/bai-dang/${report.targetId}`}
      >
        Mở bài <Icon name="external" width="14" height="14" />
      </Link>
    </div>
  );
}

function ReportDetail({ id, focus }: { id: string; focus: boolean }) {
  const result = useResource<Report>(`/admin/reports/${id}`);
  const heading = useRef<HTMLHeadingElement>(null);
  const report = result.data?.data;
  useCrumb(report?.reason);
  useEffect(() => {
    if (report && focus) heading.current?.focus({ preventScroll: true });
  }, [id, Boolean(report), focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const mutation = useMutation();
  const [next, setNext] = useState<ReportStatus | null>(null);
  if (result.loading) return <Loading />;
  if (result.error)
    return <ErrorState error={result.error} retry={invalidate} />;
  if (!report) return null;
  return (
    <section className="adm-card adm-report">
      <div className="adm-report-head">
        <div>
          <span className="adm-tag">
            Báo cáo {KIND[report.targetType].toLocaleLowerCase("vi")}
          </span>
          <h2 ref={heading} tabIndex={-1}>
            {report.reason}
          </h2>
        </div>
        <StatusBadge status={report.status} group="report" />
      </div>
      <blockquote className="adm-quote">
        <p className="pre-wrap">
          {report.description
            ? `“${report.description}”`
            : "Người báo cáo không ghi thêm mô tả."}
        </p>
        <footer>
          —{" "}
          {report.reporter ? (
            <Link to={`/quan-tri/nguoi-dung/${report.reporterId}`}>
              {report.reporter.fullName}
            </Link>
          ) : (
            "Người báo cáo"
          )}{" "}
          · {clock(report.createdAt)}, {fullDate(report.createdAt)}
        </footer>
      </blockquote>
      <h3 className="adm-section-label">Đối tượng bị báo cáo</h3>
      <ReportedObject report={report} />
      <h3 className="adm-section-label">Tiến trình</h3>
      <ReportSteps status={report.status} />
      <p className="adm-warn-note">
        <Icon name="alert" width="18" height="18" />
        Xử lý báo cáo chỉ đổi trạng thái báo cáo. Đóng bài, đình chỉ tài khoản
        hoặc giải quyết yêu cầu nhận đồ là thao tác riêng ở trang đối tượng.
      </p>
      <MutationError error={mutation.error} />
      <div className="adm-card-foot">
        <Link
          className="adm-link"
          to={`/quan-tri/nhat-ky?entityType=REPORT&entityId=${report.id}`}
        >
          Xem nhật ký liên quan
        </Link>
        <div className="adm-head-actions">
          {report.status === "PENDING" && (
            <Button
              disabled={mutation.busy}
              onClick={() => setNext("REVIEWING")}
            >
              Bắt đầu xem xét
            </Button>
          )}
          {report.status === "REVIEWING" && (
            <>
              <Button
                variant="secondary"
                disabled={mutation.busy}
                onClick={() => setNext("DISMISSED")}
              >
                Không vi phạm
              </Button>
              <Button
                disabled={mutation.busy}
                onClick={() => setNext("RESOLVED")}
              >
                Đã xử lý vi phạm
              </Button>
            </>
          )}
          {(report.status === "RESOLVED" || report.status === "DISMISSED") &&
            report.reviewedAt && (
              <span className="muted">
                Kết luận ngày {fullDate(report.reviewedAt)}
              </span>
            )}
        </div>
      </div>
      {next && (
        <ConfirmDialog
          title={`Chuyển báo cáo sang “${statusLabel(next, "report")}”?`}
          close={() => setNext(null)}
          busy={mutation.busy}
          confirm={() => {
            void mutation
              .run(`/admin/reports/${id}`, { status: next })
              .then((success) => {
                if (success) setNext(null);
              });
          }}
        >
          {mutation.error ||
            "Thao tác sẽ được ghi nhật ký. Báo cáo đã kết thúc không thể mở lại. Không thể chuyển về trạng thái trước đó."}
        </ConfirmDialog>
      )}
    </section>
  );
}
