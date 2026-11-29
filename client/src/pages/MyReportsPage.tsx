import { Link, useSearchParams } from "react-router-dom";
import { useResource } from "../lib/hooks";
import { invalidate } from "../lib/api";
import type { Report, ReportTarget } from "../lib/extended-types";
import { AccountHeader, Segment, initial } from "../components/AccountShell";
import { Icon } from "../components/Icon";
import {
  dateLabel,
  EmptyState,
  ErrorState,
  ItemImage,
  Loading,
  Pagination,
  StatusBadge,
} from "../components/ui";

/** Admin reference to a report target. Admin pages keep the database ID. */
export function TargetReference({
  type,
  id,
  admin = false,
}: {
  type: ReportTarget;
  id: number;
  admin?: boolean;
}) {
  const label = `${type === "ITEM" ? "Bài đăng" : type === "USER" ? "Tài khoản" : "Yêu cầu nhận đồ"} #${id}`;
  const url =
    type === "ITEM"
      ? admin
        ? `/quan-tri/bai-dang/${id}`
        : `/do-vat/${id}`
      : type === "USER" && admin
        ? `/quan-tri/nguoi-dung/${id}`
        : type === "CLAIM" && admin
          ? `/quan-tri/claims?claim=${id}`
          : null;
  return url ? (
    <Link className="text-link" to={url}>
      {label} ↗
    </Link>
  ) : (
    <span>{label}</span>
  );
}

const KIND: Record<ReportTarget, string> = {
  USER: "Người dùng",
  ITEM: "Bài đăng",
  CLAIM: "Yêu cầu nhận đồ",
};
/** What the reporter sees: a name, never the database ID. */
function ReportedTarget({ report }: { report: Report }) {
  const target = report.target;
  let body;
  if (!target)
    body = <span className="muted">Nội dung không còn khả dụng</span>;
  else if (report.targetType === "USER")
    body = (
      <span className="acc-target-row">
        <span className="avatar small" aria-hidden="true">
          {initial(target.fullName)}
        </span>
        <strong>{target.fullName}</strong>
      </span>
    );
  else {
    const itemId =
      report.targetType === "ITEM" ? report.targetId : target.itemId;
    const title =
      report.targetType === "ITEM"
        ? (target.title ?? "Bài đăng")
        : `Nhận “${target.itemTitle ?? "một món đồ"}”`;
    body = (
      <span className="acc-target-row">
        {report.targetType === "ITEM" && (
          <span className="acc-thumb tiny">
            <ItemImage
              src={target.imageUrl ?? undefined}
              title={title}
              category={target.category}
            />
          </span>
        )}
        {itemId ? (
          <Link className="acc-target-link" to={`/do-vat/${itemId}`}>
            <strong>{title}</strong>
            <Icon name="external" width="14" height="14" />
          </Link>
        ) : (
          <strong>{title}</strong>
        )}
      </span>
    );
  }
  return (
    <>
      <span className="acc-tag">{KIND[report.targetType]}</span>
      {body}
    </>
  );
}

const STEP: Record<string, number> = {
  PENDING: 1,
  REVIEWING: 2,
  RESOLVED: 3,
  DISMISSED: 3,
};
function Progress({ report }: { report: Report }) {
  const reached = STEP[report.status] ?? 1;
  const tone = report.status.toLowerCase();
  return (
    <div className="acc-progress">
      <div
        className={`acc-progress-bar ${tone}`}
        role="img"
        aria-label={`Tiến trình: bước ${reached}/3 — Đã gửi, Đang xem xét, Có kết quả`}
      >
        {[1, 2, 3].map((step) => (
          <i key={step} className={step <= reached ? "on" : undefined} />
        ))}
      </div>
      <small>
        {RESULT[report.status]}
        {report.reviewedAt && ` · cập nhật ${dateLabel(report.reviewedAt)}`}
      </small>
    </div>
  );
}

const STAGES = [
  ["", "Tất cả"],
  ["active", "Đang xử lý"],
  ["done", "Đã có kết quả"],
] as const;

export function MyReportsPage() {
  const [params, setParams] = useSearchParams();
  const stage = params.get("loc") || "";
  const result = useResource<Report[]>("/reports/mine", {
    page: params.get("page") || "1",
    limit: 10,
    stage: stage || undefined,
  });
  // Counts for the filter come from the same endpoint's totals.
  const all = useResource<Report[]>("/reports/mine", { limit: 1 });
  const active = useResource<Report[]>("/reports/mine", {
    limit: 1,
    stage: "active",
  });
  const done = useResource<Report[]>("/reports/mine", {
    limit: 1,
    stage: "done",
  });
  const counts: Record<string, number | undefined> = {
    "": all.data?.pagination?.total,
    active: active.data?.pagination?.total,
    done: done.data?.pagination?.total,
  };
  return (
    <section className="page-section">
      <AccountHeader
        title="Báo cáo của tôi"
        lead="Theo dõi kết quả các báo cáo vi phạm bạn đã gửi."
      />
      <div className="acc-toolbar">
        <Segment
          label="Lọc theo kết quả"
          value={stage}
          onChange={(key) => setParams(key ? { loc: key } : {})}
          options={STAGES.map(([key, label]) => ({
            key,
            label,
            count: counts[key],
          }))}
        />
      </div>
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : result.data?.data.length ? (
        <div className="acc-card acc-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Đối tượng bị báo cáo</th>
                <th scope="col">Lý do</th>
                <th scope="col">Ngày gửi</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Tiến trình</th>
              </tr>
            </thead>
            <tbody>
              {result.data.data.map((report) => (
                <tr key={report.id}>
                  <td data-label="Đối tượng">
                    <ReportedTarget report={report} />
                  </td>
                  <td data-label="Lý do">
                    <strong className="pre-wrap">{report.reason}</strong>
                    {report.description && (
                      <small className="muted pre-wrap">
                        {report.description}
                      </small>
                    )}
                  </td>
                  <td data-label="Ngày gửi">{dateLabel(report.createdAt)}</td>
                  <td data-label="Trạng thái">
                    <StatusBadge status={report.status} group="report" />
                  </td>
                  <td data-label="Tiến trình">
                    <Progress report={report} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title={
            stage
              ? "Không có báo cáo trong mục này"
              : "Bạn chưa gửi báo cáo nào"
          }
        />
      )}
      <Pagination
        data={result.data?.pagination}
        change={(page) =>
          setParams(
            stage ? { loc: stage, page: String(page) } : { page: String(page) },
          )
        }
      />
    </section>
  );
}

const RESULT: Record<string, string> = {
  PENDING: "Đang chờ ban quản trị xem",
  REVIEWING: "Ban quản trị đang xem xét",
  RESOLVED: "Đã xử lý vi phạm",
  DISMISSED: "Không vi phạm quy tắc",
};
