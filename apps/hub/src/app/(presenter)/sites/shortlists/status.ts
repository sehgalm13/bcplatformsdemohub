import type { ShortlistStatus } from "@/lib/site-intel-model";

export const STATUS_CLASS: Record<ShortlistStatus, string> = {
  candidate: "status",
  contacted: "status status-in_progress",
  interested: "status status-done",
  declined: "status status-declined",
};
