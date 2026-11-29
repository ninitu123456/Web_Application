const MINUTE = 60_000;
const DAY = 86_400_000;
const zone = "Asia/Ho_Chi_Minh";
const dayKey = (date: Date) =>
  date.toLocaleDateString("en-CA", { timeZone: zone });

/** "vừa xong", "5 phút trước", "3 giờ trước", "2 ngày trước", then dd/mm/yyyy. */
export function timeAgo(value: string, now = Date.now()) {
  const diff = now - new Date(value).getTime();
  const minutes = Math.max(0, Math.round(diff / MINUTE));
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} giờ trước`;
  const days = Math.floor(diff / DAY);
  if (days < 7) return `${days} ngày trước`;
  return new Date(value).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: zone,
  });
}

/** Day heading for grouped lists: "Hôm nay", "Hôm qua" or dd/mm/yyyy. */
export function dayLabel(value: string, now = Date.now()) {
  const date = new Date(value);
  if (dayKey(date) === dayKey(new Date(now))) return "Hôm nay";
  if (dayKey(date) === dayKey(new Date(now - DAY))) return "Hôm qua";
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: zone,
  });
}

/** Short stamp for a list row: minutes or hours today, the clock time otherwise. */
export function rowTime(value: string, now = Date.now()) {
  const date = new Date(value);
  if (dayKey(date) === dayKey(new Date(now))) {
    const minutes = Math.max(0, Math.round((now - date.getTime()) / MINUTE));
    if (minutes < 1) return "Vừa xong";
    if (minutes < 60) return `${minutes} phút`;
    return `${Math.round(minutes / 60)} giờ`;
  }
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
  });
}

/** "17:40 hôm nay" for today, "10:39 · 29/11/2026" otherwise (campus time). */
export function sentStamp(value: string, now = Date.now()) {
  const date = new Date(value);
  const clock = date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
  });
  if (dayKey(date) === dayKey(new Date(now))) return `${clock} hôm nay`;
  return `${clock} · ${date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: zone,
  })}`;
}
