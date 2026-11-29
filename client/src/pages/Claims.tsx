import { useNotificationArrival } from "../lib/notification-navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, errorText, invalidate } from "../lib/api";
import { useResource } from "../lib/hooks";
import { sentStamp } from "../lib/time";
import type { Claim, ClaimStatus, Item, UserStats } from "../lib/types";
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
  ItemImage,
  Loading,
  Modal,
  Pagination,
  StatusBadge,
  useToast,
} from "../components/ui";

const ANSWER_MAX = 300;
const count = (value: string) => Array.from(value).length;

/**
 * "Đây là đồ của bạn?": the claimant answers every verification question of
 * the post. Legacy FOUND posts without questions still take a free-text proof.
 */
export function ClaimModal({ item, close }: { item: Item; close: () => void }) {
  const questions = item.verificationQuestions ?? [];
  const legacy = questions.length === 0;
  const [proof, setProof] = useState("");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const toast = useToast();
  const formId = useId();
  const answered = questions.filter((question) =>
    answers[question.id]?.trim(),
  ).length;
  const complete = legacy
    ? Boolean(proof.trim())
    : answered === questions.length;
  const touched =
    Boolean(proof.trim()) ||
    Object.values(answers).some((value) => value.trim());
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    if (legacy) {
      if (!proof.trim()) {
        setError("Vui lòng mô tả đặc điểm chứng minh đồ vật là của bạn.");
        return;
      }
      if (new TextEncoder().encode(proof.trim()).length > 65535) {
        setError("Mô tả quá dài. Vui lòng rút ngắn.");
        return;
      }
    } else if (answered !== questions.length) {
      setError("Vui lòng trả lời đủ các câu hỏi xác minh của người nhặt.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`/items/${item.id}/claims`, {
        method: "POST",
        body: legacy
          ? { proofDescription: proof.trim() }
          : {
              answers: questions.map((question) => ({
                questionId: question.id,
                answer: answers[question.id].trim(),
              })),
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
      title="Đây là đồ của bạn?"
      description={
        legacy
          ? "Mô tả đặc điểm riêng chỉ chủ nhân biết để gửi yêu cầu nhận lại."
          : "Trả lời câu hỏi của người nhặt để gửi yêu cầu nhận lại."
      }
      className="claim-modal"
      close={close}
      busy={busy}
      dismissible={!touched}
    >
      <div className="cm-item">
        <span className="cm-thumb">
          <ItemImage
            src={item.images[0]?.url}
            title={item.title}
            category={item.category?.name}
          />
        </span>
        <div className="cm-item-text">
          <strong>{item.title}</strong>
          <small>
            <Icon name="pin" width="14" height="14" />
            {[
              item.location?.name,
              `nhặt ngày ${dateLabel(item.eventDate)}`,
              item.owner?.fullName,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        <StatusBadge status={item.type} group="itemTypeShort" />
      </div>
      <form onSubmit={submit} noValidate>
        {legacy ? (
          <div className="cm-question">
            <label htmlFor={`${formId}-proof`}>
              Mô tả đặc điểm chỉ chủ nhân biết
            </label>
            <textarea
              id={`${formId}-proof`}
              rows={4}
              value={proof}
              placeholder="Ví dụ: đồ bên trong, chữ khắc, vết xước, hình dán…"
              disabled={busy}
              onChange={(e) => setProof(e.target.value)}
            />
            <small className="cm-note">
              Tin này chưa có câu hỏi xác minh, nên bạn mô tả bằng chứng thay
              cho câu trả lời.
            </small>
          </div>
        ) : (
          <ol className="cm-questions">
            {questions.map((question, index) => {
              const value = answers[question.id] ?? "";
              const id = `${formId}-q${question.id}`;
              return (
                <li className="cm-question" key={question.id}>
                  <label htmlFor={id}>
                    <span className="cm-number" aria-hidden="true">
                      {index + 1}
                    </span>
                    <span>
                      <span className="sr-only">Câu {index + 1}: </span>
                      {question.question}
                    </span>
                  </label>
                  <textarea
                    id={id}
                    rows={3}
                    value={value}
                    maxLength={ANSWER_MAX}
                    placeholder="Nhập câu trả lời của bạn…"
                    disabled={busy}
                    aria-describedby={`${id}-count`}
                    onChange={(e) =>
                      setAnswers((old) => ({
                        ...old,
                        [question.id]: e.target.value,
                      }))
                    }
                  />
                  <small id={`${id}-count`} className="cm-count">
                    {count(value)}/{ANSWER_MAX}
                  </small>
                </li>
              );
            })}
          </ol>
        )}
        <p className="cm-private">
          <Icon name="lock" width="16" height="16" />
          Câu trả lời là bằng chứng sở hữu. Chỉ người nhặt và quản trị viên xem
          được.
        </p>
        <p className="cm-warning">
          <Icon name="alert" width="18" height="18" />
          <span>
            Mỗi tin chỉ gửi được <strong>1 yêu cầu</strong>, kể cả khi bị từ
            chối. Hãy trả lời càng cụ thể càng tốt.
          </span>
        </p>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="cm-footer">
          <span className="cm-progress" role="status">
            {legacy
              ? proof.trim()
                ? "Đã mô tả bằng chứng"
                : "Chưa mô tả bằng chứng"
              : `Đã trả lời ${answered}/${questions.length} câu`}
          </span>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={close}
          >
            Hủy
          </Button>
          <Button disabled={busy || !complete}>
            {busy ? "Đang gửi…" : "Gửi yêu cầu"}
            {!busy && <Icon name="arrow" width="18" height="18" />}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Question/answer pairs of a claim; the free-text proof only for legacy claims. */
export function ClaimAnswers({ claim }: { claim: Claim }) {
  const answers = claim.answers ?? [];
  const proof = claim.proofDescription ?? null;
  return (
    <>
      {answers.length > 0 && (
        <ol className="cr-answers">
          {answers.map((answer, index) => (
            <li key={answer.questionId}>
              <p className="cr-question">
                <span className="cr-number" aria-hidden="true">
                  {index + 1}
                </span>
                <span>
                  <span className="sr-only">Câu hỏi {index + 1}: </span>
                  {answer.question}
                </span>
              </p>
              <p className="cr-answer">
                <span className="sr-only">Trả lời: </span>
                {answer.answer}
              </p>
            </li>
          ))}
        </ol>
      )}
      {proof !== null && (
        <div className="cr-legacy-proof">
          <span className="cr-legacy-label">Mô tả bằng chứng</span>
          <p>{proof}</p>
        </div>
      )}
      {!answers.length && proof === null && (
        <p className="muted">Yêu cầu này không có câu trả lời xác minh.</p>
      )}
    </>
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
const initial = (name: string) =>
  name.trim().slice(0, 1).toLocaleUpperCase("vi") || "?";

/**
 * Requests on one found item, for its owner (or an inspecting admin).
 * "panel" is the item page tab, "cards" is the account page.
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
  const cards = layout === "cards";
  if (result.loading) return <Loading />;
  if (result.error)
    return <ErrorState error={result.error} retry={invalidate} />;
  const rows = (result.data?.data ?? []).filter(
    (claim) => !cards || !statuses || statuses.includes(claim.status),
  );
  if (!cards && !rows.length)
    return (
      <EmptyState title="Chưa có yêu cầu nhận đồ">
        Khi có người gửi yêu cầu, câu trả lời xác minh của họ sẽ hiện ở đây để
        bạn đối chiếu với món đồ đang giữ.
      </EmptyState>
    );
  return (
    <>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className={cards ? "cr-list cards" : "cr-list"}>
        {rows.map((claim) => (
          <ReceivedClaimCard
            key={claim.id}
            claim={claim}
            itemId={itemId}
            item={item}
            context={cards ? "account" : "item"}
            canAct={canAct}
            busy={busy}
            onAction={(type) => setAction({ claim, type })}
          />
        ))}
      </div>
      <Pagination data={result.data?.pagination} change={setPage} />
      {dialog}
    </>
  );
}

/** Owner review card (designs 06 and 08): answers first, then the decision. */
function ReceivedClaimCard({
  claim,
  itemId,
  item,
  context,
  canAct,
  busy,
  onAction,
}: {
  claim: Claim;
  itemId: number;
  item?: Item;
  context: "account" | "item";
  canAct: boolean;
  busy: boolean;
  onAction: (type: Action) => void;
}) {
  const title = item?.title ?? "Một món đồ";
  const hidden = item?.visibility === "HIDDEN";
  const person = claim.claimant?.fullName || "Người gửi yêu cầu";
  const pending = claim.status === "PENDING";
  const answersTitle = (
    <>
      <Icon
        name={context === "item" ? "lock" : "shield"}
        width="18"
        height="18"
      />
      Câu trả lời xác minh
    </>
  );
  return (
    <article
      className={`cr-card${context === "account" ? " acc-card" : ""}`}
      id={`claim-${claim.id}`}
      tabIndex={-1}
      aria-label={`Yêu cầu nhận ${title} của ${person}`}
    >
      <header className="cr-head">
        {context === "account" ? (
          <span className="acc-thumb large">
            <ItemImage
              src={hidden ? undefined : item?.images[0]?.url}
              title={title}
              category={item?.category?.name}
            />
          </span>
        ) : (
          <span className="cr-avatar" aria-hidden="true">
            {initial(person)}
          </span>
        )}
        <div className="cr-title">
          {context === "account" ? (
            <>
              <h2>
                {hidden ? title : <Link to={`/do-vat/${itemId}`}>{title}</Link>}
              </h2>
              <p>
                Người gửi: <strong>{person}</strong> · gửi lúc{" "}
                {sentStamp(claim.submittedAt)}
              </p>
            </>
          ) : (
            <>
              <h3>{person}</h3>
              <p>Gửi lúc {sentStamp(claim.submittedAt)}</p>
            </>
          )}
        </div>
        {pending && canAct ? (
          <span className="badge status-pending">Chờ bạn duyệt</span>
        ) : (
          <StatusBadge status={claim.status} group="claim" />
        )}
        <MoreMenu label={`Thao tác khác cho yêu cầu của ${person}`}>
          {context === "account" && !hidden && (
            <Link to={`/do-vat/${itemId}`}>Xem tin đăng</Link>
          )}
          <ReportButton
            targetType="CLAIM"
            targetId={claim.id}
            targetName={`“${title}”`}
            label="Báo cáo yêu cầu này"
          />
        </MoreMenu>
      </header>
      {context === "account" && hidden && (
        <p className="notice">
          Bài đăng đã được gỡ khỏi phần công khai. Lịch sử yêu cầu và câu trả
          lời vẫn được giữ.
        </p>
      )}
      {pending ? (
        <>
          <section className="cr-section" aria-label="Câu trả lời xác minh">
            <div className="cr-section-head">
              <h4>{answersTitle}</h4>
              <small>
                {context === "item"
                  ? "Chỉ bạn và quản trị viên thấy"
                  : "So với món đồ bạn đang giữ. Chỉ bạn và quản trị viên thấy."}
              </small>
            </div>
            <ClaimAnswers claim={claim} />
          </section>
          {canAct ? (
            <div className="cr-decision">
              <Icon name="alert" width="22" height="22" />
              <div>
                <strong>Câu trả lời có khớp với món đồ không?</strong>
                <p>
                  Chấp thuận thì hai bên hẹn lịch trao đồ. Từ chối thì người gửi
                  không thể gửi lại yêu cầu cho tin này.
                </p>
              </div>
              <div className="cr-decision-actions">
                <Button
                  variant="secondary"
                  className="cr-reject"
                  disabled={busy}
                  onClick={() => onAction("reject")}
                >
                  Từ chối
                </Button>
                <Button disabled={busy} onClick={() => onAction("approve")}>
                  Chấp thuận
                </Button>
              </div>
            </div>
          ) : (
            <p className="muted cr-waiting">Đang chờ chủ tin duyệt.</p>
          )}
        </>
      ) : (
        <>
          <ClaimSteps status={claim.status} />
          {claim.status === "REJECTED" && (
            <NextBox
              tone="danger"
              icon="alert"
              title="Bạn đã từ chối yêu cầu này"
            >
              Người gửi không thể tạo lại yêu cầu cho bài đăng này.
            </NextBox>
          )}
          {(claim.status === "APPROVED" || claim.status === "COMPLETED") && (
            <HandoverPanel
              claimId={claim.id}
              role="OWNER"
              item={item ? handoverItem(item) : undefined}
              claimantName={claim.claimant?.fullName}
              readOnly={!canAct}
              variant={context === "account" ? "embedded" : undefined}
            />
          )}
          <details className="acc-proof">
            <summary>
              {answersTitle}
              <Icon name="chevron" width="15" height="15" />
            </summary>
            <ClaimAnswers claim={claim} />
          </details>
        </>
      )}
    </article>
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
          Bài đăng đã được gỡ khỏi phần công khai. Lịch sử yêu cầu và câu trả
          lời vẫn được giữ; hãy theo dõi kết quả tại đây.
        </p>
      )}
      {status === "PENDING" && (
        <NextBox
          tone="warn"
          icon="clock"
          title={`Đang chờ ${waitingFor} kiểm tra câu trả lời`}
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
        <ClaimAnswers claim={claim} />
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
              count: stats?.incomingClaims ?? stats?.incomingPendingClaims,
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
      proofLabel="Câu trả lời bạn đã gửi (chỉ bạn, người nhặt và quản trị viên thấy)"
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
