/** Short, locale-aware timestamp used by order and trade lists. */
export function formatDateTimeShort(value: string): string {
  return new Date(value).toLocaleString("en-PK", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
