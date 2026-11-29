import { useAuth } from "../../lib/auth";
import { Icon } from "../../components/Icon";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useResource } from "../../lib/hooks";
import { invalidate } from "../../lib/api";
import { findClaimEvidence } from "../../lib/claim-inspection";
import type {
  AdminClaim,
  AdminUser,
  Dashboard,
} from "../../lib/extended-types";
import type { Claim, Item } from "../../lib/types";
import {
  Button,
  dateLabel,
  EmptyState,
  ErrorState,
  ItemImage,
  Loading,
  Modal,
  StatusBadge,
} from "../../components/ui";
import { ReportButton } from "../../components/ReportButton";
import { MoreMenu, Segment } from "../../components/AccountShell";
import {
  FilterBar,
  FilterChip,
  FilterSelect,
  PageHeader,
  Person,
  ReasonDialog,
  SearchBox,
  Table,
  TableFooter,
  Thumb,
  useAdminQuery,
  useMutation,
} from "./shared";
import { RecusalNotice, useRecusal } from "./ItemsPage";

const SORTS = [
  ["newest", "Mới nhất"],
  ["oldest", "Cũ nhất"],
] as const;
const decidable = (claim: AdminClaim) =>
  claim.status === "PENDING" &&
  claim.item.type === "FOUND" &&
  claim.item.status === "CLAIM_PENDING";

