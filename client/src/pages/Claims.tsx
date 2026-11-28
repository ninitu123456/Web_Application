import { useNotificationArrival } from "../lib/notification-navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, errorText, invalidate } from "../lib/api";
import { useResource } from "../lib/hooks";
import type { Claim, Item, VerificationQuestion } from "../lib/types";
import { ReportButton } from "../components/ReportButton";
import { HandoverPanel, handoverItem } from "../components/HandoverPanel";
import {
  Button,
  ConfirmDialog,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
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
export function ReceivedClaims({
  itemId,
  item,
  canAct,
  onReady,
}: {
  itemId: number;
  item?: Item;
  canAct: boolean;
  onReady?: (ready: boolean) => void;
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
  return (
    <section>
      <div className="section-heading">
        <h2>Yêu cầu nhận được</h2>
        <span className="muted">Bằng chứng riêng tư</span>
      </div>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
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
                  <h3>
                    {claim.claimant?.fullName ||
                      `Người gửi #${claim.claimantId}`}
                  </h3>
                  <small className="muted">
                    Gửi ngày {dateLabel(claim.submittedAt)} · Yêu cầu #
                    {claim.id}
                  </small>
                </div>
                <StatusBadge status={claim.status} group="claim" />
              </div>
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
      {action && (
        <ConfirmDialog
          title={`${actionLabel[action.type]} yêu cầu #${action.claim.id}?`}
          close={() => setAction(null)}
          busy={busy}
          confirm={() => void perform()}
        >
          {action.type === "approve"
            ? "Đồ vật sẽ chuyển sang chờ bàn giao. Các yêu cầu đang chờ khác sẽ bị từ chối."
            : "Người gửi sẽ không thể tạo lại yêu cầu cho bài đăng này."}
        </ConfirmDialog>
      )}
    </section>
  );
}
/** Keep returned items visible so both parties can revisit the handover record. */
function ReceivedForMe() {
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
    <div className="received-groups">
      {active.map((item) => (
        <section key={item.id} className="received-group">
          <header>
            <Link to={`/do-vat/${item.id}?tab=claims#received-claims`}>
              {item.title}
            </Link>
            <StatusBadge status={item.status} group="item" />
          </header>
          <ReceivedClaims
            itemId={item.id}
            item={item}
            canAct={item.visibility !== "HIDDEN"}
          />
        </section>
      ))}
    </div>
  );
}
export function MyClaimsPage() {
  const [params, setParams] = useSearchParams();
  const received = params.get("tab") === "gui-den-toi";
  const result = useResource<Claim[]>(received ? null : "/claims/mine", {
    page: params.get("page") || "1",
    limit: 10,
  });
  const arrival = useNotificationArrival({
    claimIds: result.data?.data.map((claim) => claim.id),
  });
  return (
    <section className="page-section narrow">
      {arrival.error && (
        <p className="notice" role="alert">
          {arrival.error}
        </p>
      )}
      <div
        className="segmented claims-switch"
        role="tablist"
        aria-label="Loại yêu cầu"
      >
        <button
          type="button"
          role="tab"
          aria-selected={received}
          onClick={() => setParams({ tab: "gui-den-toi" })}
        >
          Gửi đến tôi
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!received}
          onClick={() => setParams({})}
        >
          Tôi đã gửi
        </button>
      </div>
      {received ? (
        <>
          <h1>Yêu cầu gửi đến tôi</h1>
          <p className="page-lead">
            Đối chiếu câu trả lời xác minh và bằng chứng trước khi chấp thuận.
          </p>
          <ReceivedForMe />
        </>
      ) : (
        <>
          <h1>Yêu cầu nhận đồ tôi đã gửi</h1>
          <p className="page-lead">
            Theo dõi tiến trình và hẹn lịch nhận đồ cho từng yêu cầu.
          </p>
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
                      <h2>
                        {claim.item?.visibility === "HIDDEN" ? (
                          claim.item.title
                        ) : (
                          <Link to={`/do-vat/${claim.itemId}`}>
                            {claim.item?.title || `Bài đăng #${claim.itemId}`} ↗
                          </Link>
                        )}
                      </h2>
                      <p className="muted">
                        {claim.item?.location} · {dateLabel(claim.submittedAt)}
                      </p>
                    </div>
                    <StatusBadge status={claim.status} group="claim" />
                  </div>
                  {claim.status === "PENDING" && (
                    <ClaimStepper status={claim.status} />
                  )}
                  {claim.item && (
                    <div className="claim-item-state">
                      Trạng thái bài đăng:{" "}
                      <StatusBadge status={claim.item.status} group="item" />
                    </div>
                  )}
                  {claim.item?.visibility === "HIDDEN" && (
                    <p className="notice">
                      Bài đăng đã được gỡ khỏi phần công khai. Lịch sử yêu cầu
                      và bằng chứng của bạn vẫn được giữ; hãy theo dõi kết quả
                      tại đây.
                    </p>
                  )}
                  <details className="proof">
                    <summary>Bằng chứng bạn đã gửi (riêng tư)</summary>
                    <p>{claim.proofDescription}</p>
                  </details>
                  {claim.status === "PENDING" && (
                    <p className="notice">
                      Đang chờ chủ bài kiểm tra bằng chứng. Bạn có thể theo dõi
                      kết quả tại đây hoặc trong Thông báo.
                    </p>
                  )}
                  {claim.status === "REJECTED" && (
                    <p className="notice">
                      Yêu cầu đã bị từ chối. Bạn không thể gửi lại yêu cầu cho
                      bài này; hãy tiếp tục tìm kiếm đồ vật phù hợp.
                    </p>
                  )}
                  <ReportButton
                    targetType="CLAIM"
                    targetId={claim.id}
                    label="Báo cáo yêu cầu này"
                  />
                  {claim.status === "APPROVED" && (
                    <p className="notice">
                      Yêu cầu đã được chấp thuận. Hai bên hẹn gặp và mỗi người
                      xác nhận phần việc của mình sau khi trao đồ.
                      {claim.item?.visibility !== "HIDDEN" && (
                        <Link
                          className="button secondary"
                          to={`/do-vat/${claim.itemId}#contact-action`}
                        >
                          Liên hệ người nhặt →
                        </Link>
                      )}
                    </p>
                  )}
                  {["APPROVED", "COMPLETED"].includes(claim.status) && (
                    <HandoverPanel
                      claimId={claim.id}
                      role="CLAIMANT"
                      item={
                        claim.item
                          ? {
                              id: claim.itemId,
                              title: claim.item.title,
                              status: claim.item.status,
                              category: claim.item.category,
                              visibility: claim.item.visibility,
                            }
                          : undefined
                      }
                    />
                  )}
                  {claim.completedAt && (
                    <p className="muted">
                      Đã bàn giao ngày {dateLabel(claim.completedAt)}
                    </p>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="Bạn chưa gửi yêu cầu nào">
              <Link className="button secondary" to="/kham-pha">
                Khám phá đồ vật ↗
              </Link>
            </EmptyState>
          )}
          <Pagination
            data={result.data?.pagination}
            change={(page) => setParams({ page: String(page) })}
          />
        </>
      )}
    </section>
  );
}

const CLAIM_STEPS = ["Đã gửi", "Được chấp thuận", "Đã nhận lại"];
function ClaimStepper({ status }: { status: string }) {
  const reached = status === "COMPLETED" ? 3 : status === "APPROVED" ? 2 : 1;
  return (
    <ol className="claim-stepper" aria-label="Tiến trình yêu cầu">
      {CLAIM_STEPS.map((label, index) => (
        <li
          key={label}
          className={index < reached ? "done" : undefined}
          aria-current={index === reached - 1 ? "step" : undefined}
        >
          <span aria-hidden="true">{index < reached ? "✓" : index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}
