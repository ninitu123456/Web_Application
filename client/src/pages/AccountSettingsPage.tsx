import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorText, invalidate } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useResource } from "../lib/hooks";
import type { User } from "../lib/types";
import { AccountHeader } from "../components/AccountShell";
import { Button, Input, useToast } from "../components/ui";

/** Full name and password settings, moved here from the overview page. */
export function AccountSettingsPage() {
  const { user, updateUser } = useAuth();
  const current = useResource<User>("/users/me");
  useEffect(() => {
    if (current.data) {
      setName(current.data.data.fullName);
      updateUser(current.data.data);
    }
  }, [current.data, updateUser]);
  const [name, setName] = useState(user?.fullName || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const toast = useToast();
  async function save(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    if (!name.trim() || Array.from(name.trim()).length > 150) {
      setError("Họ tên cần từ 1 đến 150 ký tự.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<User>("/users/me", {
        method: "PATCH",
        body: { fullName: name.trim() },
      });
      updateUser(result.data);
      setName(result.data.fullName);
      invalidate();
      toast("Đã cập nhật họ tên.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="page-section">
      <AccountHeader
        title="Cài đặt tài khoản"
        lead="Đổi họ tên hiển thị hoặc mật khẩu đăng nhập."
      />
      <div className="acc-card settings-card" id="cai-dat">
        <form onSubmit={save} className="settings-form">
          <Input
            label="Họ và tên"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            disabled={busy}
            autoComplete="name"
          />
          <Input
            label="Email trường (không đổi được)"
            value={user?.email || ""}
            readOnly
          />
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <Link className="button secondary" to="/quen-mat-khau">
              Đổi mật khẩu
            </Link>
            <Button disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu thay đổi"}
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}
