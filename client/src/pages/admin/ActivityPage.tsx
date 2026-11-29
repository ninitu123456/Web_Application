import { activityDetailLabel } from "../../lib/display-labels";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useResource } from "../../lib/hooks";
import { invalidate } from "../../lib/api";
import { dayLabel } from "../../lib/time";
import type { ActivityLog, AdminUser } from "../../lib/extended-types";
import type { Item } from "../../lib/types";
import { EmptyState, ErrorState, Loading } from "../../components/ui";
import { Icon } from "../../components/Icon";
import {
  ACTION_LABELS,
  activityLink,
  activityTone,
  activityVerb,
  ENTITY_LABELS,
  TONE_ICON,
} from "./activity-text";
import {
  clock,
  FilterBar,
  FilterChip,
  FilterSelect,
  fullDate,
  PageHeader,
  SearchBox,
  TableFooter,
  useAdminQuery,
} from "./shared";

export { ACTION_LABELS, ENTITY_LABELS };
const detailLabels: Record<string, string> = {
  previousVisibility: "Hiển thị trước",
  visibility: "Hiển thị sau",
  previousStatus: "Trạng thái trước",
  status: "Trạng thái sau",
  reason: "Lý do",
  source: "Nguồn quyết định",
  rejectedClaimCount: "Số yêu cầu nhận đồ bị từ chối",
  decision: "Quyết định",
  autoRejectedClaimCount: "Số yêu cầu nhận đồ tự động bị từ chối",
  automatic: "Tự động",
  side: "Bên xác nhận",
};
/** Vietnam is UTC+7; days picked in the filter are Vietnamese calendar days. */
const VIETNAM_OFFSET = "420";
const shortDay = (value: string) =>
  value.split("-").reverse().slice(0, 2).join("/");

function DateRange({
  from,
  to,
  change,
}: {
  from: string;
  to: string;
  change: (key: "dateFrom" | "dateTo", value: string) => void;
}) {
  const label =
    from || to
      ? `${from ? shortDay(from) : "…"} – ${to ? to.split("-").reverse().join("/") : "nay"}`
      : "Mọi ngày";
  return (
    <details className="adm-range">
      <summary className="adm-select">
        <span>
          Ngày: <b>{label}</b>
        </span>
        <Icon name="chevron" width="16" height="16" />
      </summary>
      <div className="adm-range-pop">
        <label>
          Từ ngày
          <input
            type="date"
            min="1000-01-01"
            max={to || "9999-12-31"}
            value={from}
            onChange={(e) => change("dateFrom", e.target.value)}
          />
        </label>
        <label>
          Đến ngày
          <input
            type="date"
            min={from || "1000-01-01"}
            max="9999-12-31"
            value={to}
            onChange={(e) => change("dateTo", e.target.value)}
          />
        </label>
      </div>
    </details>
  );
}

