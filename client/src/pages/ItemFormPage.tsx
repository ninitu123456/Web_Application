import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api, ApiError, errorText, invalidate } from "../lib/api";
import { useResource } from "../lib/hooks";
import { useAuth } from "../lib/auth";
import {
  campusToday,
  itemFieldErrors,
  touchItemField,
  type ItemFields as Fields,
} from "../lib/item-form";
import { compressImage } from "../lib/image-compress";
import {
  clearDraft,
  hasContent,
  loadDraft,
  loadDraftPhotos,
  saveDraft,
  saveDraftPhotos,
} from "../lib/item-draft";
import {
  reconcileUploadedImages,
  runImageUploads,
  updateUpload,
  uploadLabels,
  type UploadEntry,
  type UploadUpdate,
} from "../lib/image-uploads";
import { changeItemField } from "../lib/item-form";
import { Icon } from "../components/Icon";
import type { Item, ItemType, Lookup } from "../lib/types";
import {
  Button,
  ConfirmDialog,
  ErrorState,
  Input,
  ItemImage,
  Loading,
  Select,
  StatusBadge,
  Textarea,
  useToast,
} from "../components/ui";

const empty: Fields = {
  title: "",
  type: "LOST",
  categoryId: "",
  locationId: "",
  eventDate: "",
  description: "",
  color: "",
};
const QUESTION_MAX = 200;
const TITLE_MAX = 200;
const chars = (value: string) => Array.from(value).length;
type StepKey = "type" | "info" | "questions" | "review";
const STEP_META: Record<
  StepKey,
  { label: string; icon: "image" | "list" | "shield" | "eye" }
> = {
  type: { label: "Loại tin & ảnh", icon: "image" },
  info: { label: "Thông tin đồ vật", icon: "list" },
  questions: { label: "Câu hỏi xác minh", icon: "shield" },
  review: { label: "Xem trước & đăng", icon: "eye" },
};
/** FOUND posts have the verification-question step; LOST posts do not. */
export function stepsFor(type: ItemType): StepKey[] {
  return type === "FOUND"
    ? ["type", "info", "questions", "review"]
    : ["type", "info", "review"];
}
/** Errors per question row: at least one question, no duplicates. */
export function questionErrors(questions: string[]) {
  const errors: Record<number, string> = {};
  const seen = new Map<string, number>();
  questions.forEach((question, index) => {
    const value = question.trim();
    if (!value) return;
    if (chars(value) > QUESTION_MAX)
      errors[index] = `Câu hỏi tối đa ${QUESTION_MAX} ký tự.`;
    const key = value.toLocaleLowerCase("vi");
    if (seen.has(key)) errors[index] = "Câu hỏi này bị trùng với câu ở trên.";
    else seen.set(key, index);
  });
  if (!questions.some((question) => question.trim()))
    errors[0] = "Vui lòng nhập ít nhất 1 câu hỏi xác minh.";
  return errors;
}
function uploadSummary(entries: UploadEntry[]) {
  const count = (status: UploadEntry["status"]) =>
    entries.filter((entry) => entry.status === status).length;
  const parts = [
    count("saved") && `${count("saved")} ảnh đã tải xong`,
    count("pending") &&
      `${count("pending")} ảnh sẵn sàng, sẽ tải lên khi bạn bấm Đăng tin`,
    count("failed") && `${count("failed")} ảnh tải lỗi`,
    count("uncertain") && `${count("uncertain")} ảnh cần kiểm tra lại`,
  ].filter(Boolean);
  return parts.join(" · ");
}
const clock = (time: number) =>
  new Date(time).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
