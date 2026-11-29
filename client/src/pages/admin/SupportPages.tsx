import { Link } from "react-router-dom";
import { invalidate } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import type {
  ContactMessage,
  ContactTopic,
  HandoverDispute,
} from "../../lib/types";
import { Button, EmptyState, ErrorState, Loading } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { initial, Segment } from "../../components/AccountShell";
import {
  clock,
  fullDate,
  MutationError,
  PageHeader,
  PageNumbers,
  TableFooter,
  Thumb,
  useAdminQuery,
  useMutation,
} from "./shared";

export const CONTACT_TOPICS: Record<ContactTopic, string> = {
  GENERAL: "Câu hỏi chung",
  ACCOUNT: "Tài khoản",
  ITEM: "Bài đăng / đồ vật",
  REPORT: "Báo cáo vi phạm",
  OTHER: "Khác",
};
/** Total for a filter without loading its rows. */
function useTotal(path: string, query: Record<string, string>) {
  return useResource<unknown[]>(path, { ...query, limit: 1 }).data?.pagination
    ?.total;
}
const mail = (email: string, subject?: string) =>
  `mailto:${email}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;

/* ---------- Contact inbox ---------- */
const CONTACT_STATES: Record<string, string | undefined> = {
  "": "NEW",
  HANDLED: "HANDLED",
  ALL: undefined,
};
export function AdminContactPage() {
  const filters = useAdminQuery([]);
  const tab = filters.params.get("status") || "";
  const status = CONTACT_STATES[tab] ?? "NEW";
  const result = useResource<ContactMessage[]>("/admin/contact-messages", {
    ...filters.query,
    status: tab === "ALL" ? undefined : status,
  });
  const counts = {
    open: useTotal("/admin/contact-messages", { status: "NEW" }),
    handled: useTotal("/admin/contact-messages", { status: "HANDLED" }),
    all: useTotal("/admin/contact-messages", {}),
  };
  const rows = result.data?.data ?? [];
  const chosen = filters.params.get("thu");
  const selected = rows.find((row) => String(row.id) === chosen) ?? rows[0];
  const mutation = useMutation();
  const choose = (id: number) => {
    const next = new URLSearchParams(filters.params);
    next.set("thu", String(id));
    filters.setParams(next, { replace: true });
  };
  return (
    <>
      <PageHeader
        title="Hộp thư liên hệ"
        lead="Tin nhắn gửi từ trang Liên hệ."
      />
      <div className="adm-segment-row">
        <Segment
          tabs
          label="Trạng thái thư"
          value={tab}
          onChange={(key) => filters.setParams(key ? { status: key } : {})}
          options={[
            { key: "", label: "Chưa xử lý", count: counts.open },
            { key: "HANDLED", label: "Đã xử lý", count: counts.handled },
            { key: "ALL", label: "Tất cả", count: counts.all },
          ]}
        />
      </div>
      <MutationError error={mutation.error} />
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : rows.length && selected ? (
        <div className="adm-split">
          <section
            className="adm-card adm-split-list"
            aria-label="Danh sách thư"
          >
            <ul>
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="adm-split-row"
                    aria-current={row === selected ? "true" : undefined}
                    onClick={() => choose(row.id)}
                  >
                    <span className="adm-split-top">
                      <strong>{row.fullName}</strong>
                      <small>{clock(row.createdAt)}</small>
                    </span>
                    <span className="adm-tag">{CONTACT_TOPICS[row.topic]}</span>
                    <span className="adm-ellipsis muted">{row.body}</span>
                  </button>
                </li>
              ))}
            </ul>
            {result.data?.pagination &&
              result.data.pagination.totalPages > 1 && (
                <PageNumbers
                  data={result.data.pagination}
                  change={filters.page}
                />
              )}
          </section>
          <section
            className="adm-card adm-mail"
            aria-label={`Thư của ${selected.fullName}`}
          >
            <header>
              <span className="avatar large" aria-hidden="true">
                {initial(selected.fullName)}
              </span>
              <div>
                <strong>{selected.fullName}</strong>
                <small>
                  {selected.email}
                  {selected.userId && (
                    <>
                      {" · "}
                      <Link
                        className="adm-dotted"
                        to={`/quan-tri/nguoi-dung/${selected.userId}`}
                      >
                        Xem tài khoản
                      </Link>
                    </>
                  )}
                </small>
              </div>
              <time dateTime={selected.createdAt}>
                {clock(selected.createdAt)} · {fullDate(selected.createdAt)}
              </time>
            </header>
            <span className="adm-tag">
              Chủ đề: {CONTACT_TOPICS[selected.topic]}
            </span>
            <div className="adm-mail-body">
              <p className="pre-wrap">{selected.body}</p>
              {selected.itemUrl && (
                <a href={selected.itemUrl} target="_blank" rel="noreferrer">
                  Liên kết đính kèm{" "}
                  <Icon name="external" width="14" height="14" />
                </a>
              )}
            </div>
            <footer className="adm-card-foot">
              <p className="muted">
                {selected.status === "NEW"
                  ? "Trả lời qua email người gửi, sau đó đánh dấu đã xử lý."
                  : `Đã xử lý${selected.handledAt ? ` lúc ${clock(selected.handledAt)} · ${fullDate(selected.handledAt)}` : ""}.`}
              </p>
              <div className="adm-head-actions">
                <a
                  className="button secondary"
                  href={mail(
                    selected.email,
                    `Re: ${CONTACT_TOPICS[selected.topic]} – FindIt`,
                  )}
                >
                  <Icon name="mail" width="18" height="18" /> Trả lời qua email
                </a>
                {selected.status === "NEW" && (
                  <Button
                    disabled={mutation.busy}
                    onClick={() =>
                      void mutation.run(
                        `/admin/contact-messages/${selected.id}/handle`,
                      )
                    }
                  >
                    <Icon name="check" width="18" height="18" /> Đánh dấu đã xử
                    lý
                  </Button>
                )}
              </div>
            </footer>
          </section>
        </div>
      ) : (
        <EmptyState
          title={
            tab === "HANDLED"
              ? "Chưa có liên hệ đã xử lý"
              : tab === "ALL"
                ? "Chưa có liên hệ nào"
                : "Không có liên hệ mới"
          }
        />
      )}
    </>
  );
}

/* ---------- Handover disputes ---------- */
function Side({
  label,
  name,
  userId,
  email,
  state,
  subject,
}: {
  label: string;
  name: string;
  userId: number;
  email?: string;
  state: string;
  subject: string;
}) {
  return (
    <div className="adm-party">
      <span className="adm-section-label">{label}</span>
      <div className="adm-party-person">
        <span className="avatar" aria-hidden="true">
          {initial(name)}
        </span>
        <span>
          <Link to={`/quan-tri/nguoi-dung/${userId}`}>
            <strong>{name}</strong>
          </Link>
          <small>{state}</small>
        </span>
      </div>
      {email && (
        <a className="button secondary adm-small" href={mail(email, subject)}>
          <Icon name="mail" width="16" height="16" /> Liên hệ
        </a>
      )}
    </div>
  );
}
function DisputeCard({ row }: { row: HandoverDispute }) {
  const mutation = useMutation();
  const subject = `Khiếu nại bàn giao: ${row.item.title}`;
  const confirmed = (at?: string | null, done = "Đã xác nhận") =>
    at ? `${done} lúc ${clock(at)}` : "Chưa xác nhận";
  const byOwner = row.disputedBy?.id === row.owner.id;
  const byClaimant = row.disputedBy?.id === row.claimant.id;
  return (
    <article
      className="adm-card adm-dispute"
      aria-label={`Khiếu nại ${row.item.title}`}
    >
      <header>
        <Thumb
          src={row.itemImageUrl}
          title={row.item.title}
          category={row.itemCategory}
          size={64}
        />
        <div>
          <h2>
            <Link to={`/quan-tri/bai-dang/${row.item.id}`}>
              {row.item.title}
            </Link>
          </h2>
          <small>
            Mở lúc {clock(row.disputedAt)} · {fullDate(row.disputedAt)}
            {row.resolvedAt
              ? ` · đã đóng ${fullDate(row.resolvedAt)}`
              : " · bàn giao đang bị khóa"}
          </small>
        </div>
        <span
          className={`badge ${row.resolvedAt ? "status-returned" : "status-rejected"} dot`}
        >
          {row.resolvedAt ? "Đã đóng" : "Đang mở"}
        </span>
      </header>
      <div className="adm-parties">
        <Side
          label="Người nhặt (giao đồ)"
          name={row.owner.fullName}
          userId={row.owner.id}
          email={row.ownerEmail}
          state={
            byOwner
              ? "Người báo sự cố"
              : confirmed(row.ownerConfirmedAt, "Đã xác nhận giao")
          }
          subject={subject}
        />
        <Icon
          name="arrow"
          className="adm-parties-arrow"
          width="20"
          height="20"
        />
        <Side
          label="Người nhận"
          name={row.claimant.fullName}
          userId={row.claimant.id}
          email={row.claimantEmail}
          state={
            byClaimant
              ? "Người báo sự cố"
              : confirmed(row.claimantConfirmedAt, "Đã xác nhận nhận")
          }
          subject={subject}
        />
        <div className="adm-party">
          <span className="adm-section-label">Lịch hẹn</span>
          {row.appointment ? (
            <>
              <strong>
                {clock(row.appointment.at)} · {fullDate(row.appointment.at)}
              </strong>
              <small>{row.appointment.place}</small>
              <small className="muted">
                {row.appointment.status === "ACCEPTED"
                  ? "Đã chốt"
                  : "Chờ bên kia đồng ý"}
              </small>
            </>
          ) : (
            <strong>Chưa có lịch hẹn</strong>
          )}
        </div>
      </div>
      <blockquote className="adm-quote is-danger">
        <p className="pre-wrap">“{row.reason}”</p>
        <footer>
          — {row.disputedBy?.fullName ?? "Một bên"} · {clock(row.disputedAt)}
        </footer>
      </blockquote>
      <MutationError error={mutation.error} />
      <footer className="adm-card-foot">
        <p className="muted">
          {row.resolvedAt
            ? "Khiếu nại đã đóng; hai bên có thể tiếp tục xác nhận bàn giao."
            : "Liên hệ hai bên trước, sau đó đóng khiếu nại để họ tiếp tục bàn giao."}
        </p>
        <div className="adm-head-actions">
          <Link
            className="button secondary"
            to={`/quan-tri/claims?itemId=${row.item.id}&claim=${row.claimId}`}
          >
            Xem yêu cầu
          </Link>
          {!row.resolvedAt && (
            <Button
              disabled={mutation.busy}
              onClick={() =>
                void mutation.run(
                  `/admin/handover-disputes/${row.claimId}/resolve`,
                )
              }
            >
              Đóng khiếu nại
            </Button>
          )}
        </div>
      </footer>
    </article>
  );
}
export function AdminDisputesPage() {
  const filters = useAdminQuery([]);
  const status =
    filters.params.get("status") === "RESOLVED" ? "RESOLVED" : "OPEN";
  const result = useResource<HandoverDispute[]>("/admin/handover-disputes", {
    ...filters.query,
    status,
  });
  const counts = {
    open: useTotal("/admin/handover-disputes", { status: "OPEN" }),
    resolved: useTotal("/admin/handover-disputes", { status: "RESOLVED" }),
  };
  return (
    <>
      <PageHeader
        title="Khiếu nại bàn giao"
        lead="Khi một bên báo sự cố, xác nhận bàn giao bị khóa cho đến khi quản trị viên đóng khiếu nại."
      />
      <div className="adm-segment-row">
        <Segment
          tabs
          label="Trạng thái khiếu nại"
          value={status}
          onChange={(key) =>
            filters.setParams(key === "RESOLVED" ? { status: key } : {})
          }
          options={[
            { key: "OPEN", label: "Đang mở", count: counts.open },
            { key: "RESOLVED", label: "Đã đóng", count: counts.resolved },
          ]}
        />
      </div>
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : result.data?.data.length ? (
        <div className="adm-stack">
          {result.data.data.map((row) => (
            <DisputeCard key={row.claimId} row={row} />
          ))}
          <TableFooter
            data={result.data.pagination}
            noun="khiếu nại"
            change={filters.page}
          />
        </div>
      ) : (
        <EmptyState
          title={
            status === "OPEN"
              ? "Không có khiếu nại đang mở"
              : "Chưa có khiếu nại đã đóng"
          }
        />
      )}
    </>
  );
}
