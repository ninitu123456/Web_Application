import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Icon } from "../../components/Icon";
import { useSearchParams } from "react-router-dom";
import { api, errorText, invalidate } from "../../lib/api";
import {
  Button,
  ItemImage,
  Modal,
  Textarea,
  useToast,
} from "../../components/ui";
import { initial } from "../../components/AccountShell";
import type { PaginationData, Query } from "../../lib/types";

export function useAdminQuery(keys: string[]) {
  const [params, setParams] = useSearchParams();
  const query: Query = { page: params.get("page") || "1", limit: 10 };
  for (const key of keys) if (params.get(key)) query[key] = params.get(key)!;
  const change = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value.trim()) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next);
  };
  return {
    params,
    setParams,
    query,
    change,
    page: (page: number) => change("page", String(page)),
    reset: () => setParams({}),
  };
}
export function useMutation() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const run = async (path: string, body?: unknown, method = "PATCH") => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api(path, { method, body });
      invalidate();
      toast("Đã cập nhật dữ liệu.");
      return true;
    } catch (e) {
      setError(errorText(e));
      invalidate();
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, error, run };
}
export function MutationError({ error }: { error: string }) {
  return error ? (
    <p className="inline-error" role="alert">
      {error}
    </p>
  ) : null;
}

/** Page title row: H1, one-line description and actions on the right. */
export function PageHeader({
  title,
  lead,
  children,
}: {
  title: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="adm-head">
      <div>
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
      </div>
      {children && <div className="adm-head-actions">{children}</div>}
    </header>
  );
}
/** Older name kept for pages that only need a title. */
export function AdminTitle({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return <PageHeader title={title}>{children}</PageHeader>;
}

/* ---------- Breadcrumb names ---------- */
const CrumbContext = createContext<(name: string | null) => void>(() => {});
export const CrumbProvider = CrumbContext.Provider;
/** Detail pages give the breadcrumb a real name instead of the record id. */
export function useCrumb(name: string | null | undefined) {
  const set = useContext(CrumbContext);
  useEffect(() => {
    set(name ?? null);
    return () => set(null);
  }, [name, set]);
}

/* ---------- Filter bar ---------- */
/** One row: search on the left, `Label: value ▾` filters, extras on the right. */
export function FilterBar({
  children,
  end,
}: {
  children: ReactNode;
  end?: ReactNode;
}) {
  return (
    <div className="adm-filters">
      {children}
      {end && <div className="adm-filters-end">{end}</div>}
    </div>
  );
}
/** Looks like a small button; a real <select> sits on top for keyboard and screen readers. */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
}) {
  const current =
    options.find(([key]) => key === value)?.[1] ?? options[0]?.[1];
  return (
    <label className="adm-select">
      <span aria-hidden="true">
        {label}: <b>{current}</b>
      </span>
      <Icon name="chevron" width="16" height="16" />
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(([key, text]) => (
          <option key={key || "all"} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
export function SearchBox({
  value,
  change,
  placeholder,
}: {
  value: string;
  change: (value: string) => void;
  placeholder: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => change(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text, value, change]);
  return (
    <label className="adm-search">
      <span className="sr-only">{placeholder}</span>
      <Icon name="search" width="18" height="18" />
      <input
        type="search"
        value={text}
        maxLength={100}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
      />
    </label>
  );
}
/** Removable chip for a filter that came in through the URL, e.g. ?actorId=5. */
export function FilterChip({
  label,
  name,
  clear,
}: {
  label: string;
  name: string;
  clear: () => void;
}) {
  return (
    <span className="adm-chip">
      {label}: <b>{name}</b>
      <button type="button" aria-label={`Bỏ lọc ${label}`} onClick={clear}>
        <Icon name="close" width="14" height="14" />
      </button>
    </span>
  );
}

/* ---------- Tables ---------- */
export type Column = string | { label: string; numeric?: boolean };
export function Table({
  columns,
  children,
  footer,
}: {
  columns: Column[];
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="adm-table">
      <div
        className="table-scroll"
        tabIndex={0}
        aria-label="Bảng dữ liệu có thể cuộn ngang"
      >
        <table>
          <thead>
            <tr>
              {columns.map((column, index) => {
                const label =
                  typeof column === "string" ? column : column.label;
                return (
                  <th
                    key={label || index}
                    scope="col"
                    className={
                      typeof column !== "string" && column.numeric
                        ? "num"
                        : undefined
                    }
                  >
                    {label || <span className="sr-only">Thao tác</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}
/** "Hiển thị 1–9 trong 9 tài khoản" plus numbered pages. */
export function TableFooter({
  data,
  noun,
  change,
}: {
  data?: PaginationData;
  noun: string;
  change: (page: number) => void;
}) {
  if (!data || !data.total) return null;
  const from = (data.page - 1) * data.limit + 1;
  const to = Math.min(data.total, data.page * data.limit);
  return (
    <div className="adm-table-foot">
      <span>
        Hiển thị {from}–{to} trong {data.total.toLocaleString("vi-VN")} {noun}
      </span>
      <PageNumbers data={data} change={change} />
    </div>
  );
}
export function PageNumbers({
  data,
  change,
}: {
  data: PaginationData;
  change: (page: number) => void;
}) {
  const last = Math.max(1, data.totalPages);
  const pages = Array.from({ length: last }, (_, index) => index + 1).filter(
    (page) => page === 1 || page === last || Math.abs(page - data.page) <= 1,
  );
  return (
    <nav className="adm-pages" aria-label="Phân trang">
      {last > 1 && (
        <button
          type="button"
          aria-label="Trang trước"
          disabled={data.page <= 1}
          onClick={() => change(data.page - 1)}
        >
          <Icon name="chevron" width="16" height="16" className="left" />
        </button>
      )}
      {pages.map((page, index) => (
        <span key={page} className="adm-page-group">
          {index > 0 && page - pages[index - 1] > 1 && (
            <span aria-hidden="true">…</span>
          )}
          <button
            type="button"
            aria-current={page === data.page ? "page" : undefined}
            aria-label={`Trang ${page}`}
            onClick={() => page !== data.page && change(page)}
          >
            {page}
          </button>
        </span>
      ))}
      {last > 1 && (
        <button
          type="button"
          aria-label="Trang sau"
          disabled={data.page >= last}
          onClick={() => change(data.page + 1)}
        >
          <Icon name="chevron" width="16" height="16" className="right" />
        </button>
      )}
    </nav>
  );
}

/* ---------- Small building blocks ---------- */
export function Person({
  name,
  sub,
  small = false,
}: {
  name: string;
  sub?: ReactNode;
  small?: boolean;
}) {
  return (
    <span className={`adm-person${small ? " small" : ""}`}>
      <span className="avatar" aria-hidden="true">
        {initial(name)}
      </span>
      <span>
        <strong>{name}</strong>
        {sub && <small>{sub}</small>}
      </span>
    </span>
  );
}
export function Thumb({
  src,
  title,
  category,
  size = 40,
}: {
  src?: string | null;
  title: string;
  category?: string | null;
  size?: number;
}) {
  return (
    <span className="adm-thumb" style={{ width: size, height: size }}>
      <ItemImage src={src ?? undefined} title={title} category={category} />
    </span>
  );
}
export const number = (value: number) => value.toLocaleString("vi-VN");
const zone = { timeZone: "Asia/Ho_Chi_Minh" } as const;
export const clock = (value: string | Date, seconds = false) =>
  new Date(value).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" } : {}),
    ...zone,
  });
export const fullDate = (value: string | Date) =>
  new Date(value).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...zone,
  });
/** "1 phút", "3 giờ", "2 ngày". */
export function ago(value: string) {
  const minutes = Math.max(
    0,
    Math.round((Date.now() - new Date(value).getTime()) / 60000),
  );
  if (minutes < 60) return `${minutes || 1} phút`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} giờ`;
  return `${Math.round(minutes / 1440)} ngày`;
}

export function validDecisionReason(value: string) {
  const text = value.trim();
  return (
    !/[\uD800-\uDFFF]/u.test(text) &&
    Array.from(text).length >= 1 &&
    Array.from(text).length <= 1000 &&
    new TextEncoder().encode(text).length <= 4000
  );
}
export function ReasonDialog({
  title,
  children,
  close,
  submit,
  busy,
  error,
  blocked = false,
  note,
  wide = false,
  confirmVariant = "primary",
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  submit: (reason: string) => Promise<void>;
  busy: boolean;
  error: string;
  blocked?: boolean;
  note?: ReactNode;
  wide?: boolean;
  confirmVariant?: "primary" | "danger";
}) {
  const [reason, setReason] = useState("");
  const [validation, setValidation] = useState("");
  function save(event: FormEvent) {
    event.preventDefault();
    if (blocked || busy) return;
    if (!validDecisionReason(reason)) {
      setValidation(
        !reason.trim()
          ? "Vui lòng nhập lý do xử lý."
          : Array.from(reason.trim()).length > 1000 ||
              new TextEncoder().encode(reason.trim()).length > 4000
            ? "Lý do quá dài. Vui lòng rút ngắn còn tối đa 1.000 ký tự."
            : "Lý do có ký tự không hợp lệ. Vui lòng kiểm tra lại.",
      );
      return;
    }
    setValidation("");
    void submit(reason.trim());
  }
  return (
    <Modal
      title={title}
      close={close}
      busy={busy}
      className={wide ? "claim-inspector" : undefined}
    >
      <form onSubmit={save}>
        <div className="decision-context">{children}</div>
        {note}
        <Textarea
          label="Lý do xử lý"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={4}
          required
          disabled={busy}
        />
        <MutationError error={validation || error} />
        <div className="actions">
          <Button
            type="button"
            variant="secondary"
            onClick={close}
            disabled={busy}
          >
            Hủy
          </Button>
          <Button variant={confirmVariant} disabled={busy || blocked}>
            {busy ? "Đang xử lý…" : "Xác nhận quyết định"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
