import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useResource } from "../../lib/hooks";
import { invalidate } from "../../lib/api";
import type { AdminLookup } from "../../lib/extended-types";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Loading,
  Modal,
} from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Segment } from "../../components/AccountShell";
import { MutationError, PageHeader, Table, useMutation } from "./shared";

type Kind = "categories" | "locations";
const MAXIMUM: Record<Kind, number> = { categories: 100, locations: 150 };
const NOUN: Record<Kind, string> = {
  categories: "danh mục",
  locations: "địa điểm",
};

export function AdminLookupsPage() {
  const [params, setParams] = useSearchParams();
  const kind: Kind =
    params.get("tab") === "locations" ? "locations" : "categories";
  const categories = useResource<AdminLookup[]>("/admin/categories");
  const locations = useResource<AdminLookup[]>("/admin/locations");
  const result = kind === "categories" ? categories : locations;
  return (
    <>
      <PageHeader
        title="Danh mục & địa điểm"
        lead="Danh sách người dùng chọn khi đăng tin."
      />
      <div className="adm-segment-row">
        <Segment
          tabs
          label="Loại dữ liệu"
          value={kind}
          onChange={(key) => setParams({ tab: key })}
          options={[
            {
              key: "categories",
              label: "Danh mục",
              count: categories.data?.data.length,
            },
            {
              key: "locations",
              label: "Địa điểm",
              count: locations.data?.data.length,
            },
          ]}
        />
      </div>
      <LookupManager key={kind} kind={kind} result={result} />
      <p className="adm-footnote">
        <Icon name="alert" width="16" height="16" />
        Ngừng dùng chỉ ẩn {NOUN[kind]} khỏi form đăng tin mới và bộ lọc Khám
        phá; bài cũ vẫn giữ nguyên {NOUN[kind]}.
      </p>
    </>
  );
}

function AddRow({ kind }: { kind: Kind }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const mutation = useMutation();
  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value || value.length > MAXIMUM[kind]) {
      setError(
        !value ? "Vui lòng nhập tên." : "Tên quá dài. Vui lòng rút ngắn.",
      );
      return;
    }
    setError("");
    if (await mutation.run(`/admin/${kind}`, { name: value }, "POST"))
      setName("");
  }
  return (
    <form className="adm-add-row" onSubmit={(event) => void submit(event)}>
      <label>
        <Icon name="plus" width="18" height="18" />
        <span className="sr-only">Tên {NOUN[kind]} mới</span>
        <input
          value={name}
          maxLength={MAXIMUM[kind] + 10}
          placeholder={`Tên ${NOUN[kind]} mới…`}
          disabled={mutation.busy}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <Button disabled={mutation.busy}>
        {mutation.busy ? "Đang thêm…" : `Thêm ${NOUN[kind]}`}
      </Button>
      <MutationError error={error || mutation.error} />
    </form>
  );
}

function LookupManager({
  kind,
  result,
}: {
  kind: Kind;
  result: ReturnType<typeof useResource<AdminLookup[]>>;
}) {
  const [edit, setEdit] = useState<AdminLookup | null>(null);
  const [toggle, setToggle] = useState<AdminLookup | null>(null);
  const mutation = useMutation();
  const noun = NOUN[kind];
  return (
    <section className="adm-card adm-lookups">
      <AddRow kind={kind} />
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={invalidate} />
      ) : result.data?.data.length ? (
        <Table columns={[`Tên ${noun}`, "Trạng thái", ""]}>
          {result.data.data.map((row) => (
            <tr key={row.id}>
              <td>
                <strong>{row.name}</strong>
              </td>
              <td>
                <span
                  className={`badge dot ${row.isActive ? "status-returned" : "status-closed"}`}
                >
                  {row.isActive ? "Đang dùng" : "Ngừng dùng"}
                </span>
              </td>
              <td className="adm-actions">
                <Button
                  variant="secondary"
                  className="adm-small"
                  disabled={mutation.busy}
                  onClick={() => setEdit(row)}
                >
                  Đổi tên
                </Button>
                <Button
                  variant="secondary"
                  className="adm-small"
                  disabled={mutation.busy}
                  onClick={() => setToggle(row)}
                >
                  {row.isActive ? "Ngừng dùng" : "Dùng lại"}
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState title={`Chưa có ${noun}`} />
      )}
      <MutationError error={mutation.error} />
      {edit && (
        <RenameDialog kind={kind} row={edit} close={() => setEdit(null)} />
      )}
      {toggle && (
        <ConfirmDialog
          title={`${toggle.isActive ? "Ngừng dùng" : "Dùng lại"} ${noun} “${toggle.name}”?`}
          close={() => setToggle(null)}
          busy={mutation.busy}
          confirm={() => {
            void mutation
              .run(`/admin/${kind}/${toggle.id}`, {
                isActive: !toggle.isActive,
              })
              .then((success) => {
                if (success) setToggle(null);
              });
          }}
        >
          {mutation.error ||
            `“${toggle.name}” sẽ ${toggle.isActive ? "không còn trong lựa chọn cho bài đăng mới" : "có thể được chọn lại"}. Thông tin trên các bài đăng cũ được giữ nguyên.`}
        </ConfirmDialog>
      )}
    </section>
  );
}
function RenameDialog({
  kind,
  row,
  close,
}: {
  kind: Kind;
  row: AdminLookup;
  close: () => void;
}) {
  const [name, setName] = useState(row.name);
  const [error, setError] = useState("");
  const mutation = useMutation();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || name.trim().length > MAXIMUM[kind]) {
      setError(
        !name.trim() ? "Vui lòng nhập tên." : "Tên quá dài. Vui lòng rút ngắn.",
      );
      return;
    }
    if (await mutation.run(`/admin/${kind}/${row.id}`, { name: name.trim() }))
      close();
  }
  return (
    <Modal title={`Đổi tên “${row.name}”`} close={close} busy={mutation.busy}>
      <form onSubmit={(e) => void submit(e)}>
        <Input
          label={kind === "categories" ? "Tên danh mục" : "Tên địa điểm"}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          disabled={mutation.busy}
        />
        <MutationError error={error || mutation.error} />
        <div className="actions">
          <Button
            type="button"
            variant="secondary"
            disabled={mutation.busy}
            onClick={close}
          >
            Hủy
          </Button>
          <Button disabled={mutation.busy}>
            {mutation.busy ? "Đang lưu…" : "Lưu thay đổi"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