function LogRow({ log }: { log: ActivityLog }) {
  const [open, setOpen] = useState(false);
  const tone = activityTone(log);
  const link = activityLink(log);
  const details = Object.entries(log.details).filter(
    ([key]) => key in detailLabels,
  );
  const actor =
    log.actor?.fullName ?? (log.actorId ? "Tài khoản đã xóa" : "Hệ thống");
  return (
    <li className="adm-log">
      <div className="adm-log-row">
        <span className={`adm-round ${tone}`} aria-hidden="true">
          <Icon name={TONE_ICON[tone]} width="17" height="17" />
        </span>
        <p>
          {log.actor ? (
            <Link to={`/quan-tri/nguoi-dung/${log.actor.id}`}>
              <strong>{actor}</strong>
            </Link>
          ) : (
            <strong>{actor}</strong>
          )}{" "}
          {activityVerb(log)}{" "}
          {log.target ? (
            link ? (
              <Link className="adm-dotted" to={link}>
                <strong>{log.target.title}</strong>
              </Link>
            ) : (
              <strong>{log.target.title}</strong>
            )
          ) : (
            <span className="muted">
              (
              {ENTITY_LABELS[log.entityType]?.toLocaleLowerCase("vi") ??
                "đối tượng"}{" "}
              không còn tồn tại)
            </span>
          )}
        </p>
        <time dateTime={log.createdAt}>{clock(log.createdAt, true)}</time>
        <button
          type="button"
          className="adm-icon-link"
          aria-expanded={open}
          aria-label={open ? "Ẩn chi tiết" : "Xem chi tiết"}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon
            name="chevron"
            width="16"
            height="16"
            className={open ? "up" : "right"}
          />
        </button>
      </div>
      {open && (
        <div className="adm-log-details">
          <span className="adm-tag">
            {ACTION_LABELS[log.action] || "Hành động khác"}
          </span>
          {details.length ? (
            <dl className="log-details">
              {details.map(([key, value]) => (
                <div key={key}>
                  <dt>{detailLabels[key]}</dt>
                  <dd className="pre-wrap">
                    {activityDetailLabel(key, value, log.entityType)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <span className="muted">Không có chi tiết bổ sung</span>
          )}
        </div>
      )}
    </li>
  );
}

export function AdminActivityPage() {
  const filters = useAdminQuery([
    "action",
    "entityType",
    "entityId",
    "actorId",
    "dateFrom",
    "dateTo",
    "keyword",
    "sort",
  ]);
  const query = { ...filters.query };
  if (query.dateFrom || query.dateTo) query.utcOffset = VIETNAM_OFFSET;
  const result = useResource<ActivityLog[]>("/admin/activity-logs", query);
  const actorId = filters.params.get("actorId");
  const entityType = filters.params.get("entityType") || "";
  const entityId = filters.params.get("entityId");
  const actor = useResource<AdminUser>(
    actorId ? `/admin/users/${actorId}` : null,
  );
  const entityUser = useResource<AdminUser>(
    entityId && entityType === "USER" ? `/admin/users/${entityId}` : null,
  );
  const entityItem = useResource<Item>(
    entityId && entityType === "ITEM" ? `/admin/items/${entityId}` : null,
  );
  const rows = result.data?.data ?? [];
  const entityName =
    entityItem.data?.data.title ??
    entityUser.data?.data.fullName ??
    rows.find((log) => log.target)?.target?.title ??
    "đối tượng đã chọn";
  const groups: [string, ActivityLog[]][] = [];
  for (const log of rows) {
    const label = dayLabel(log.createdAt);
    const heading =
      label === "Hôm nay" || label === "Hôm qua"
        ? `${label} · ${fullDate(log.createdAt)}`
        : label;
    const last = groups.at(-1);
    if (last && last[0] === heading) last[1].push(log);
    else groups.push([heading, [log]]);
  }
  return (
    <>
      <PageHeader
        title="Nhật ký hoạt động"
        lead="Mọi thao tác quan trọng của người dùng và quản trị viên."
      />
      <FilterBar>
        <SearchBox
          value={filters.params.get("keyword") || ""}
          change={(value) => filters.change("keyword", value)}
          placeholder="Tìm theo người thực hiện hoặc đối tượng…"
        />
        <FilterSelect
          label="Hành động"
          value={filters.params.get("action") || ""}
          onChange={(value) => filters.change("action", value)}
          options={[["", "Tất cả"], ...Object.entries(ACTION_LABELS)]}
        />
        <FilterSelect
          label="Đối tượng"
          value={entityType}
          onChange={(value) => filters.change("entityType", value)}
          options={[["", "Tất cả"], ...Object.entries(ENTITY_LABELS)]}
        />
        <DateRange
          from={filters.params.get("dateFrom") || ""}
          to={filters.params.get("dateTo") || ""}
          change={(key, value) => filters.change(key, value)}
        />
      </FilterBar>
      {(actorId || entityId) && (
        <div className="adm-chip-row">
          {actorId && (
            <FilterChip
              label="Người thực hiện"
              name={actor.data?.data.fullName ?? "…"}
              clear={() => filters.change("actorId", "")}
            />
          )}
          {entityId && (
            <FilterChip
              label={ENTITY_LABELS[entityType] ?? "Đối tượng"}
              name={entityName}
              clear={() => filters.change("entityId", "")}
            />
          )}
        </div>
      )}
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : rows.length ? (
        <div className="adm-card adm-logs">
          {groups.map(([heading, logs]) => (
            <section key={heading} aria-label={heading}>
              <h2>{heading}</h2>
              <ul>
                {logs.map((log) => (
                  <LogRow key={log.id} log={log} />
                ))}
              </ul>
            </section>
          ))}
          <TableFooter
            data={result.data?.pagination}
            noun="mục nhật ký"
            change={filters.page}
          />
        </div>
      ) : (
        <EmptyState title="Không có nhật ký phù hợp" />
      )}
      <p className="adm-footnote">
        <Icon name="clock" width="16" height="16" />
        Thời gian hiển thị theo giờ Việt Nam (UTC+7).
      </p>
    </>
  );
}
