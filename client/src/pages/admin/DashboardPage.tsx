import { Link, useSearchParams } from "react-router-dom";
import { useResource } from "../../lib/hooks";
import { invalidate } from "../../lib/api";
import type { Dashboard } from "../../lib/extended-types";
import { Button, ErrorState, Loading } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { initial } from "../../components/AccountShell";
import { activityVerb } from "./activity-text";
import { ActivityChart, MonthlyBars } from "./Charts";
import { categoryShares, dashboardCsv } from "../../lib/admin-dashboard";
import {
  ago,
  clock,
  FilterSelect,
  fullDate,
  number,
  PageHeader,
} from "./shared";

function download(text: string) {
  const url = URL.createObjectURL(
    new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `findit-tong-quan-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CategoryDonut({ rows }: { rows: Dashboard["categories"] }) {
  const shares = categoryShares(rows);
  if (!shares.total) return <p className="muted">Chưa có bài đăng.</p>;
  return (
    <div className="adm-donut">
      <div
        className="adm-ring"
        style={{ background: shares.background }}
        role="img"
        aria-label={shares.rows
          .map((row) => `${row.label}: ${row.count} bài đăng`)
          .join(", ")}
      >
        <span>
          <strong>{number(shares.total)}</strong>
          <small>bài đăng</small>
        </span>
      </div>
      <ul>
        {shares.rows.map((row) => (
          <li key={row.label}>
            <i style={{ background: row.color }} />
            {row.label}
            <strong>{number(row.count)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

const RANGES = [
  ["7", "7 ngày qua"],
  ["30", "30 ngày qua"],
  ["90", "90 ngày qua"],
] as const;

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const days = ["7", "90"].includes(params.get("khoang") || "")
    ? params.get("khoang")!
    : "30";
  const result = useResource<Dashboard>("/admin/dashboard", { days });
  const now = new Date();
  const header = (
    <PageHeader
      title="Tổng quan hệ thống"
      lead={`Cập nhật lúc ${clock(now)} · ${fullDate(now)}`}
    >
      <FilterSelect
        label="Khoảng thời gian"
        value={days}
        onChange={(value) => setParams(value === "30" ? {} : { khoang: value })}
        options={RANGES}
      />
      <Button variant="secondary" onClick={invalidate}>
        <Icon name="refresh" width="18" height="18" /> Làm mới
      </Button>
      <Button
        disabled={!result.data}
        onClick={() => result.data && download(dashboardCsv(result.data.data))}
      >
        <Icon name="download" width="18" height="18" /> Xuất CSV
      </Button>
    </PageHeader>
  );
  if (result.loading)
    return (
      <div className="adm-dashboard">
        {header}
        <Loading />
      </div>
    );
  if (result.error)
    return (
      <div className="adm-dashboard">
        {header}
        <ErrorState error={result.error} retry={invalidate} />
      </div>
    );
  const data = result.data?.data;
  if (!data) return null;
  const growth = data.growth;
  const queue = data.queue;
  const period = `${days} ngày qua`;
  const kpis = [
    {
      icon: "box",
      tone: "blue",
      tag: period,
      value: growth?.newItems30 ?? 0,
      label: "Bài đăng mới",
      sub: `${number(growth?.newLost30 ?? 0)} Bị mất · ${number(growth?.newFound30 ?? 0)} Nhặt được`,
      to: "/quan-tri/bai-dang",
    },
    {
      icon: "smile",
      tone: "green",
      tag: period,
      value: growth?.returned30 ?? 0,
      label: "Đồ đã trao lại",
      sub: growth?.returned30
        ? `${number(data.items.returned)} món trên toàn hệ thống`
        : "Chưa có giao dịch hoàn tất",
      to: "/quan-tri/bai-dang?status=RETURNED",
    },
    {
      icon: "users",
      tone: "violet",
      tag: `+${number(growth?.newUsers30 ?? 0)} người mới`,
      value: data.users.total,
      label: "Người dùng",
      sub: `trong ${period}`,
      to: "/quan-tri/nguoi-dung",
    },
    {
      icon: "flag",
      tone: "red",
      tag: "Toàn hệ thống",
      value: queue?.reports ?? data.reports.byStatus.PENDING,
      label: "Báo cáo chờ xử lý",
      sub: queue?.overdueReports
        ? `${number(queue.overdueReports)} báo cáo quá 24 giờ`
        : "Không có báo cáo quá hạn",
      to: "/quan-tri/bao-cao?status=PENDING",
    },
  ] as const;
  const queueRows = [
    {
      icon: "flag",
      tone: "red",
      label: "Báo cáo vi phạm",
      sub: queue?.overdueReports
        ? `${number(queue.overdueReports)} quá 24 giờ chưa xem`
        : "Chờ xem xét hoặc đang xem xét",
      count: queue?.reports ?? 0,
      to: "/quan-tri/bao-cao",
    },
    {
      icon: "alert",
      tone: "amber",
      label: "Khiếu nại bàn giao",
      sub: "Bàn giao đang bị khóa, cần quản trị viên",
      count: queue?.disputes ?? 0,
      to: "/quan-tri/khieu-nai",
    },
    {
      icon: "message",
      tone: "blue",
      label: "Hộp thư liên hệ",
      sub: `${number(queue?.contacts ?? 0)} thư chưa xử lý`,
      count: queue?.contacts ?? 0,
      to: "/quan-tri/lien-he",
    },
  ] as const;
  const waiting = queueRows.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className="adm-dashboard">
      {header}
      <div className="adm-kpis">
        {kpis.map((kpi) => (
          <Link key={kpi.label} className="adm-card adm-kpi" to={kpi.to}>
            <span className={`adm-icon ${kpi.tone}`}>
              <Icon name={kpi.icon} width="20" height="20" />
            </span>
            <small className="adm-kpi-tag">{kpi.tag}</small>
            <strong>{number(kpi.value)}</strong>
            <span>{kpi.label}</span>
            <small>{kpi.sub}</small>
          </Link>
        ))}
      </div>
      <div className="adm-row wide-left">
        <section className="adm-card" aria-labelledby="monthly-title">
          <div className="adm-card-head">
            <h2 id="monthly-title">Bài đăng theo tháng</h2>
            <span className="adm-legend">
              <i className="lost" /> Bị mất <i className="found" /> Nhặt được
            </span>
          </div>
          <MonthlyBars rows={data.monthlyItems ?? []} />
        </section>
        <section className="adm-card" aria-labelledby="queue-title">
          <div className="adm-card-head">
            <h2 id="queue-title">Cần xử lý</h2>
            {waiting > 0 && <b className="adm-count-badge">{waiting}</b>}
          </div>
          <div className="adm-queue">
            {queueRows.map((row) => (
              <Link key={row.label} to={row.to}>
                <span className={`adm-icon ${row.tone}`}>
                  <Icon name={row.icon} width="20" height="20" />
                </span>
                <span>
                  <strong>{row.label}</strong>
                  <small>
                    {row.count ? row.sub : "Không còn việc tồn đọng"}
                  </small>
                </span>
                <b className={row.count ? row.tone : "zero"}>{row.count}</b>
                <Icon name="chevron" width="16" height="16" className="right" />
              </Link>
            ))}
          </div>
        </section>
      </div>
      <div className="adm-row wide-right">
        <section className="adm-card" aria-labelledby="category-title">
          <h2 id="category-title">Theo danh mục</h2>
          <CategoryDonut rows={data.categories} />
        </section>
        <section className="adm-card" aria-labelledby="recent-title">
          <div className="adm-card-head">
            <h2 id="recent-title">Hoạt động gần đây</h2>
            <Link className="adm-link" to="/quan-tri/nhat-ky">
              Xem nhật ký <Icon name="arrow" width="16" height="16" />
            </Link>
          </div>
          {data.recentLogs?.length ? (
            <ul className="adm-recent">
              {data.recentLogs.slice(0, 4).map((log) => (
                <li key={log.id}>
                  <span className="avatar" aria-hidden="true">
                    {initial(log.actorName || "Hệ thống")}
                  </span>
                  <p>
                    <strong>{log.actorName || "Hệ thống"}</strong>{" "}
                    {activityVerb(log)}
                    {log.targetTitle && (
                      <>
                        {" "}
                        <strong>{log.targetTitle}</strong>
                      </>
                    )}
                  </p>
                  <time dateTime={log.createdAt}>{ago(log.createdAt)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Chưa có hoạt động.</p>
          )}
        </section>
      </div>
      <section
        className="adm-card adm-activity"
        aria-labelledby="activity-title"
      >
        <h2 id="activity-title">
          Thao tác của quản trị và người dùng · {days} ngày
        </h2>
        <ActivityChart rows={data.recentActivity} days={Number(days)} />
      </section>
    </div>
  );
}
