import { useNotificationArrival } from "../lib/notification-navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, errorText, invalidate } from "../lib/api";
import { useResource } from "../lib/hooks";
import type {
  Claim,
  ClaimStatus,
  Item,
  UserStats,
  VerificationQuestion,
} from "../lib/types";
import { ReportButton } from "../components/ReportButton";
import {
  HandoverPanel,
  handoverItem,
  type HandoverItem,
} from "../components/HandoverPanel";
import { AccountHeader, MoreMenu, Segment } from "../components/AccountShell";
import { Icon } from "../components/Icon";
import {
  Button,
  ConfirmDialog,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  ItemImage,
  Loading,
  Modal,
  Pagination,
  StatusBadge,
  Textarea,
  useToast,
} from "../components/ui";

export function ClaimModal({
  itemId,
  questions = [],
  close,
}: {
  itemId: number;
  questions?: VerificationQuestion[];
  close: () => void;
}) {
  const [proof, setProof] = useState("");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const toast = useToast();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    if (!proof.trim()) {
      setError("Vui lòng nhập bằng chứng xác minh đồ vật là của bạn.");
      return;
    }
    if (new TextEncoder().encode(proof.trim()).length > 65535) {
      setError("Bằng chứng quá dài. Vui lòng rút ngắn.");
      return;
    }
    if (questions.some((question) => !answers[question.id]?.trim())) {
      setError("Vui lòng trả lời đủ các câu hỏi xác minh của người nhặt.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`/items/${itemId}/claims`, {
        method: "POST",
        body: {
          proofDescription: proof.trim(),
          ...(questions.length
            ? {
                answers: questions.map((question) => ({
                  questionId: question.id,
                  answer: answers[question.id].trim(),
                })),
              }
            : {}),
        },
      });
      toast("Đã gửi yêu cầu nhận đồ. Theo dõi tại mục Yêu cầu nhận đồ.");
      close();
      invalidate();
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Yêu cầu nhận đồ"
      close={close}
      busy={busy}
      dismissible={
        !proof.trim() && !Object.values(answers).some((value) => value.trim())
      }
    >
      <p className="muted">
        Hãy cung cấp đặc điểm riêng mà chỉ chủ sở hữu biết. Bằng chứng chỉ được
        hiển thị cho bạn, chủ bài và quản trị viên có thẩm quyền.
      </p>
      <form onSubmit={submit}>
        {questions.length > 0 && (
          <fieldset className="verify-questions">
            <legend>Câu hỏi xác minh từ người nhặt</legend>
            {questions.map((question, index) => (
              <Input
                key={question.id}
                label={`${index + 1}. ${question.question}`}
                value={answers[question.id] ?? ""}
                maxLength={300}
                required
                disabled={busy}
                onChange={(e) =>
                  setAnswers((old) => ({
                    ...old,
                    [question.id]: e.target.value,
                  }))
                }
              />
            ))}
          </fieldset>
        )}
        <Textarea
          label="Bằng chứng sở hữu"
          placeholder="Ví dụ: chi tiết đặc biệt, vết xước, vật dụng bên trong…"
          rows={5}
          value={proof}
          onChange={(e) => setProof(e.target.value)}
          required
          disabled={busy}
        />
        <p className="fine-print">
          Bạn chỉ có thể gửi một yêu cầu cho bài đăng này, kể cả khi bị từ chối.
        </p>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={close}
          >
            Hủy
          </Button>
          <Button disabled={busy}>
            {busy ? "Đang gửi…" : "Gửi yêu cầu →"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
type Action = "approve" | "reject";
const actionLabel: Record<Action, string> = {
  approve: "Chấp thuận",
  reject: "Từ chối",
};
const shortDate = (value: string) => dateLabel(value).slice(0, 5);
const STAGES: Record<string, ClaimStatus[]> = {
  "dang-xu-ly": ["PENDING", "APPROVED"],
  "da-xong": ["REJECTED", "COMPLETED"],
};

/**
 * Requests on one found item, for its owner. "panel" is the item-page list;
 * "cards" is the account page, one card per request with a shared stepper.
 */
export function ReceivedClaims({
  itemId,
  item,
  canAct,
  onReady,
  layout = "panel",
  statuses,
}: {
  itemId: number;
  item?: Item;
  canAct: boolean;
  onReady?: (ready: boolean) => void;
  layout?: "panel" | "cards";
  /** Cards only: show requests in these states. */
  statuses?: ClaimStatus[];
}) {
  const [page, setPage] = useState(1);
  const result = useResource<Claim[]>(`/items/${itemId}/claims`, {
    page,
    limit: 10,
  });
  const [action, setAction] = useState<{ claim: Claim; type: Action } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const toast = useToast();
  useEffect(() => {
    onReady?.(Boolean(result.data && !result.loading && !result.error));
  }, [result.data, result.loading, result.error, onReady]);
  async function perform() {
    if (!action || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`/claims/${action.claim.id}/${action.type}`, {
        method: "PATCH",
      });
      toast("Đã cập nhật yêu cầu và trạng thái bài đăng.");
      setPage(1);
      setAction(null);
      invalidate();
    } catch (e) {
      setError(errorText(e));
      setAction(null);
      invalidate();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const name = (claim: Claim) =>
    claim.claimant?.fullName || "Người gửi yêu cầu";
  const dialog = action && (
    <ConfirmDialog
      title={`${actionLabel[action.type]} yêu cầu của ${name(action.claim)}?`}
      close={() => setAction(null)}
      busy={busy}
      confirm={() => void perform()}
    >
      {action.type === "approve"
        ? "Đồ vật sẽ chuyển sang chờ bàn giao. Các yêu cầu đang chờ khác sẽ bị từ chối."
        : "Người gửi sẽ không thể tạo lại yêu cầu cho bài đăng này."}
    </ConfirmDialog>
  );
  const errorLine = error && (
    <p className="inline-error" role="alert">
      {error}
    </p>
  );
  if (layout === "cards") {
    if (result.loading) return <Loading />;
    if (result.error)
      return <ErrorState error={result.error} retry={invalidate} />;
    const rows = (result.data?.data ?? []).filter(
      (claim) => !statuses || statuses.includes(claim.status),
    );
    const info = item ? handoverItem(item) : undefined;
    return (
      <>
        {errorLine}
        {rows.map((claim) => (
          <ClaimCard
            key={claim.id}
            claimId={claim.id}
            status={claim.status}
            item={{
              id: itemId,
              title: item?.title ?? "Một món đồ",
              imageUrl: item?.images[0]?.url,
              category: item?.category?.name,
              location: item?.location?.name,
              visibility: item?.visibility,
            }}
            person={["Người gửi", name(claim)]}
            submittedAt={claim.submittedAt}
            waitingFor="bạn"
            proofLabel="Bằng chứng người gửi (chỉ bạn và người gửi thấy)"
            proofOpen={claim.status === "PENDING"}
            claim={claim}
            pendingActions={
              canAct ? (
                <>
                  <Button
                    disabled={busy}
                    variant="secondary"
                    onClick={() => setAction({ claim, type: "reject" })}
                  >
                    Từ chối
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => setAction({ claim, type: "approve" })}
                  >
                    Duyệt yêu cầu
                  </Button>
                </>
              ) : undefined
            }
            rejected={{
              title: "Bạn đã từ chối yêu cầu này",
              text: "Người gửi không thể tạo lại yêu cầu cho bài đăng này.",
            }}
            handover={
              <HandoverPanel
                claimId={claim.id}
                role="OWNER"
                item={info}
                claimantName={claim.claimant?.fullName}
                readOnly={!canAct}
                variant="embedded"
              />
            }
          />
        ))}
        <Pagination data={result.data?.pagination} change={setPage} />
        {dialog}
      </>
    );
  }
  return (
    <section>
      <div className="section-heading">
        <h2>Yêu cầu nhận được</h2>
        <span className="muted">Bằng chứng riêng tư</span>
      </div>
      {errorLine}
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : result.data?.data.length ? (
        <div className="claim-list">
          {result.data.data.map((claim) => (
            <article
              className="panel claim-card"
              key={claim.id}
              id={`claim-${claim.id}`}
              tabIndex={-1}
            >
              <div className="section-heading">
                <div>
                  <h3>{name(claim)}</h3>
                  <small className="muted">
                    Gửi ngày {dateLabel(claim.submittedAt)}
                  </small>
                </div>
                <StatusBadge status={claim.status} group="claim" />
              </div>
              <ClaimEvidence claim={claim} />
              {["APPROVED", "COMPLETED"].includes(claim.status) && (
                <HandoverPanel
                  claimId={claim.id}
                  role="OWNER"
                  item={item ? handoverItem(item) : undefined}
                  claimantName={claim.claimant?.fullName}
                  readOnly={!canAct}
                />
              )}
              <ReportButton
                targetType="CLAIM"
                targetId={claim.id}
                targetName={item ? `“${item.title}”` : undefined}
                label="Báo cáo yêu cầu này"
              />
              {canAct && claim.status === "PENDING" && (
                <div className="actions">
                  <Button
                    disabled={busy}
                    variant="secondary"
                    onClick={() => setAction({ claim, type: "reject" })}
                  >
                    Từ chối
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => setAction({ claim, type: "approve" })}
                  >
                    Chấp thuận →
                  </Button>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <EmptyState title="Chưa có yêu cầu nhận đồ" />
      )}
      <Pagination data={result.data?.pagination} change={setPage} />
      {dialog}
    </section>
  );
}

function ClaimEvidence({ claim }: { claim: Claim }) {
  return (
    <>
      {claim.answers && claim.answers.length > 0 && (
        <dl className="claim-answers">
          {claim.answers.map((answer) => (
            <div key={answer.questionId}>
              <dt>{answer.question}</dt>
              <dd>{answer.answer}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="proof">
        <span className="eyebrow">BẰNG CHỨNG SỞ HỮU</span>
        <p>{claim.proofDescription}</p>
      </div>
    </>
  );
}

const STEPS = ["Đã gửi", "Chủ tin duyệt", "Hẹn & bàn giao", "Hoàn tất"];
/** One stepper for every request state; a rejection turns step 2 red. */
export function ClaimSteps({ status }: { status: ClaimStatus }) {
  const done = status === "COMPLETED" ? 4 : status === "APPROVED" ? 2 : 1;
  return (
    <ol className="acc-steps" aria-label="Tiến trình yêu cầu">
      {STEPS.map((label, index) => {
        const rejected = status === "REJECTED" && index === 1;
        const state = rejected
          ? "rejected"
          : index < done
            ? "done"
            : index === done && status !== "REJECTED"
              ? "current"
              : "todo";
        return (
          <li
            key={label}
            className={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="acc-step-dot" aria-hidden="true">
              {state === "done" ? (
                <Icon name="check" width="15" height="15" />
              ) : rejected ? (
                <Icon name="close" width="15" height="15" />
              ) : (
                index + 1
              )}
            </span>
            <span className="acc-step-label">
              {rejected ? "Bị từ chối" : label}
              {(state === "done" || rejected) && (
                <span className="sr-only">
                  {rejected ? " (đã dừng)" : " (đã xong)"}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function NextBox({
  tone,
  icon,
  title,
  children,
  actions,
}: {
  tone: "info" | "warn" | "danger";
  icon: "calendar" | "clock" | "alert";
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={`acc-next ${tone}`} role="status">
      <Icon name={icon} />
      <div>
        <strong>{title}</strong>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="acc-next-actions">{actions}</div>}
    </div>
  );
}

/** Shared request card for both sides of a claim. */
function ClaimCard({
  claimId,
  status,
  item,
  person,
  submittedAt,
  waitingFor,
  proofLabel,
  proofOpen = false,
  claim,
  pendingActions,
  rejected,
  handover,
  extra,
}: {
  claimId: number;
  status: ClaimStatus;
  item: {
    id: number;
    title: string;
    imageUrl?: string | null;
    category?: string | null;
    location?: string | null;
    visibility?: "PUBLIC" | "HIDDEN";
  };
  person: [string, string | undefined];
  submittedAt: string;
  /** Who reviews a pending request, as shown in the status box. */
  waitingFor: string;
  proofLabel: string;
  proofOpen?: boolean;
  claim: Claim;
  pendingActions?: ReactNode;
  rejected: { title: string; text: string };
  handover: ReactNode;
  extra?: ReactNode;
}) {
  const hidden = item.visibility === "HIDDEN";
  return (
    <article
      className="acc-card acc-claim"
      id={`claim-${claimId}`}
      tabIndex={-1}
      aria-label={`Yêu cầu nhận ${item.title}`}
    >
      <header className="acc-claim-head">
        <span className="acc-thumb large">
          <ItemImage
            src={hidden ? undefined : (item.imageUrl ?? undefined)}
            title={item.title}
            category={item.category}
          />
        </span>
        <div className="acc-claim-title">
          <h2>
            {hidden ? (
              item.title
            ) : (
              <Link to={`/do-vat/${item.id}`}>
                {item.title}
                <Icon name="external" width="14" height="14" />
              </Link>
            )}
          </h2>
          <p className="muted">
            {person[1] && (
              <>
                {person[0]}: <strong>{person[1]}</strong> ·{" "}
              </>
            )}
            {item.location && <>{item.location} · </>}
            gửi yêu cầu {shortDate(submittedAt)}
          </p>
        </div>
        <StatusBadge status={status} group="claim" />
        <MoreMenu label={`Thao tác khác cho yêu cầu nhận ${item.title}`}>
          {!hidden && <Link to={`/do-vat/${item.id}`}>Xem tin đăng</Link>}
          <ReportButton
            targetType="CLAIM"
            targetId={claimId}
            targetName={`“${item.title}”`}
            label="Báo cáo yêu cầu này"
          />
        </MoreMenu>
      </header>
      <ClaimSteps status={status} />
      {hidden && (
        <p className="notice">
          Bài đăng đã được gỡ khỏi phần công khai. Lịch sử yêu cầu và bằng chứng
          vẫn được giữ; hãy theo dõi kết quả tại đây.
        </p>
      )}
      {status === "PENDING" && (
        <NextBox
          tone="warn"
          icon="clock"
          title={`Đang chờ ${waitingFor} kiểm tra bằng chứng`}
          actions={pendingActions}
        >
          {pendingActions
            ? "Đối chiếu câu trả lời xác minh và bằng chứng trước khi duyệt."
            : "Bạn sẽ nhận thông báo ngay khi có kết quả."}
        </NextBox>
      )}
      {status === "REJECTED" && (
        <NextBox tone="danger" icon="alert" title={rejected.title}>
          {rejected.text}
        </NextBox>
      )}
      {(status === "APPROVED" || status === "COMPLETED") && handover}
      {extra}
      <details className="acc-proof" open={proofOpen}>
        <summary>
          <Icon name="lock" width="15" height="15" /> {proofLabel}
          <Icon name="chevron" width="15" height="15" />
        </summary>
        <ClaimEvidence claim={claim} />
      </details>
    </article>
  );
}

/** Keep returned items visible so both parties can revisit the handover record. */
function ReceivedForMe({ statuses }: { statuses?: ClaimStatus[] }) {
  const mine = useResource<Item[]>("/items/mine", { limit: 100 });
  if (mine.loading) return <Loading />;
  if (mine.error) return <ErrorState error={mine.error} retry={invalidate} />;
  const active = (mine.data?.data ?? []).filter(
    (item) =>
      item.type === "FOUND" &&
      ["CLAIM_PENDING", "CLAIMED", "RETURNED"].includes(item.status),
  );
  if (!active.length)
    return (
      <EmptyState title="Chưa có yêu cầu nào cần bạn xử lý">
        <p className="muted">
          Khi có người gửi yêu cầu nhận lại đồ bạn nhặt được, yêu cầu sẽ hiện ở
          đây để bạn đối chiếu câu trả lời và chấp thuận.
        </p>
      </EmptyState>
    );
  return (
    <div className="acc-claims">
      {active.map((item) => (
        <ReceivedClaims
          key={item.id}
          itemId={item.id}
          item={item}
          canAct={item.visibility !== "HIDDEN"}
          layout="cards"
          statuses={statuses}
        />
      ))}
    </div>
  );
}

export function MyClaimsPage() {
  const [params, setParams] = useSearchParams();
  const received = params.get("tab") === "gui-den-toi";
  const stage = params.get("loc") || "";
  const statuses = STAGES[stage];
  const result = useResource<Claim[]>(received ? null : "/claims/mine", {
    page: params.get("page") || "1",
    limit: 10,
  });
  const stats = useResource<UserStats>("/users/me/stats").data?.data;
  const arrival = useNotificationArrival({
    claimIds: result.data?.data.map((claim) => claim.id),
  });
  const change = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    next.delete("notification");
    setParams(next);
  };
  const rows = (result.data?.data ?? []).filter(
    (claim) => !statuses || statuses.includes(claim.status),
  );
  return (
    <section className="page-section">
      {arrival.error && (
        <p className="notice" role="alert">
          {arrival.error}
        </p>
      )}
      <AccountHeader
        title="Yêu cầu nhận đồ"
        lead="Theo dõi các yêu cầu bạn đã gửi và yêu cầu người khác gửi cho đồ bạn nhặt được."
      />
      <div className="acc-toolbar">
        <Segment
          tabs
          label="Loại yêu cầu"
          value={received ? "gui-den-toi" : ""}
          onChange={(key) => {
            const next = new URLSearchParams();
            if (key) next.set("tab", key);
            if (stage) next.set("loc", stage);
            setParams(next);
          }}
          options={[
            { key: "", label: "Tôi đã gửi", count: stats?.claims.sent },
            {
              key: "gui-den-toi",
              label: "Gửi đến tôi",
              count: stats?.incomingPendingClaims,
              alert: Boolean(stats?.incomingPendingClaims),
            },
          ]}
        />
        <Segment
          label="Lọc theo tiến trình"
          value={stage}
          onChange={(key) => change("loc", key)}
          options={[
            { key: "", label: "Tất cả" },
            { key: "dang-xu-ly", label: "Đang xử lý" },
            { key: "da-xong", label: "Đã xong" },
          ]}
        />
      </div>
      {received ? (
        <ReceivedForMe statuses={statuses} />
      ) : result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : rows.length ? (
        <div className="acc-claims">
          {rows.map((claim) => (
            <SentClaim claim={claim} key={claim.id} />
          ))}
        </div>
      ) : (
        <EmptyState
          title={
            result.data?.data.length
              ? "Không có yêu cầu nào trong mục này"
              : "Bạn chưa gửi yêu cầu nào"
          }
        >
          <Link className="button secondary" to="/kham-pha">
            Khám phá đồ vật ↗
          </Link>
        </EmptyState>
      )}
      {!received && (
        <Pagination
          data={result.data?.pagination}
          change={(page) => {
            const next = new URLSearchParams(params);
            next.set("page", String(page));
            setParams(next);
          }}
        />
      )}
    </section>
  );
}

function SentClaim({ claim }: { claim: Claim }) {
  const owner = claim.owner?.fullName;
  const hidden = claim.item?.visibility === "HIDDEN";
  const item: HandoverItem | undefined = claim.item && {
    id: claim.itemId,
    title: claim.item.title,
    status: claim.item.status,
    category: claim.item.category,
    visibility: claim.item.visibility,
    ownerName: owner,
    // Defined (even null) so the panel does not refetch the public item.
    imageUrl: claim.item.imageUrl ?? null,
  };
  return (
    <ClaimCard
      claimId={claim.id}
      status={claim.status}
      item={{
        id: claim.itemId,
        title: claim.item?.title ?? "Một món đồ",
        imageUrl: claim.item?.imageUrl,
        category: claim.item?.category,
        location: claim.item?.location,
        visibility: claim.item?.visibility,
      }}
      person={["Người nhặt", owner]}
      submittedAt={claim.submittedAt}
      waitingFor={owner ?? "người nhặt"}
      proofLabel="Bằng chứng bạn đã gửi (chỉ bạn và người nhặt thấy)"
      claim={claim}
      rejected={{
        title: "Yêu cầu đã bị từ chối",
        text: "Bạn không thể gửi lại yêu cầu cho tin này. Hãy tiếp tục tìm trong Khám phá.",
      }}
      handover={
        <HandoverPanel
          claimId={claim.id}
          role="CLAIMANT"
          item={item}
          ownerName={owner}
          variant="embedded"
          actions={
            !hidden && claim.status === "APPROVED" ? (
              <Link
                className="button secondary"
                to={`/do-vat/${claim.itemId}#contact-action`}
              >
                <Icon name="message" width="17" height="17" />
                {owner
                  ? `Nhắn ${owner.trim().split(/\s+/).at(-1)}`
                  : "Nhắn người nhặt"}
              </Link>
            ) : undefined
          }
        />
      }
      extra={
        claim.completedAt && (
          <p className="muted">
            Đã bàn giao ngày {dateLabel(claim.completedAt)}
          </p>
        )
      }
    />
  );
}