export function ItemFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const original = useResource<Item>(id ? `/items/${id}` : null);
  if (id && original.loading) return <Loading />;
  if (id && original.error)
    return <ErrorState error={original.error} retry={invalidate} />;
  if (
    id &&
    original.data &&
    (original.data.data.userId !== user?.id ||
      original.data.data.visibility === "HIDDEN" ||
      original.data.data.status !== "OPEN")
  )
    return (
      <ErrorState
        error={
          new ApiError(403, "Bạn chỉ có thể sửa bài của mình khi bài đang mở.")
        }
      />
    );
  return (
    <ItemForm
      key={id || "new"}
      original={original.data?.data}
      initialType={params.get("type") === "FOUND" ? "FOUND" : "LOST"}
      explicitType={
        params.get("type") === "FOUND" || params.get("type") === "LOST"
      }
      initialTitle={(params.get("title") ?? "").slice(0, 120)}
      userId={user?.id}
      navigate={navigate}
    />
  );
}
function ItemForm({
  original,
  initialType,
  explicitType,
  initialTitle = "",
  userId,
  navigate,
}: {
  original?: Item;
  initialType: ItemType;
  explicitType: boolean;
  initialTitle?: string;
  userId?: number;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const [fields, setFields] = useState<Fields>(
    original
      ? {
          title: original.title,
          type: original.type,
          categoryId: String(original.categoryId),
          locationId: String(original.locationId),
          eventDate: original.eventDate,
          description: original.description,
          color: original.color || "",
        }
      : { ...empty, type: initialType, title: initialTitle },
  );
  const originalQuestions = (original?.verificationQuestions ?? []).map(
    (row) => row.question,
  );
  const [questions, setQuestions] = useState<string[]>(
    originalQuestions.length ? originalQuestions : [""],
  );
  const [questionErrorMap, setQuestionErrorMap] = useState<
    Record<number, string>
  >({});
  const [step, setStep] = useState(1);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof Fields, string>>
  >({});
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const [saved, setSaved] = useState<Item | undefined>(original);
  const [files, setFiles] = useState<UploadEntry[]>([]);
  const queue = useRef<UploadEntry[]>([]);
  const snapshotRequest = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const imagesMutated = useRef(false);
  const urls = useRef(new Map<string, string>());
  const formRef = useRef<HTMLFormElement>(null);
  const [preparing, setPreparing] = useState(0);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const draftReady = useRef(Boolean(original) || !userId);
  function changeQueue(change: (old: UploadEntry[]) => UploadEntry[]) {
    queue.current = change(queue.current);
    setFiles(queue.current);
  }
  const pendingCount = files.filter((entry) => entry.status !== "saved").length;
  const savedImages = (saved?.images || []).filter(
    (image) => !files.some((entry) => entry.image?.id === image.id),
  );
  const previewImages = [
    ...(saved?.images || []).map((image) => ({
      key: "saved:" + image.id,
      src: image.url,
    })),
    ...files
      .filter((entry) => entry.status !== "saved")
      .map((entry) => ({ key: entry.key, src: entry.previewUrl })),
  ];
  const photoCount = (saved?.images.length || 0) + pendingCount;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<number | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);
  const toast = useToast();
  const categories = useResource<Lookup[]>("/categories");
  const locations = useResource<Lookup[]>("/locations");
  const created = !original && Boolean(saved);
  const wizard = !created;
  const found = fields.type === "FOUND";
  const steps = stepsFor(fields.type);
  const current = Math.min(step, steps.length);
  const stepKey: StepKey = created ? "type" : steps[current - 1];
  const nextStep = () => {
    setError("");
    setStep(Math.min(current + 1, steps.length));
  };
  const goTo = (key: StepKey) => {
    setError("");
    setStep(steps.indexOf(key) + 1);
  };
  const categoryName = categories.data?.data.find(
    (row) => row.id === Number(fields.categoryId),
  )?.name;
  const locationName = locations.data?.data.find(
    (row) => row.id === Number(fields.locationId),
  )?.name;
  const dateText = fields.eventDate
    ? fields.eventDate.split("-").reverse().join("/")
    : "";
  const asked = questions.map((q) => q.trim()).filter(Boolean);
  useEffect(() => {
    stepTitle.current?.focus();
  }, [step]);
  function validateFields(form: HTMLFormElement) {
    const errors = itemFieldErrors(fields);
    setFieldErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      setStep(2);
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(),
      );
      return false;
    }
    return true;
  }
  function validateQuestions(form: HTMLFormElement) {
    if (!found) return true;
    const errors = questionErrors(questions);
    setQuestionErrorMap(errors);
    const first = Object.keys(errors).map(Number)[0];
    if (first === undefined) return true;
    setStep(steps.indexOf("questions") + 1);
    requestAnimationFrame(() =>
      form.querySelector<HTMLElement>(`[name="question-${first}"]`)?.focus(),
    );
    return false;
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      snapshotRequest.current?.abort();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current.clear();
      if (imagesMutated.current) invalidate();
    };
  }, []);
  const set = (key: keyof Fields, value: string) => {
    const next = changeItemField(fields, fieldErrors, key, value);
    setFields(next.fields);
    setFieldErrors(next.errors);
  };
  const touch = (key: keyof Fields) => {
    if (!String(fields[key]).trim()) return;
    setFieldErrors((errors) => touchItemField(fields, errors, key));
  };
  function changeQuestions(next: string[]) {
    setQuestions(next);
    // Like the other fields: once a row shows an error, re-check it live.
    if (Object.keys(questionErrorMap).length) {
      const errors = questionErrors(next);
      setQuestionErrorMap(
        Object.fromEntries(
          Object.keys(questionErrorMap)
            .map(Number)
            .filter((index) => errors[index])
            .map((index) => [index, errors[index]]),
        ),
      );
    }
  }
  // Restore an unsent draft once, for new posts only.
  useEffect(() => {
    if (original || !userId) return;
    let cancelled = false;
    const draft = loadDraft(userId);
    void (async () => {
      const photos = draft ? await loadDraftPhotos(userId) : [];
      if (cancelled) return;
      if (
        draft &&
        (hasContent(draft.fields) ||
          photos.length ||
          draft.questions.some((question) => question.trim()))
      ) {
        setFields(
          explicitType ? { ...draft.fields, type: initialType } : draft.fields,
        );
        setStep(draft.step);
        if (draft.questions.length) setQuestions(draft.questions);
        if (photos.length) {
          const entries = photos.map((photo) => {
            const file = new File([photo.blob], photo.name, {
              type: photo.type,
            });
            const previewUrl = URL.createObjectURL(file);
            urls.current.set(photo.key, previewUrl);
            return {
              key: photo.key,
              file,
              previewUrl,
              status: "pending" as const,
              attempt: 0,
            };
          });
          changeQueue(() => entries);
        }
        setRestoredAt(draft.savedAt);
        setDraftSavedAt(draft.savedAt);
      }
      draftReady.current = true;
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Switching "Báo mất đồ" / "Báo nhặt được" from the menu while on the form.
  const firstType = useRef(initialType);
  useEffect(() => {
    if (original || created || initialType === firstType.current) return;
    firstType.current = initialType;
    setFields((old) => ({ ...old, type: initialType }));
    setStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialType]);
  // Autosave text fields, questions and the wizard step.
  useEffect(() => {
    if (original || !userId || created || !draftReady.current) return;
    const timer = window.setTimeout(() => {
      if (
        hasContent(fields) ||
        queue.current.length ||
        questions.some((question) => question.trim())
      ) {
        const at = saveDraft(userId, fields, step, questions);
        if (at) setDraftSavedAt(at);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [fields, step, questions, files, original, userId, created]);
  // Autosave chosen photos (pending ones only).
  useEffect(() => {
    if (original || !userId || created || !draftReady.current) return;
    const pending = files.filter((entry) => entry.status === "pending");
    void saveDraftPhotos(
      userId,
      pending.map((entry) => ({
        key: entry.key,
        name: entry.file.name,
        type: entry.file.type,
        blob: entry.file,
      })),
    );
  }, [files, original, userId, created]);
  function startOver() {
    if (userId) void clearDraft(userId);
    for (const entry of queue.current) {
      const url = urls.current.get(entry.key);
      if (url) URL.revokeObjectURL(url);
      urls.current.delete(entry.key);
    }
    changeQueue(() => []);
    setFields({ ...empty, type: initialType });
    setFieldErrors({});
    setQuestions([""]);
    setQuestionErrorMap({});
    setStep(1);
    setRestoredAt(null);
    setDraftSavedAt(null);
    setError("");
  }
  function dropFile(key: string) {
    const url = urls.current.get(key);
    if (url) URL.revokeObjectURL(url);
    urls.current.delete(key);
    changeQueue((old) => old.filter((entry) => entry.key !== key));
  }
  function chooseFiles(selected: FileList | null) {
    if (!selected || lock.current || pendingDeletion !== null) return;
    const incoming = Array.from(selected);
    if (
      incoming.some(
        (file) =>
          !["image/jpeg", "image/png", "image/gif", "image/webp"].includes(
            file.type,
          ) ||
          file.size > 5 * 1024 * 1024 ||
          file.size === 0,
      )
    ) {
      setError(
        "Vui lòng chọn ảnh JPG, PNG, GIF hoặc WebP có nội dung, dung lượng tối đa 5 MiB.",
      );
      return;
    }
    if (
      (saved?.images.length || 0) +
        queue.current.filter((entry) => entry.status !== "saved").length +
        incoming.length >
      5
    ) {
      setError("Mỗi bài đăng có tối đa 5 ảnh, tính cả ảnh đã lưu.");
      return;
    }
    setError("");
    setPreparing((count) => count + incoming.length);
    void Promise.all(incoming.map((file) => compressImage(file))).then(
      (prepared) => {
        if (!mounted.current) return;
        setPreparing((count) => Math.max(0, count - incoming.length));
        const room =
          5 -
          (saved?.images.length || 0) -
          queue.current.filter((entry) => entry.status !== "saved").length;
        const entries = prepared.slice(0, Math.max(0, room)).map((file) => {
          const key = crypto.randomUUID(),
            previewUrl = URL.createObjectURL(file);
          urls.current.set(key, previewUrl);
          return {
            key,
            file,
            previewUrl,
            status: "pending" as const,
            attempt: 0,
          };
        });
        changeQueue((old) => [...old, ...entries]);
      },
    );
  }
  async function refreshSaved(itemId: number) {
    snapshotRequest.current?.abort();
    const request = new AbortController();
    snapshotRequest.current = request;
    const response = await api<Item>("/items/" + itemId, {
      signal: request.signal,
    });
    if (
      !mounted.current ||
      request.signal.aborted ||
      snapshotRequest.current !== request
    )
      throw new DOMException("Outdated image snapshot", "AbortError");
    const kept = reconcileUploadedImages(queue.current, response.data.images);
    const keys = new Set(kept.map((entry) => entry.key));
    for (const entry of queue.current) {
      if (!keys.has(entry.key)) {
        const url = urls.current.get(entry.key);
        if (url) URL.revokeObjectURL(url);
        urls.current.delete(entry.key);
      }
    }
    changeQueue(() => kept);
    setSaved(response.data);
    return response.data;
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || uncertain || pendingDeletion !== null) return;
    const form = event.currentTarget;
    if (wizard && stepKey === "type") {
      nextStep();
      return;
    }
    if (!validateFields(form)) return;
    if (wizard && stepKey === "info") {
      nextStep();
      return;
    }
    if (!validateQuestions(form)) return;
    if (wizard && stepKey === "questions") {
      nextStep();
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    let current = saved;
    try {
      if (!created) {
        const body: Record<string, unknown> = {
          title: fields.title.trim(),
          description: fields.description.trim(),
          eventDate: fields.eventDate,
          color: fields.color.trim() || null,
        };
        if (
          fields.type === "FOUND" &&
          (original
            ? JSON.stringify(asked) !== JSON.stringify(originalQuestions)
            : asked.length)
        )
          body.verificationQuestions = asked;
        if (!original) {
          body.type = fields.type;
          body.categoryId = Number(fields.categoryId);
          body.locationId = Number(fields.locationId);
        } else {
          // Unchanged inactive references are retained; backend validates only supplied reference fields.
          if (Number(fields.categoryId) !== original.categoryId)
            body.categoryId = Number(fields.categoryId);
          if (Number(fields.locationId) !== original.locationId)
            body.locationId = Number(fields.locationId);
        }
        const result = await api<Item>(
          original ? `/items/${original.id}` : "/items",
          { method: original ? "PATCH" : "POST", body },
        );
        current = result.data;
        setSaved(current);
        setSavedMessage(true);
        // Replace creation URL immediately: a refresh cannot submit a second Item.
        if (!original)
          window.history.replaceState(
            window.history.state,
            "",
            `/do-vat/${current.id}/sua`,
          );
      }
      // The post now exists: a leftover draft would only create a duplicate.
      if (!original && userId && current) void clearDraft(userId);
      if (current && pendingCount) {
        const itemId = current.id;
        const results = await runImageUploads(
          queue.current,
          async (file, onProgress) => {
            const data = new FormData();
            data.append("images", file);
            const response = await api<{ id: number; url: string }[]>(
              `/items/${itemId}/images`,
              { method: "POST", body: data, onUploadProgress: onProgress },
            );
            return response.data[0];
          },
          (update: UploadUpdate) => {
            changeQueue((old) => updateUpload(old, update));
            if (update.image) {
              const image = update.image;
              setSaved((old) =>
                old
                  ? {
                      ...old,
                      images: [
                        ...old.images.filter(
                          (existing) => existing.id !== image.id,
                        ),
                        image,
                      ],
                    }
                  : old,
              );
            }
          },
        );
        const failure = results.find((result) => !result.success);
        if (failure) {
          if (
            results.some((result) => "uncertain" in result && result.uncertain)
          )
            setUncertain(true);
          throw failure.error;
        }
      }
      invalidate();
      if (!original && userId) void clearDraft(userId);
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current.clear();
      toast(original ? "Đã lưu thay đổi." : "Đăng tin thành công.");
      navigate(`/do-vat/${current!.id}`, { replace: true });
    } catch (e) {
      setError(errorText(e));
      if (current) {
        setSavedMessage(true);
        try {
          await refreshSaved(current.id);
        } catch {
          setUncertain(true);
        }
      } else if (e instanceof ApiError && (e.status === 0 || e.status >= 500))
        setUncertain(true);
      invalidate();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function verifyImages() {
    if (!saved || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await refreshSaved(saved.id);
      const unresolved = queue.current.some(
        (entry) => entry.status === "uncertain",
      );
      setUncertain(unresolved);
      setError(
        unresolved
          ? "Kết quả upload chưa xác định. Xem bài đăng để đối chiếu; không tự tải lại ảnh này nhằm tránh trùng."
          : "",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function reconcileDeletion(
    itemId: number,
    imageId: number,
    failure?: unknown,
  ) {
    try {
      const fresh = await refreshSaved(itemId);
      setPendingDeletion(null);
      if (fresh.images.some((image) => image.id === imageId)) {
        setError(
          (failure ? errorText(failure) + " " : "") +
            "Ảnh vẫn còn trên bài đăng. Bạn có thể thử xóa lại.",
        );
      } else {
        setError(
          failure
            ? errorText(failure) +
                " Đã đối chiếu: ảnh không còn trong bài đăng, không cần xóa lại."
            : "",
        );
        toast("Đã xác nhận ảnh không còn trong bài đăng.");
      }
      // Keep the verified snapshot: an extra parent GET could fail and discard
      // local files. Invalidate shared views when this form unmounts instead.
    } catch (error) {
      if (
        !mounted.current ||
        (error instanceof Error && error.name === "AbortError")
      )
        return;
      setPendingDeletion(imageId);
      setError(
        "Chưa xác định kết quả xóa ảnh. Không thể đối chiếu với máy chủ; hãy thử đồng bộ lại ảnh.",
      );
    }
  }
  async function verifyDeletion() {
    if (!saved || pendingDeletion === null || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await reconcileDeletion(saved.id, pendingDeletion);
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function removeImage() {
    if (!saved || deleting === null || lock.current || pendingDeletion !== null)
      return;
    const itemId = saved.id,
      imageId = deleting;
    imagesMutated.current = true;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      let failure: unknown;
      try {
        await api("/items/" + itemId + "/images/" + imageId, {
          method: "DELETE",
        });
      } catch (error) {
        failure = error;
      }
      // Neither a 2xx nor an error alone substitutes for the authoritative list.
      if (mounted.current) await reconcileDeletion(itemId, imageId, failure);
    } finally {
      lock.current = false;
      if (mounted.current) {
        setDeleting(null);
        setBusy(false);
      }
    }
  }
  function lookupSelect(
    kind: "categoryId" | "locationId",
    label: string,
    rows: Lookup[] | undefined,
  ) {
    const oldId = original?.[kind];
    const currentLookup =
      kind === "categoryId" ? original?.category : original?.location;
    const inactive = oldId && rows && !rows.some((row) => row.id === oldId);
    return (
      <Select
        label={label}
        name={kind}
        error={fieldErrors[kind]}
        value={fields[kind]}
        onChange={(event) => set(kind, event.target.value)}
        required
        disabled={busy || created || !rows}
      >
        <option value="">Chọn {label.toLowerCase()}</option>
        {inactive && (
          <option value={oldId}>
            {currentLookup?.name || `${label} cũ`} (đã ngừng hoạt động — giá trị
            hiện tại)
          </option>
        )}
        {rows?.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
      </Select>
    );
  }
  const lookupsMissing = !categories.data || !locations.data;
  const heading = (key: StepKey, children: ReactNode) => (
    <h2
      ref={stepKey === key ? stepTitle : undefined}
      tabIndex={-1}
      className="pf-step-title"
    >
      {children}
    </h2>
  );
  const tips: Record<Exclude<StepKey, "review">, [string, string[]]> = {
    type: [
      "Mẹo chụp ảnh",
      [
        "Chụp toàn bộ món đồ trên nền trơn",
        found
          ? "Không chụp lộ đặc điểm bí mật bạn định hỏi"
          : "Che thông tin cá nhân như tên, số thẻ",
        "Ảnh đầu tiên sẽ là ảnh bìa",
      ],
    ],
    info: [
      "Viết tin dễ tìm",
      [
        "Tiêu đề có loại đồ và màu sắc",
        found
          ? "Ghi rõ nơi và thời điểm nhặt được"
          : "Ghi rõ nơi và thời điểm bị mất",
        found
          ? "Cho biết đồ đang được giữ ở đâu"
          : "Mô tả đặc điểm dễ nhận ra từ xa",
      ],
    ],
    questions: ["Ai thấy gì?", []],
  };
  const firstTile = savedImages.length ? "saved" : "file";
  return (
    <section className="page-section pf">
      <header className="pf-head">
        <span className="eyebrow">ĐĂNG TIN</span>
        <h1>
          {original
            ? "Sửa tin đăng"
            : found
              ? "Đăng tin nhặt được"
              : "Đăng tin bị mất"}
        </h1>
        <p>
          {original
            ? "Thay đổi chỉ được lưu khi bạn bấm Lưu thay đổi ở bước cuối."
            : "Mất khoảng 2 phút. Bản nháp được tự lưu trên máy này."}
        </p>
      </header>
      {savedMessage && (
        <div className="notice" role="status">
          Nội dung bài đăng đã được lưu. Nếu tải ảnh gặp lỗi, kiểm tra ảnh đã
          lưu bên dưới trước khi thử lại.{" "}
          <Link to={`/do-vat/${saved?.id}`}>Xem bài đăng ↗</Link>
        </div>
      )}
      {wizard && (
        <ol className="pf-stepper" aria-label="Tiến trình đăng tin">
          {steps.map((key, index) => {
            const state =
              index + 1 < current
                ? "done"
                : index + 1 === current
                  ? "current"
                  : "todo";
            return (
              <li
                key={key}
                className={state}
                aria-current={state === "current" ? "step" : undefined}
              >
                <span className="pf-step-icon" aria-hidden="true">
                  <Icon
                    name={state === "done" ? "check" : STEP_META[key].icon}
                    width="18"
                    height="18"
                  />
                </span>
                <span className="pf-step-text">
                  <small>Bước {index + 1}</small>
                  <strong>{STEP_META[key].label}</strong>
                  {state === "done" && (
                    <span className="sr-only"> (đã xong)</span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <div className="pf-layout">
        <form
          ref={formRef}
          className="pf-card"
          onSubmit={submit}
          noValidate
          aria-label={original ? "Sửa tin đăng" : "Đăng tin"}
        >
          {wizard && restoredAt !== null && !original && (
            <div className="draft-notice" role="status">
              <span>
                <strong>Đã khôi phục bản nháp</strong> lưu lúc{" "}
                {clock(restoredAt)}{" "}
                {new Date(restoredAt).toLocaleDateString("vi-VN")}.
              </span>
              <button type="button" className="link-button" onClick={startOver}>
                Bắt đầu lại
              </button>
            </div>
          )}

          {/* Step 1: type and photos */}
          <div className="pf-step" hidden={stepKey !== "type"}>
            {heading("type", "Bạn muốn đăng gì?")}
            <fieldset
              className="pf-types"
              disabled={busy || created || Boolean(original)}
            >
              <legend className="sr-only">Loại tin đăng</legend>
              {(["LOST", "FOUND"] as const).map((type) => (
                <label
                  key={type}
                  className={`pf-type ${type === "LOST" ? "lost" : "found"}${
                    fields.type === type ? " selected" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="type"
                    value={type}
                    checked={fields.type === type}
                    onChange={() => set("type", type)}
                  />
                  <span className="pf-type-icon" aria-hidden="true">
                    <Icon
                      name={type === "LOST" ? "search" : "box"}
                      width="24"
                      height="24"
                    />
                  </span>
                  <span className="pf-type-text">
                    <strong>
                      {type === "LOST" ? "Tôi bị mất đồ" : "Tôi nhặt được đồ"}
                    </strong>
                    <small>
                      {type === "LOST"
                        ? "Mô tả món đồ để người nhặt được nhận ra và liên hệ bạn."
                        : "Đăng để chủ nhân tìm thấy. Bạn sẽ đặt câu hỏi xác minh để chắc chắn trả đúng người."}
                    </small>
                  </span>
                  <span className="pf-radio" aria-hidden="true" />
                </label>
              ))}
            </fieldset>
            {original && (
              <p className="field-hint">
                Loại tin được giữ nguyên sau khi tạo.
              </p>
            )}
            <section className="pf-photos" aria-labelledby="pf-photos-title">
              <div className="pf-section-head">
                <h3 id="pf-photos-title">
                  Hình ảnh <span className="pf-chip">tùy chọn</span>
                </h3>
                <span className="pf-counter">{photoCount}/5 ảnh</span>
              </div>
              <p className="pf-lead">
                Ảnh rõ nét giúp chủ nhân nhận ra đồ nhanh hơn. Che hoặc cắt bỏ
                thông tin cá nhân (tên, số thẻ…).
              </p>
              <div className="pf-photo-grid">
                {savedImages.map((image, index) => (
                  <div
                    className="pf-photo"
                    key={image.id}
                    data-image-id={image.id}
                  >
                    <ItemImage src={image.url} title="Ảnh đã lưu" />
                    <button
                      type="button"
                      className="pf-photo-remove"
                      disabled={busy || pendingDeletion !== null}
                      onClick={() => setDeleting(image.id)}
                      aria-label={`Xóa ảnh đã lưu ${index + 1}`}
                    >
                      <Icon name="close" width="14" height="14" />
                    </button>
                    {index === 0 && <span className="pf-cover">Ảnh bìa</span>}
                    {pendingDeletion === image.id && (
                      <small className="pf-photo-state" role="status">
                        Chưa xác định kết quả xóa
                      </small>
                    )}
                  </div>
                ))}
                {files.map((entry, index) => (
                  <div
                    className="pf-photo"
                    key={entry.key}
                    data-image-id={entry.image?.id}
                    data-upload-key={entry.key}
                    data-upload-status={entry.status}
                  >
                    <img src={entry.previewUrl} alt={`Ảnh chọn ${index + 1}`} />
                    {entry.status === "saved" ? (
                      <button
                        type="button"
                        className="pf-photo-remove"
                        disabled={busy || pendingDeletion !== null}
                        onClick={() => setDeleting(entry.image!.id)}
                        aria-label={`Xóa ảnh đã lưu ${index + 1}`}
                      >
                        <Icon name="close" width="14" height="14" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="pf-photo-remove"
                        disabled={busy || entry.status === "uncertain"}
                        onClick={() => dropFile(entry.key)}
                        aria-label={`Bỏ ảnh chờ tải ${index + 1}`}
                      >
                        <Icon name="close" width="14" height="14" />
                      </button>
                    )}
                    {firstTile === "file" && index === 0 && (
                      <span className="pf-cover">Ảnh bìa</span>
                    )}
                    {entry.status === "uploading" && (
                      <span
                        className={`upload-progress${entry.progress ? "" : " indeterminate"}`}
                        role="progressbar"
                        aria-label={`Tiến độ tải ảnh ${index + 1}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round((entry.progress || 0) * 100)}
                      >
                        <span
                          style={{
                            width: `${Math.round((entry.progress || 0) * 100)}%`,
                          }}
                        />
                      </span>
                    )}
                    {(pendingDeletion === entry.image?.id ||
                      ["uploading", "failed", "uncertain"].includes(
                        entry.status,
                      )) && (
                      <small
                        role={entry.status === "failed" ? "alert" : "status"}
                        className={`pf-photo-state upload-state-${entry.status}`}
                      >
                        {pendingDeletion === entry.image?.id
                          ? "Chưa xác định kết quả xóa"
                          : entry.status === "uploading"
                            ? entry.progress
                              ? `Đang tải… ${Math.round(entry.progress * 100)}%`
                              : "Đang tải…"
                            : entry.status === "failed"
                              ? `${uploadLabels[entry.status]}: ${errorText(entry.error)}`
                              : uploadLabels[entry.status]}
                      </small>
                    )}
                    {entry.status === "failed" && (
                      <button
                        type="button"
                        className="pf-photo-retry"
                        disabled={busy || uncertain || pendingDeletion !== null}
                        onClick={() => formRef.current?.requestSubmit()}
                      >
                        Thử lại ảnh lỗi
                      </button>
                    )}
                  </div>
                ))}
                <label
                  className={`pf-add-photo${dragging ? " dragging" : ""}${
                    busy || pendingDeletion !== null || photoCount >= 5
                      ? " disabled"
                      : ""
                  }`}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    if (busy || photoCount >= 5) return;
                    chooseFiles(event.dataTransfer.files);
                  }}
                >
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    multiple
                    disabled={
                      busy || pendingDeletion !== null || photoCount >= 5
                    }
                    onChange={(e) => {
                      chooseFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <Icon name="plus" width="26" height="26" />
                  <strong>
                    {photoCount >= 5 ? "Đã đủ 5 ảnh" : "Thêm ảnh"}
                  </strong>
                  <small>Kéo thả hoặc bấm để chọn</small>
                  <small>JPG, PNG, GIF, WebP · tối đa 5 MiB</small>
                </label>
              </div>
              {preparing > 0 && (
                <p className="upload-preparing" role="status">
                  Đang chuẩn bị {preparing} ảnh…
                </p>
              )}
              {files.length > 0 && !busy && preparing === 0 && (
                <p className="upload-summary" role="status">
                  {uploadSummary(files)}
                </p>
              )}
            </section>
          </div>

          {/* Step 2: item details */}
          <fieldset
            className="pf-step"
            hidden={stepKey !== "info"}
            disabled={busy || created}
          >
            <legend className="sr-only">Thông tin đồ vật</legend>
            {heading("info", "Thông tin đồ vật")}
            <p className="pf-lead">
              Những thông tin này hiển thị công khai trên trang Khám phá.
            </p>
            <div className="pf-grid">
              <div className="pf-full">
                <Input
                  label="Tiêu đề"
                  name="title"
                  error={fieldErrors.title}
                  value={fields.title}
                  maxLength={TITLE_MAX}
                  onChange={(e) => set("title", e.target.value)}
                  onBlur={() => touch("title")}
                  placeholder={
                    found
                      ? "Ví dụ: Ô dù gấp màu xanh navy"
                      : "Ví dụ: Tai nghe AirPods Pro hộp trắng"
                  }
                  hint={`Ngắn gọn: loại đồ + màu/hiệu. ${chars(fields.title)}/${TITLE_MAX} ký tự`}
                  required
                />
              </div>
              {lookupSelect("categoryId", "Danh mục", categories.data?.data)}
              {lookupSelect(
                "locationId",
                found ? "Địa điểm nhặt được" : "Địa điểm bị mất",
                locations.data?.data,
              )}
              {Boolean(categories.error || locations.error) && (
                <div className="pf-full">
                  <ErrorState
                    error={categories.error || locations.error}
                    retry={invalidate}
                  />
                </div>
              )}
              <Input
                label={found ? "Ngày nhặt được" : "Ngày bị mất"}
                type="date"
                name="eventDate"
                error={fieldErrors.eventDate}
                value={fields.eventDate}
                onChange={(e) => set("eventDate", e.target.value)}
                onBlur={() => touch("eventDate")}
                min="1000-01-01"
                max={campusToday()}
                required
              />
              <Input
                label={
                  <>
                    Màu sắc <span className="pf-chip">tùy chọn</span>
                  </>
                }
                name="color"
                error={fieldErrors.color}
                value={fields.color}
                placeholder="Ví dụ: Xanh navy"
                onChange={(e) => set("color", e.target.value)}
              />
              <div className="pf-full">
                <Textarea
                  label="Mô tả"
                  name="description"
                  error={fieldErrors.description}
                  value={fields.description}
                  onChange={(e) => set("description", e.target.value)}
                  onBlur={() => touch("description")}
                  placeholder={
                    found
                      ? "Nhặt được ở đâu, lúc nào, đang giữ ở đâu…"
                      : "Mất ở đâu, lúc nào, đặc điểm dễ nhận ra…"
                  }
                  rows={4}
                  required
                />
              </div>
            </div>
            <p className="pf-secret-note">
              <Icon name="lock" width="16" height="16" />
              <span>
                {found
                  ? "Đừng ghi đặc điểm bí mật (đồ bên trong, chữ khắc, vết xước…). Hãy dùng chúng làm câu hỏi xác minh ở bước sau."
                  : "Đừng ghi đặc điểm bí mật (đồ bên trong, chữ khắc, vết xước…). Giữ chúng để kiểm tra người liên hệ có thật sự nhặt được đồ của bạn."}
              </span>
            </p>
          </fieldset>

          {/* Step 3 (FOUND only): verification questions */}
          {found && (
            <fieldset
              className="pf-step"
              hidden={stepKey !== "questions"}
              disabled={busy || created}
            >
              <legend className="sr-only">Câu hỏi xác minh</legend>
              <div className="pf-section-head">
                {heading(
                  "questions",
                  <>
                    Câu hỏi xác minh{" "}
                    <span className="pf-chip required">bắt buộc</span>
                  </>,
                )}
                <span className="pf-counter">{questions.length}/3 câu hỏi</span>
              </div>
              <div className="pf-proof-banner">
                <Icon name="shield" width="24" height="24" />
                <div>
                  <strong>Câu trả lời chính là bằng chứng sở hữu</strong>
                  <p>
                    Người muốn nhận lại đồ phải trả lời các câu hỏi này. Chỉ bạn
                    và quản trị viên thấy câu trả lời; bạn so với món đồ thật
                    rồi quyết định duyệt hay từ chối.
                  </p>
                </div>
              </div>
              <ol className="pf-questions">
                {questions.map((question, index) => {
                  const id = `pf-question-${index}`;
                  const message = questionErrorMap[index];
                  return (
                    <li className="pf-question" key={index}>
                      <span className="pf-q-number" aria-hidden="true">
                        {index + 1}
                      </span>
                      <div className="pf-q-field">
                        <label htmlFor={id} className="sr-only">
                          Câu hỏi {index + 1}
                        </label>
                        <input
                          id={id}
                          name={`question-${index}`}
                          value={question}
                          maxLength={QUESTION_MAX}
                          aria-invalid={Boolean(message)}
                          aria-describedby={`${id}-count${message ? ` ${id}-error` : ""}`}
                          placeholder={
                            [
                              "Ví dụ: Bên trong có những gì?",
                              "Ví dụ: Móc khóa hình gì?",
                              "Ví dụ: Ốp lưng dán sticker hình gì?",
                            ][index]
                          }
                          onChange={(e) =>
                            changeQuestions(
                              questions.map((value, i) =>
                                i === index ? e.target.value : value,
                              ),
                            )
                          }
                        />
                        <small id={`${id}-count`} className="pf-q-count">
                          {chars(question)}/{QUESTION_MAX}
                        </small>
                        {message && (
                          <small id={`${id}-error`} className="error-text">
                            {message}
                          </small>
                        )}
                      </div>
                      <button
                        type="button"
                        className="pf-q-remove"
                        aria-label={`Xóa câu hỏi ${index + 1}`}
                        disabled={questions.length <= 1}
                        onClick={() => {
                          changeQuestions(
                            questions.filter((_, i) => i !== index),
                          );
                          setQuestionErrorMap({});
                        }}
                      >
                        <Icon name="close" width="16" height="16" />
                      </button>
                    </li>
                  );
                })}
              </ol>
              {questions.length < 3 && (
                <button
                  type="button"
                  className="pf-add-question"
                  onClick={() => {
                    changeQuestions([...questions, ""]);
                    requestAnimationFrame(() =>
                      formRef.current
                        ?.querySelector<HTMLElement>(
                          `[name="question-${questions.length}"]`,
                        )
                        ?.focus(),
                    );
                  }}
                >
                  <Icon name="plus" width="18" height="18" /> Thêm câu hỏi{" "}
                  <small>(tối đa 3)</small>
                </button>
              )}
              <div className="pf-examples">
                <div className="pf-example good">
                  <strong>
                    <Icon name="check" width="16" height="16" /> Câu hỏi tốt
                  </strong>
                  <p>
                    Chi tiết chỉ chủ nhân biết, không thấy được trong ảnh hay mô
                    tả.
                  </p>
                  <p className="pf-example-quote">
                    “Trong ví có những thẻ gì?”
                    <br />
                    “Ốp lưng dán sticker hình gì?”
                  </p>
                </div>
                <div className="pf-example bad">
                  <strong>
                    <Icon name="close" width="16" height="16" /> Nên tránh
                  </strong>
                  <p>Thông tin ai cũng thấy hoặc đoán được.</p>
                  <p className="pf-example-quote">
                    “Ví màu gì?”
                    <br />
                    “Đồ bị mất ở đâu?”
                  </p>
                </div>
              </div>
            </fieldset>
          )}

          {/* Last step: review */}
          {wizard && stepKey === "review" && (
            <section className="pf-step" aria-label="Xem trước tin đăng">
              {heading("review", "Kiểm tra lần cuối")}
              <p className="pf-lead">
                Đây là cách tin của bạn hiển thị. Bấm “Sửa” ở từng phần nếu cần
                thay đổi.
              </p>
              <article className="pf-review-card">
                <span className="pf-review-image">
                  <ItemImage
                    src={previewImages[0]?.src}
                    title={fields.title || "Ảnh bìa"}
                    category={categoryName}
                  />
                </span>
                <div>
                  <div className="pf-review-chips">
                    <StatusBadge status={fields.type} group="itemTypeShort" />
                    <StatusBadge
                      status={original?.status ?? "OPEN"}
                      group="item"
                    />
                  </div>
                  <h3>{fields.title.trim()}</h3>
                  <p className="pf-review-description">
                    {fields.description.trim()}
                  </p>
                  <ul className="pf-review-meta">
                    <li>
                      <Icon name="pin" width="16" height="16" />
                      {locationName || "Chưa rõ địa điểm"}
                    </li>
                    <li>
                      <Icon name="calendar" width="16" height="16" />
                      {dateText}
                    </li>
                    {categoryName && (
                      <li>
                        <Icon name="grid" width="16" height="16" />
                        {categoryName}
                      </li>
                    )}
                    <li>
                      <Icon name="image" width="16" height="16" />
                      {photoCount} ảnh
                    </li>
                  </ul>
                </div>
              </article>
              <section
                className="pf-review-block"
                aria-label="Thông tin đồ vật"
              >
                <header>
                  <h3>
                    <Icon name="list" width="18" height="18" /> Thông tin đồ vật
                  </h3>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => goTo("info")}
                  >
                    Sửa<span className="sr-only"> thông tin đồ vật</span>
                  </button>
                </header>
                <dl className="pf-review-facts">
                  <div>
                    <dt>Màu sắc</dt>
                    <dd>{fields.color.trim() || "Không ghi"}</dd>
                  </div>
                  <div>
                    <dt>Danh mục</dt>
                    <dd>{categoryName || "—"}</dd>
                  </div>
                  <div>
                    <dt>Địa điểm</dt>
                    <dd>{locationName || "—"}</dd>
                  </div>
                  <div>
                    <dt>{found ? "Ngày nhặt được" : "Ngày bị mất"}</dt>
                    <dd>{dateText || "—"}</dd>
                  </div>
                </dl>
              </section>
              {found && (
                <section
                  className="pf-review-block"
                  aria-label="Câu hỏi xác minh"
                >
                  <header>
                    <h3>
                      <Icon name="shield" width="18" height="18" /> Câu hỏi xác
                      minh · {asked.length} câu
                    </h3>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => goTo("questions")}
                    >
                      Sửa<span className="sr-only"> câu hỏi xác minh</span>
                    </button>
                  </header>
                  <ol className="pf-review-questions">
                    {asked.map((question, index) => (
                      <li key={index}>{question}</li>
                    ))}
                  </ol>
                </section>
              )}
            </section>
          )}

          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          {pendingDeletion !== null && (
            <div className="notice" role="alert">
              Chưa xác định kết quả xóa. Các thao tác ghi ảnh tạm dừng cho đến
              khi đối chiếu được với máy chủ.{" "}
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void verifyDeletion()}
              >
                Thử đồng bộ lại ảnh
              </Button>
            </div>
          )}
          {uncertain && (
            <div className="notice" role="alert">
              Chưa xác định kết quả lưu. Hãy kiểm tra dữ liệu trước khi gửi lại.{" "}
              {saved ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void verifyImages()}
                >
                  Kiểm tra lại ảnh đã lưu
                </Button>
              ) : (
                <Link to="/bai-dang-cua-toi">Kiểm tra Đồ của tôi →</Link>
              )}
            </div>
          )}
          <div className="pf-actions">
            {wizard && current > 1 && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setStep(current - 1);
                }}
              >
                <Icon name="arrowLeft" width="18" height="18" /> Quay lại
              </Button>
            )}
            {!wizard && saved && (
              <Link className="button secondary" to={`/do-vat/${saved.id}`}>
                Xem bài đã tạo
              </Link>
            )}
            <span className="pf-spacer" />
            {!original && !created && draftSavedAt !== null && (
              <span className="pf-draft" role="status">
                <Icon name="check" width="16" height="16" /> Đã lưu nháp lúc{" "}
                {clock(draftSavedAt)}
              </span>
            )}
            <Button
              className="pf-next"
              disabled={
                busy ||
                uncertain ||
                pendingDeletion !== null ||
                (!created && stepKey !== "type" && lookupsMissing)
              }
            >
              {busy
                ? "Đang lưu…"
                : created
                  ? pendingCount
                    ? "Tải ảnh cho bài đã tạo"
                    : "Xem bài đã tạo"
                  : stepKey === "review"
                    ? original
                      ? "Lưu thay đổi"
                      : "Đăng tin"
                    : "Tiếp tục"}
              {!busy && <Icon name="arrow" width="18" height="18" />}
            </Button>
          </div>
        </form>
        <aside className="pf-side" aria-label="Xem nhanh và mẹo">
          {stepKey !== "review" ? (
            <>
              <section className="pf-side-card pf-preview">
                <h2>
                  <Icon name="eye" width="16" height="16" /> Xem nhanh trên
                  trang Khám phá
                </h2>
                <div className="pf-preview-card">
                  <div className="pf-preview-image">
                    <ItemImage
                      src={previewImages[0]?.src}
                      title={fields.title.trim() || "Ảnh bìa"}
                      category={categoryName}
                    />
                    <StatusBadge status={fields.type} group="itemTypeShort" />
                  </div>
                  <div className="pf-preview-body">
                    <small>
                      {categoryName || "Danh mục"} · {dateText || "dd/mm/yyyy"}
                    </small>
                    <strong>{fields.title.trim() || "Tiêu đề bài đăng"}</strong>
                    <span className="pf-preview-place">
                      <Icon name="pin" width="14" height="14" />{" "}
                      {locationName || "Địa điểm"}
                    </span>
                    <span className="badge status-open">Đang mở</span>
                  </div>
                </div>
              </section>
              <section className="pf-side-card pf-tips">
                <h2>
                  <Icon
                    name={stepKey === "questions" ? "lock" : "sparkle"}
                    width="18"
                    height="18"
                  />{" "}
                  {tips[stepKey][0]}
                </h2>
                {stepKey === "questions" ? (
                  <p className="pf-who">
                    <Icon name="lock" width="16" height="16" />
                    <span>
                      <strong>Chỉ bạn và quản trị viên</strong> thấy câu trả lời
                    </span>
                  </p>
                ) : (
                  <ul>
                    {tips[stepKey][1].map((tip) => (
                      <li key={tip}>
                        <Icon name="check" width="16" height="16" />
                        {tip}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : (
            <section className="pf-side-card pf-tips">
              <h2>
                <Icon name="bell" width="18" height="18" /> Sau khi đăng
              </h2>
              <ul>
                <li>
                  <Icon name="check" width="16" height="16" />
                  {found
                    ? "AI tự so khớp với các tin Bị mất và báo cho chủ nhân"
                    : "AI tự so khớp với các tin Nhặt được và báo cho bạn"}
                </li>
                <li>
                  <Icon name="check" width="16" height="16" />
                  {found
                    ? "Bạn nhận thông báo khi có người gửi yêu cầu"
                    : "Bạn nhận thông báo khi có người báo nhặt được"}
                </li>
                <li>
                  <Icon name="check" width="16" height="16" />
                  Bạn có thể sửa hoặc đóng tin bất cứ lúc nào
                </li>
              </ul>
            </section>
          )}
        </aside>
      </div>
      {deleting !== null && (
        <ConfirmDialog
          title="Xóa ảnh này?"
          close={() => setDeleting(null)}
          confirm={() => void removeImage()}
          busy={busy}
        >
          Ảnh sẽ được xóa khỏi bài đăng. Bạn có thể thêm ảnh khác khi bài còn
          mở.
        </ConfirmDialog>
      )}
    </section>
  );
}