export function AdminClaimsPage() {
  const filters = useAdminQuery([
    "status",
    "itemId",
    "claimantId",
    "keyword",
    "sort",
  ]);
  const result = useResource<AdminClaim[]>("/admin/claims", filters.query);
  const counts = useResource<Dashboard>("/admin/dashboard").data?.data.claims;
  const itemId = filters.params.get("itemId");
  const claimantId = filters.params.get("claimantId");
  const item = useResource<Item>(itemId ? `/admin/items/${itemId}` : null);
  const claimant = useResource<AdminUser>(
    claimantId ? `/admin/users/${claimantId}` : null,
  );
  const [evidence, setEvidence] = useState<AdminClaim | null>(null);
  const [decision, setDecision] = useState<{
    claim: AdminClaim;
    decision: "APPROVE" | "REJECT";
  } | null>(null);
  const status = filters.params.get("status") || "";
  return (
    <>
      <PageHeader
        title="Yêu cầu nhận đồ"
        lead="Quản trị viên chỉ can thiệp khi cần: chủ bài vẫn là người duyệt chính."
      />
      <div className="adm-segment-row">
        <Segment
          label="Lọc theo trạng thái"
          value={status}
          onChange={(key) => filters.change("status", key)}
          options={[
            { key: "", label: "Tất cả", count: counts?.total },
            {
              key: "PENDING",
              label: "Chờ duyệt",
              count: counts?.byStatus.PENDING,
              alert: Boolean(counts?.byStatus.PENDING),
            },
            {
              key: "APPROVED",
              label: "Đã chấp thuận",
              count: counts?.byStatus.APPROVED,
            },
            {
              key: "REJECTED",
              label: "Đã từ chối",
              count: counts?.byStatus.REJECTED,
            },
            {
              key: "COMPLETED",
              label: "Hoàn tất",
              count: counts?.byStatus.COMPLETED,
            },
          ]}
        />
      </div>
      <FilterBar>
        <SearchBox
          value={filters.params.get("keyword") || ""}
          change={(value) => filters.change("keyword", value)}
          placeholder="Tìm theo tên bài đăng hoặc người gửi…"
        />
        <FilterSelect
          label="Sắp xếp"
          value={filters.params.get("sort") || "newest"}
          onChange={(value) =>
            filters.change("sort", value === "newest" ? "" : value)
          }
          options={SORTS}
        />
        {itemId && (
          <FilterChip
            label="Bài đăng"
            name={item.data?.data.title ?? "…"}
            clear={() => filters.change("itemId", "")}
          />
        )}
        {claimantId && (
          <FilterChip
            label="Người gửi"
            name={claimant.data?.data.fullName ?? "…"}
            clear={() => filters.change("claimantId", "")}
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
            "Người gửi yêu cầu",
            "Trạng thái",
            "Ngày gửi",
            "",
          ]}
          footer={
            <TableFooter
              data={result.data.pagination}
              noun="yêu cầu"
              change={filters.page}
            />
          }
        >
          {result.data.data.map((claim) => (
            <tr
              key={claim.id}
              className={
                filters.params.get("claim") === String(claim.id)
                  ? "adm-selected"
                  : undefined
              }
            >
              <td>
                <span className="adm-item">
                  <Thumb
                    src={claim.item.imageUrl}
                    title={claim.item.title}
                    category={claim.item.category}
                  />
                  <span>
                    <Link to={`/quan-tri/bai-dang/${claim.itemId}`}>
                      <strong>{claim.item.title}</strong>
                    </Link>
                    {claim.owner && (
                      <small>Người nhặt: {claim.owner.fullName}</small>
                    )}
                  </span>
                </span>
              </td>
              <td>
                {claim.claimant ? (
                  <Link to={`/quan-tri/nguoi-dung/${claim.claimantId}`}>
                    <Person name={claim.claimant.fullName} small />
                  </Link>
                ) : (
                  "—"
                )}
              </td>
              <td>
                <StatusBadge status={claim.status} group="claim" />
              </td>
              <td>{dateLabel(claim.submittedAt)}</td>
              <td className="adm-actions">
                <Button
                  variant="secondary"
                  className="adm-small"
                  onClick={() => setEvidence(claim)}
                >
                  Bằng chứng
                </Button>
                {decidable(claim) && (
                  <Button
                    className="adm-small"
                    onClick={() => setDecision({ claim, decision: "APPROVE" })}
                  >
                    Chấp thuận
                  </Button>
                )}
                <MoreMenu
                  label={`Thao tác khác cho yêu cầu nhận ${claim.item.title}`}
                >
                  {decidable(claim) && (
                    <button
                      type="button"
                      className="adm-menu-danger"
                      onClick={() => setDecision({ claim, decision: "REJECT" })}
                    >
                      Từ chối yêu cầu
                    </button>
                  )}
                  <Link to={`/quan-tri/bai-dang/${claim.itemId}`}>
                    Xem bài đăng
                  </Link>
                  <Link
                    to={`/quan-tri/nhat-ky?entityType=CLAIM&entityId=${claim.id}`}
                  >
                    Lịch sử xử lý
                  </Link>
                </MoreMenu>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title="Không có yêu cầu nhận đồ phù hợp" />
      )}
      {evidence && (
        <EvidenceDialog claim={evidence} close={() => setEvidence(null)} />
      )}
      {decision && (
        <DecisionDialog
          claim={decision.claim}
          decision={decision.decision}
          close={() => setDecision(null)}
        />
      )}
    </>
  );
}
const claimName = (claim: AdminClaim) => `yêu cầu nhận “${claim.item.title}”`;
function EvidenceDialog({
  claim,
  close,
}: {
  claim: AdminClaim;
  close: () => void;
}) {
  return (
    <Modal
      className="claim-inspector"
      title={`Bằng chứng ${claimName(claim)}`}
      close={close}
    >
      <ClaimComparison claim={claim} />
      <p className="fine-print">
        Bằng chứng chỉ hiển thị cho người gửi, chủ bài và quản trị viên có thẩm
        quyền.
      </p>
      <ReportButton
        targetType="CLAIM"
        targetId={claim.id}
        targetName={`“${claim.item.title}”`}
        label="Báo cáo yêu cầu này"
      />
    </Modal>
  );
}
function ClaimComparison({ claim }: { claim: AdminClaim }) {
  const { user } = useAuth();
  const scope = `${claim.itemId}:${claim.id}:${user?.id}`;
  const [state, setState] = useState<{
    data?: Claim;
    error?: unknown;
    scope?: string;
  }>({});
  const [attempt, setAttempt] = useState(0);
  const item = useResource<Item>(`/admin/items/${claim.itemId}`);
  useEffect(() => {
    const controller = new AbortController();
    setState({ scope });
    findClaimEvidence(claim.itemId, claim.id, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ data, scope });
      },
      (error) => {
        if (!controller.signal.aborted) setState({ error, scope });
      },
    );
    return () => controller.abort();
  }, [scope, attempt, claim.itemId, claim.id]);
  const evidence = state.scope === scope ? state : {};
  const data = item.data?.data;
  return (
    <>
      <div className="admin-claim-comparison">
        <section className="admin-claim-item">
          <h3>Thông tin bài đăng</h3>
          {item.loading ? (
            <Loading />
          ) : item.error ? (
            <ErrorState error={item.error} retry={invalidate} />
          ) : (
            data && (
              <>
                <div className="admin-claim-summary">
                  <div className="admin-claim-image">
                    <ItemImage
                      src={data.images[0]?.url}
                      title={data.title}
                      category={data.category?.name}
                    />
                  </div>
                  <div>
                    <h3>
                      <Link to={`/quan-tri/bai-dang/${data.id}`}>
                        {data.title}
                      </Link>
                    </h3>
                    <div className="badge-row">
                      <StatusBadge status={data.type} group="itemTypeShort" />
                      <StatusBadge status={data.status} group="item" />
                    </div>
                    <p>
                      Người nhặt:{" "}
                      <Link to={`/quan-tri/nguoi-dung/${data.userId}`}>
                        {data.ownerName ??
                          claim.owner?.fullName ??
                          "Xem tài khoản"}
                      </Link>
                    </p>
                    <p>
                      {data.location?.name ?? "Chưa rõ địa điểm"} ·{" "}
                      {dateLabel(data.eventDate)}
                    </p>
                  </div>
                </div>
                <h4>Mô tả công khai</h4>
                <p className="pre-wrap">{data.description}</p>
              </>
            )
          )}
          <p className="admin-claim-sender">
            <Icon name="users" /> Người gửi yêu cầu{" "}
            <Link to={`/quan-tri/nguoi-dung/${claim.claimantId}`}>
              {claim.claimant?.fullName ?? "Xem tài khoản"}
            </Link>
          </p>
          <p>
            Trạng thái yêu cầu:{" "}
            <StatusBadge
              status={evidence.data?.status || claim.status}
              group="claim"
            />
          </p>
          <small>Gửi ngày {dateLabel(claim.submittedAt)}</small>
        </section>
        <section className="admin-private-proof">
          <h3>
            <Icon name="shield" /> Bằng chứng sở hữu
          </h3>
          <span className="badge">Thông tin riêng tư</span>
          {evidence.error ? (
            <ErrorState
              error={evidence.error}
              retry={() => setAttempt((old) => old + 1)}
            />
          ) : evidence.data ? (
            <>
              {evidence.data.answers && evidence.data.answers.length > 0 && (
                <dl className="claim-answers">
                  {evidence.data.answers.map((answer) => (
                    <div key={answer.questionId}>
                      <dt>{answer.question}</dt>
                      <dd>{answer.answer}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <p className="proof pre-wrap">{evidence.data.proofDescription}</p>
            </>
          ) : (
            <Loading />
          )}
          <p className="fine-print">
            Chỉ dùng thông tin này để đối chiếu. Không sao chép bằng chứng vào
            nội dung công khai.
          </p>
        </section>
      </div>
    </>
  );
}
function DecisionDialog({
  claim,
  decision,
  close,
}: {
  claim: AdminClaim;
  decision: "APPROVE" | "REJECT";
  close: () => void;
}) {
  const recusal = useRecusal(claim.itemId, claim.item.userId);
  const mutation = useMutation();
  return (
    <ReasonDialog
      wide
      confirmVariant={decision === "REJECT" ? "danger" : "primary"}
      title={`${decision === "APPROVE" ? "Chấp thuận" : "Từ chối"} ${claimName(claim)}${claim.claimant ? ` của ${claim.claimant.fullName}` : ""}`}
      close={close}
      busy={mutation.busy}
      blocked={recusal.loading || recusal.related === true}
      error={mutation.error}
      note={<RecusalNotice {...recusal} />}
      submit={async (reason) => {
        if (
          await mutation.run(`/admin/claims/${claim.id}/resolve`, {
            decision,
            reason,
          })
        )
          close();
      }}
    >
      <ClaimComparison claim={claim} />
      <p className="notice">
        {decision === "APPROVE"
          ? "Yêu cầu được chấp thuận; bài đăng chuyển sang chờ bàn giao. Các yêu cầu đang chờ khác sẽ bị từ chối. Chủ bài vẫn cần xác nhận khi đã bàn giao đồ."
          : "Yêu cầu được từ chối. Bài đăng trở lại trạng thái đang mở nếu không còn yêu cầu chờ duyệt. Lịch sử yêu cầu vẫn được giữ."}
      </p>
    </ReasonDialog>
  );
}
