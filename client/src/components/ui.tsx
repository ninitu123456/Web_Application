import { Icon } from "./Icon";
import { ItemArt, artFor } from "./Illustrations";
import { statusLabel, type StatusGroup } from "../lib/display-labels";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { errorText } from "../lib/api";
import type { Item, PaginationData } from "../lib/types";
import { SaveButton } from "./SaveButton";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
}) {
  return <button className={`button ${variant} ${className}`} {...props} />;
}
const describedBy = (id: string, error?: string, hint?: ReactNode) =>
  [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") ||
  undefined;
export function Input({
  label,
  error,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: ReactNode;
  error?: string;
  /** Helper line under the field, read with it by screen readers. */
  hint?: ReactNode;
}) {
  const id = useId();
  return (
    <div className={`field ${props.type === "file" ? "upload-field" : ""}`}>
      <label htmlFor={id}>
        {props.type === "file" && <Icon name="image" width="28" height="28" />}
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy(id, error, hint)}
        {...props}
      />
      {hint && (
        <small id={`${id}-hint`} className="field-hint">
          {hint}
        </small>
      )}
      {error && (
        <small id={`${id}-error`} className="error-text">
          {error}
        </small>
      )}
    </div>
  );
}
export function Select({
  label,
  error,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: ReactNode;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      >
        {children}
      </select>
      {error && (
        <small id={`${id}-error`} className="error-text">
          {error}
        </small>
      )}
    </div>
  );
}
export function Textarea({
  label,
  error,
  hint,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy(id, error, hint)}
        {...props}
      />
      {hint && (
        <small id={`${id}-hint`} className="field-hint">
          {hint}
        </small>
      )}
      {error && (
        <small id={`${id}-error`} className="error-text">
          {error}
        </small>
      )}
    </div>
  );
}
export function StatusBadge({
  status,
  group,
}: {
  status: string;
  group: StatusGroup;
}) {
  return (
    <span className={`badge status-${status.toLowerCase()}`}>
      {statusLabel(status, group)}
    </span>
  );
}
export function dateLabel(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    return value.split("-").reverse().join("/");
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));
}
export function ItemImage({
  src,
  title,
  category,
}: {
  src?: string;
  title: string;
  category?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed ? (
    <img src={src} alt={title} loading="lazy" onError={() => setFailed(true)} />
  ) : (
    <div
      role="img"
      aria-label={`${title} — chưa có ảnh`}
      className="image-fallback"
    >
      <ItemArt
        kind={artFor(category, title)[0]}
        surface={artFor(category, title)[1]}
      />
    </div>
  );
}
export function ItemCard({
  item,
  note,
  footer,
}: {
  item: Item;
  note?: string;
  /** Replaces the arrow link at the bottom right, e.g. "Lưu 2 ngày trước". */
  footer?: string;
}) {
  const location = useLocation();
  const state =
    location.pathname === "/kham-pha"
      ? { exploreFrom: `/kham-pha${location.search}` }
      : undefined;
  const place = item.location?.name || "Chưa rõ địa điểm";
  return (
    <article className="item-card">
      <Link
        className="card-image"
        to={`/do-vat/${item.id}`}
        state={state}
        tabIndex={-1}
        aria-hidden="true"
      >
        <ItemImage
          src={item.images[0]?.url}
          title={item.title}
          category={item.category?.name}
        />
        <StatusBadge status={item.type} group="itemType" />
        <span className="card-punch" />
      </Link>
      <SaveButton itemId={item.id} ownerId={item.userId} />
      <div className="card-content">
        {item.visibility === "HIDDEN" && (
          <span className="badge">Đã gỡ khỏi công khai</span>
        )}
        <span className="card-meta">
          {item.category?.name || "Đồ vật"} · {dateLabel(item.eventDate)}
        </span>
        <h3>
          <Link to={`/do-vat/${item.id}`} state={state}>
            {item.title}
          </Link>
        </h3>
        <p className="card-location">
          <Icon name="pin" /> {place}
        </p>
        {note && <p className="card-note">{note}</p>}
        <div className="card-bottom">
          <StatusBadge status={item.status} group="item" />
          {footer ? (
            <small className="card-footer-note">{footer}</small>
          ) : (
            <Link
              className="card-go"
              aria-label={`Xem ${item.title}`}
              to={`/do-vat/${item.id}`}
              state={state}
            >
              <Icon name="external" width="18" height="18" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
export function Loading() {
  return (
    <div className="state" role="status">
      <div className="spinner" />
      Đang tải dữ liệu…
    </div>
  );
}
export function EmptyState({
  title = "Chưa có nội dung",
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="state empty">
      <span className="empty-icon" aria-hidden="true">
        <Icon name="search" width="40" height="40" />
      </span>
      <h3>{title}</h3>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}
export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  // A missing resource will not appear by retrying: offer a way out instead.
  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === 404
  )
    return (
      <div className="state error-state" role="alert">
        <h3>Nội dung không còn tồn tại</h3>
        <p>
          {errorText(error)} Có thể bài đã bị xóa, ẩn hoặc đường dẫn chưa đúng.
        </p>
        <Link className="button secondary" to="/kham-pha">
          Về trang Khám phá
        </Link>
      </div>
    );
  return (
    <div className="state error-state" role="alert">
      <h3>Chưa thể tải nội dung</h3>
      <p>{errorText(error)}</p>
      {retry && (
        <Button type="button" variant="secondary" onClick={retry}>
          Thử tải lại
        </Button>
      )}
    </div>
  );
}
export function Pagination({
  data,
  change,
}: {
  data?: PaginationData;
  change: (page: number) => void;
}) {
  if (!data || data.totalPages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Phân trang">
      <Button
        variant="secondary"
        disabled={data.page <= 1}
        onClick={() => change(data.page - 1)}
      >
        ← Trước
      </Button>
      <span>
        Trang {data.page} / {data.totalPages}
      </span>
      <Button
        variant="secondary"
        disabled={data.page >= data.totalPages}
        onClick={() => change(data.page + 1)}
      >
        Sau →
      </Button>
    </nav>
  );
}
export function Modal({
  title,
  children,
  close,
  busy = false,
  className,
  dismissible = true,
  description,
}: {
  title: string;
  /** Optional line under the title, read as the dialog's description. */
  description?: ReactNode;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
  className?: string;
  /** False while the dialog holds unsent input: only explicit buttons close it. */
  dismissible?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const described = useId();
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  // Portaled so a dialog opened from a collapsible menu stays visible when the menu closes.
  return createPortal(
    <dialog
      className={className}
      ref={dialog}
      aria-labelledby={heading}
      aria-describedby={description ? described : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy && dismissible) close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !busy && dismissible) close();
      }}
    >
      <div className="modal-inner">
        <div className="section-heading">
          <div className="modal-title">
            <h2 id={heading}>{title}</h2>
            {description && (
              <p id={described} className="modal-description">
                {description}
              </p>
            )}
          </div>
          <button
            className="icon-button"
            aria-label="Đóng hộp thoại"
            disabled={busy}
            onClick={close}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}
export function ConfirmDialog({
  title,
  children,
  confirm,
  close,
  busy,
}: {
  title: string;
  children: ReactNode;
  confirm: () => void;
  close: () => void;
  busy: boolean;
}) {
  return (
    <Modal title={title} close={close} busy={busy}>
      <p>{children}</p>
      <div className="actions">
        <Button variant="secondary" disabled={busy} onClick={close}>
          Hủy
        </Button>
        <Button disabled={busy} onClick={confirm}>
          {busy ? "Đang xử lý…" : "Xác nhận"}
        </Button>
      </div>
    </Modal>
  );
}
interface Notice {
  id: number;
  text: string;
  error: boolean;
}
const ToastContext = createContext<(text: string, error?: boolean) => void>(
  () => {},
);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const next = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const notify = (text: string, error = false) => {
    const id = ++next.current;
    setNotices((old) => [...old, { id, text, error }]);
    timers.current.push(
      setTimeout(
        () => setNotices((old) => old.filter((notice) => notice.id !== id)),
        error ? 15000 : 6500,
      ),
    );
  };
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toasts" aria-live="polite">
        {notices.map((notice) => (
          <div
            className={`toast ${notice.error ? "toast-error" : ""}`}
            key={notice.id}
          >
            <span>{notice.text}</span>
            <button
              aria-label="Đóng thông báo"
              onClick={() =>
                setNotices((old) => old.filter((item) => item.id !== notice.id))
              }
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export function useToast() {
  return useContext(ToastContext);
}
