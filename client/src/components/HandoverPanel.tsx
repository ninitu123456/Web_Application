import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { api, errorText, invalidate } from "../lib/api";
import { useAuth } from "../lib/auth";
import { handoverView } from "../lib/handover";
import { useResource } from "../lib/hooks";
import type { Handover, Item, ItemStatus } from "../lib/types";
import { Icon } from "./Icon";
import {
  Button,
  ConfirmDialog,
  ErrorState,
  Input,
  ItemImage,
  Loading,
  Textarea,
  useToast,
} from "./ui";

const when = (value: string) =>
  new Date(value).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
function localInput(value?: string) {
  const date = value ? new Date(value) : new Date(Date.now() + 86400000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export interface HandoverItem {
  id: number;
  title: string;
  status: ItemStatus;
  imageUrl?: string | null;
  category?: string | null;
  visibility?: "PUBLIC" | "HIDDEN";
  ownerName?: string;
}
export function handoverItem(item: Item): HandoverItem {
  return {
    id: item.id,
    title: item.title,
    status: item.status,
    imageUrl: item.images[0]?.url ?? null,
    category: item.category?.name,
    visibility: item.visibility,
    ownerName: item.owner?.fullName,
  };
}
export type HandoverChange = "proposed" | "accepted" | "confirmed" | "disputed";
export function HandoverPanel({
  claimId,
  role,
  item,
  ownerName,
  claimantName,
  readOnly = false,
  variant = "panel",
  openForm = 0,
  revision = 0,
  onChanged,
  actions,
}: {
  claimId: number;
  role: "OWNER" | "CLAIMANT";
  item?: HandoverItem;
  ownerName?: string;
  claimantName?: string;
  readOnly?: boolean;
  /** "embedded": inside a claim card that already shows the item and a stepper. */
  variant?: "panel" | "chat" | "embedded";
  openForm?: number;
  revision?: number;
  onChanged?: (change: HandoverChange, handover: Handover) => void;
  /** Extra buttons for the status box, e.g. a link to the chat. Embedded only. */
  actions?: ReactNode;
}) {
  const { user } = useAuth();
  const [refresh, setRefresh] = useState(0);
  const result = useResource<Handover>(
    `/claims/${claimId}/handover`,
    {},
    refresh + revision * 1000,
  );
  // Claim lists omit images and owner names. Never fetch public details for hidden posts.
  const detail = useResource<Item>(
    item && item.imageUrl === undefined && item.visibility !== "HIDDEN"
      ? `/items/${item.id}`
      : null,
  );
  const info = detail.data?.data ? handoverItem(detail.data.data) : item;
  const [updated, setUpdated] = useState<Handover | null>(null);
  useEffect(() => setUpdated(null), [result.data]);
  const handover = updated ?? result.data?.data;
  const [editing, setEditing] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [at, setAt] = useState("");
  const [place, setPlace] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const toast = useToast();
  const view = handover ? handoverView(handover) : null;
  const participant = Boolean(
    user &&
    handover &&
    user.id === (role === "OWNER" ? handover.ownerId : handover.claimantId),
  );
  const canAct = Boolean(
    participant &&
    !readOnly &&
    !result.error &&
    handover?.claimStatus === "APPROVED" &&
    info?.status === "CLAIMED" &&
    !view?.disputed &&
    view?.count !== 2,
  );
  const canSchedule = canAct && view?.count === 0;
  const completedRefresh = useRef(false);
  useEffect(() => {
    if (
      handover?.claimStatus === "COMPLETED" &&
      item?.status !== "RETURNED" &&
      !completedRefresh.current
    ) {
      completedRefresh.current = true;
      invalidate();
    }
  }, [handover?.claimStatus, item?.status]);
  useEffect(() => {
    if (handover?.claimStatus !== "APPROVED") return;
    const refreshVisible = () => {
      if (document.visibilityState === "visible" && !lock.current)
        setRefresh((value) => value + 1);
    };
    const timer = window.setInterval(refreshVisible, 15000);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [handover?.claimStatus]);
  useEffect(() => {
    if (!openForm || !canSchedule) return;
    setAt(localInput(handover?.appointment?.at));
    setPlace(handover?.appointment?.place ?? "");
    setEditing(true);
    // Only an explicit request from the chat composer opens this form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openForm]);
  useEffect(() => {
    if (!canSchedule) setEditing(false);
    if (!canAct) {
      setDisputing(false);
      setConfirming(false);
    }
  }, [canAct, canSchedule]);

  async function run(
    path: string,
    method: string,
    body: unknown,
    message: string,
    change: HandoverChange,
  ) {
    if (lock.current || !canAct) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await api<Handover>(
        `/claims/${claimId}/handover${path}`,
        { method, body },
      );
      setUpdated(response.data);
      setConfirming(false);
      toast(
        response.data.claimStatus === "COMPLETED"
          ? "Bàn giao thành công. Cả hai bên đã xác nhận."
          : message,
      );
      setRefresh((value) => value + 1);
      invalidate();
      onChanged?.(change, response.data);
      return true;
    } catch (e) {
      setError(errorText(e));
      setConfirming(false);
      setRefresh((value) => value + 1);
      invalidate();
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function propose(event: FormEvent) {
    event.preventDefault();
    if (!canSchedule) return;
    const time = new Date(at);
    if (!at || !place.trim()) {
      setError("Vui lòng chọn thời gian và địa điểm hẹn.");
      return;
    }
    if (
      Number.isNaN(time.getTime()) ||
      time.getTime() <= Date.now() ||
      time.getTime() - Date.now() > 60 * 86400000
    ) {
      setError("Vui lòng chọn lịch hẹn trong 60 ngày tới.");
      return;
    }
    if (
      await run(
        "/appointment",
        "PUT",
        { appointmentAt: time.toISOString(), place: place.trim() },
        "Đã gửi đề xuất lịch hẹn.",
        "proposed",
      )
    )
      setEditing(false);
  }
  async function dispute(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) {
      setError("Vui lòng mô tả sự cố.");
      return;
    }
    if (
      await run(
        "/dispute",
        "POST",
        { reason: reason.trim() },
        "Đã gửi khiếu nại tới ban quản trị.",
        "disputed",
      )
    ) {
      setDisputing(false);
      setReason("");
    }
  }
  const embedded = variant === "embedded";
  const className = embedded
    ? "handover-panel handover-embedded"
    : `handover-panel handover-flow${variant === "chat" ? " handover-chat" : ""}`;
  if (!handover)
    return (
      <section
        className={className}
        aria-label="Bàn giao đồ vật"
        aria-busy={result.loading}
      >
        {result.loading ? (
          <Loading />
        ) : (
          <ErrorState
            error={
              result.error ?? new Error("Không thể tải thông tin bàn giao.")
            }
            retry={() => setRefresh((value) => value + 1)}
          />
        )}
      </section>
    );
  const { appointment } = handover;
  const confirmed =
    role === "OWNER" ? handover.ownerConfirmedAt : handover.claimantConfirmedAt;
  const myId = role === "OWNER" ? handover.ownerId : handover.claimantId;
  const names = {
    owner:
      ownerName ||
      info?.ownerName ||
      (user?.id === handover.ownerId ? user.fullName : undefined),
    claimant:
      claimantName ||
      (user?.id === handover.claimantId ? user.fullName : undefined),
  };
  const submitLabel =
    role === "OWNER" ? "Tôi đã giao đồ" : "Tôi đã nhận được đồ";
  const scheduleButton = canSchedule ? (
    <Button
      variant={embedded && !appointment ? "primary" : "secondary"}
      disabled={busy}
      aria-expanded={editing}
      onClick={() => {
        setAt(localInput(appointment?.at));
        setPlace(appointment?.place ?? "");
        setEditing((value) => !value);
      }}
    >
      <Icon name="calendar" />
      {appointment ? "Đổi lịch hẹn" : "Đề xuất lịch hẹn"}
    </Button>
  ) : null;
  // Embedded cards phrase the status as the next thing to do.
  const nextTitle =
    view!.completed || view!.disputed || view!.count
      ? view!.title
      : !appointment
        ? "Bước tiếp theo: hẹn lịch nhận đồ"
        : appointment.status === "ACCEPTED"
          ? "Đã chốt lịch hẹn · gặp nhau và xác nhận"
          : "Bước tiếp theo: chốt lịch hẹn";
  return (
    <section
      className={className}
      aria-label="Bàn giao đồ vật"
      aria-busy={busy}
    >
      {!embedded && (
        <header className="handover-heading">
          <span className="handover-icon">
            <Icon name={view!.completed ? "check" : "box"} />
          </span>
          <div>
            <h3>Bàn giao đồ vật</h3>
            <p className="muted">
              {participant
                ? `Bạn là ${role === "OWNER" ? "người giao" : "người nhận"}`
                : "Thông tin bàn giao"}
            </p>
          </div>
          <span
            className={`badge ${view!.completed ? "status-returned" : "status-claim_pending"}`}
          >
            {view!.completed ? "Đã hoàn tất" : `${view!.count}/2 bên xác nhận`}
          </span>
        </header>
      )}
      {!embedded && info && (
        <div className="handover-item-summary">
          <div className="handover-item-image">
            <ItemImage
              src={info.imageUrl ?? undefined}
              title={info.title}
              category={info.category}
            />
          </div>
          <div>
            <strong>{info.title}</strong>
            {info.category && <p className="muted">{info.category}</p>}
          </div>
          {info.visibility !== "HIDDEN" && (
            <Link className="handover-item-link" to={`/do-vat/${info.id}`}>
              Xem tin <Icon name="external" width="15" height="15" />
            </Link>
          )}
        </div>
      )}
      {!embedded && (
        <ol className="handover-steps" aria-label="Tiến trình bàn giao">
          {view!.steps.map((step, index) => (
            <li
              key={step.label}
              className={step.state}
              aria-current={step.state === "current" ? "step" : undefined}
            >
              <span className="handover-step-dot" aria-hidden="true">
                {step.state === "done" ? (
                  <Icon name="check" width="16" height="16" />
                ) : (
                  index + 1
                )}
              </span>
              <span>
                {step.label}
                <small>
                  {step.state === "done"
                    ? "Đã hoàn thành"
                    : view!.completed
                      ? "Chưa có xác nhận được lưu"
                      : step.state === "current"
                        ? "Đang chờ"
                        : "Chưa thực hiện"}
                </small>
              </span>
            </li>
          ))}
        </ol>
      )}
      <div
        className={`handover-outcome${view!.completed ? " success" : view!.disputed ? " warning" : ""}`}
        role="status"
        aria-live="polite"
      >
        <Icon
          name={view!.completed ? "check" : view!.disputed ? "alert" : "clock"}
        />
        <div>
          <strong>{embedded ? nextTitle : view!.title}</strong>
          <p>
            {view!.legacy
              ? "Hệ thống đã ghi nhận hoàn tất, nhưng chưa có đủ dữ liệu xác nhận của từng bên."
              : view!.completed
                ? "Hai bên đã xác nhận. Món đồ đã được trao lại thành công."
                : view!.disputed
                  ? "Xác nhận bàn giao và thay đổi lịch hẹn tạm khóa trong khi ban quản trị xử lý."
                  : view!.count === 2
                    ? "Đang chờ hệ thống ghi nhận hoàn tất. Hãy tải lại thông tin trước khi tiếp tục."
                    : confirmed
                      ? `Bạn đã xác nhận ${role === "OWNER" ? "giao đồ" : "nhận được đồ"}. Đang chờ ${role === "OWNER" ? "người nhận" : "người giao"} xác nhận.`
                      : view!.count
                        ? `Bên còn lại đã xác nhận. Chỉ bấm xác nhận sau khi bạn đã ${role === "OWNER" ? "giao đồ" : "nhận được đồ"}.`
                        : embedded && !appointment
                          ? "Hai bên chọn thời gian, địa điểm công cộng trong trường. Sau khi nhận, mỗi bên tự xác nhận."
                          : "Mỗi bên xác nhận phần việc của mình sau khi trao đồ. Bàn giao chỉ hoàn tất khi đủ hai xác nhận."}
          </p>
        </div>
        {embedded && (scheduleButton || actions) && (
          <div className="handover-next-actions">
            {scheduleButton}
            {actions}
          </div>
        )}
      </div>
      {view!.count === 2 && !view!.completed && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setRefresh((value) => value + 1);
            invalidate();
          }}
        >
          Tải lại thông tin
        </Button>
      )}
      <div className="handover-participants">
        {(["OWNER", "CLAIMANT"] as const).map((side) => {
          const stamp =
            side === "OWNER"
              ? handover.ownerConfirmedAt
              : handover.claimantConfirmedAt;
          const isMe =
            user?.id ===
            (side === "OWNER" ? handover.ownerId : handover.claimantId);
          return (
            <div
              className={`handover-person${stamp ? " confirmed" : ""}`}
              key={side}
            >
              <div className="handover-person-label">
                <Icon name="user" width="18" height="18" />
                <strong>
                  {side === "OWNER" ? "Người giao" : "Người nhận"}
                </strong>
                {isMe && <span className="badge">Bạn</span>}
              </div>
              <p className="handover-person-name">
                {side === "OWNER"
                  ? names.owner || "Chủ bài nhặt được"
                  : names.claimant || "Người gửi yêu cầu nhận đồ"}
              </p>
              <span className="handover-person-state">
                <Icon name={stamp ? "check" : "clock"} width="16" height="16" />
                {stamp
                  ? side === "OWNER"
                    ? "Đã xác nhận giao đồ"
                    : "Đã xác nhận nhận đồ"
                  : view!.completed
                    ? "Chưa có xác nhận được lưu"
                    : "Chưa xác nhận"}
              </span>
              {stamp && <time dateTime={stamp}>{when(stamp)}</time>}
            </div>
          );
        })}
      </div>
      {(!embedded || appointment || (editing && canSchedule)) && (
        <div className="handover-appointment">
          <div className="handover-appointment-title">
            <Icon name="calendar" width="18" height="18" />
            <strong>Lịch hẹn bàn giao</strong>
            {appointment && (
              <span
                className={`badge ${appointment.status === "ACCEPTED" ? "status-claimed" : "status-claim_pending"}`}
              >
                {appointment.status === "ACCEPTED"
                  ? "Đã chốt"
                  : appointment.proposedBy === myId && participant
                    ? "Chờ bên còn lại đồng ý"
                    : participant
                      ? "Chờ bạn đồng ý"
                      : "Chờ đồng ý"}
              </span>
            )}
          </div>
          {appointment ? (
            <dl>
              <div>
                <dt>Thời gian</dt>
                <dd>
                  <time dateTime={appointment.at}>{when(appointment.at)}</time>
                </dd>
              </div>
              <div>
                <dt>Địa điểm</dt>
                <dd>{appointment.place}</dd>
              </div>
            </dl>
          ) : (
            <p className="muted">
              Chưa có lịch hẹn được lưu. Hai bên có thể đề xuất nơi gặp công
              cộng trong trường.
            </p>
          )}
          {canAct &&
            appointment?.status === "PROPOSED" &&
            appointment.proposedBy !== myId && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void run(
                    "/appointment/accept",
                    "PATCH",
                    undefined,
                    "Đã chốt lịch hẹn.",
                    "accepted",
                  )
                }
              >
                <Icon name="check" /> Đồng ý lịch hẹn
              </Button>
            )}
          {!embedded && scheduleButton}
          {editing && canSchedule && (
            <form className="handover-form" onSubmit={propose}>
              <Input
                label="Thời gian"
                type="datetime-local"
                value={at}
                min={localInput(new Date().toISOString())}
                onChange={(e) => setAt(e.target.value)}
                required
                disabled={busy}
              />
              <Input
                label="Địa điểm"
                value={place}
                maxLength={200}
                placeholder="Ví dụ: Sảnh tòa A, cạnh quầy bảo vệ"
                onChange={(e) => setPlace(e.target.value)}
                required
                disabled={busy}
              />
              <Button disabled={busy}>
                {busy ? "Đang gửi…" : "Gửi lịch hẹn"}
              </Button>
            </form>
          )}
        </div>
      )}
      {handover.dispute && (
        <p className="notice">
          {view!.disputed
            ? `Sự cố đã báo: ${handover.dispute.reason}`
            : "Khiếu nại trước đã được ban quản trị xử lý."}
        </p>
      )}
      {!view!.completed &&
        (!participant ||
          readOnly ||
          info?.status !== "CLAIMED" ||
          handover.claimStatus !== "APPROVED") && (
          <p className="notice" role="status">
            {!participant
              ? "Bạn không có quyền xác nhận bàn giao này."
              : readOnly
                ? "Bạn đang xem thông tin bàn giao. Thao tác xác nhận hiện không khả dụng tại đây."
                : "Trạng thái hiện tại chưa cho phép xác nhận bàn giao. Hãy tải lại thông tin."}
          </p>
        )}
      {canAct && (
        <div className="handover-footer">
          {!confirmed && (
            <Button disabled={busy} onClick={() => setConfirming(true)}>
              <Icon name={role === "OWNER" ? "box" : "check"} />
              {busy ? "Đang xử lý…" : submitLabel}
            </Button>
          )}
          <Button
            variant="secondary"
            className="quiet"
            disabled={busy}
            aria-expanded={disputing}
            onClick={() => setDisputing((value) => !value)}
          >
            <Icon name="flag" /> Báo sự cố
          </Button>
        </div>
      )}
      {disputing && canAct && (
        <form className="handover-form" onSubmit={dispute}>
          <Textarea
            label="Mô tả sự cố"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            disabled={busy}
          />
          <Button disabled={busy}>
            {busy ? "Đang gửi…" : "Gửi khiếu nại"}
          </Button>
        </form>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {Boolean(result.error) && (
        <div className="handover-refresh-error" role="alert">
          <p>
            Chưa thể cập nhật thông tin bàn giao. Vui lòng tải lại trước khi xác
            nhận.
          </p>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setRefresh((value) => value + 1)}
          >
            Tải lại thông tin
          </Button>
        </div>
      )}
      {confirming && canAct && !confirmed && (
        <ConfirmDialog
          title={
            role === "OWNER"
              ? "Xác nhận đã giao đồ?"
              : "Xác nhận đã nhận được đồ?"
          }
          close={() => setConfirming(false)}
          busy={busy}
          confirm={() =>
            void run(
              "/confirm",
              "PATCH",
              undefined,
              role === "OWNER"
                ? "Đã ghi nhận bạn giao đồ."
                : "Đã ghi nhận bạn nhận được đồ.",
              "confirmed",
            )
          }
        >
          {role === "OWNER"
            ? "Chỉ xác nhận khi bạn đã trao món đồ cho đúng người nhận."
            : "Chỉ xác nhận khi bạn đã trực tiếp nhận được món đồ."}{" "}
          Hệ thống chỉ hoàn tất bàn giao khi cả hai bên đều xác nhận.
        </ConfirmDialog>
      )}
    </section>
  );
}
