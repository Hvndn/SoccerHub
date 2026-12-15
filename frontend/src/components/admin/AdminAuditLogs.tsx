"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ScrollText, RefreshCw, ShieldCheck, Search, Filter, Cloud, Archive, Loader2 } from "lucide-react";
import AdminTable, { type AdminColumn } from "./AdminTable";
import { SectionCard } from "./AdminUI";
import { apiRequest } from "@/lib/api";
import CustomSelect from "@/components/CustomSelect";

interface AuditRow {
  id: number;
  adminEmail: string;
  adminName?: string;
  actionGroup: string;
  action: string;
  target?: string;
  detail?: string;
  createdAt: string;
}

interface ArchiveRecord {
  id: number;
  fileName: string;
  recordCount: number;
  sizeBytes: number;
  storageProvider: string;
  cloudUrl?: string | null;
  archivedAt: string;
}

interface ArchiveStatus {
  pendingOlderThan30Days: number;
  cloudConfigured: boolean;
  bucket: string;
  records: ArchiveRecord[];
}

/** Nhãn tiếng Việt cho từng hành động quản trị */
const ACTION_LABEL: Record<string, string> = {
  LOCK_USER: "Khóa tài khoản",
  UNLOCK_USER: "Mở khóa tài khoản",
  CHANGE_ROLE: "Đổi vai trò",
  DELETE_USER: "Xóa tài khoản",
  DELETE_POST: "Gỡ tin chợ kèo",
  BROADCAST: "Gửi thông báo",
  DELETE_NOTIFICATION: "Xóa thông báo",
  DELETE_TOURNAMENT: "Xóa giải đấu",
  SET_TOURNAMENT_STATUS: "Đổi trạng thái giải",
  CLEAN_ORPHANS: "Dọn dữ liệu rác",
  DELETE_CHAT_MESSAGE: "Xóa tin nhắn",
  ADMIN_CANCEL_BOOKING: "Trọng tài huỷ & hoàn cọc",
  VERIFY_PITCH: "Xác thực tọa độ sân",
  ARCHIVE_LOGS: "Lưu trữ log > 30 ngày lên Cloud",
};

const GROUP_LABEL: Record<string, string> = {
  USER: "Người Dùng",
  TOURNAMENT: "Giải Đấu",
  PITCH: "Sân Bóng",
  BOOKING: "Đặt Sân",
  CHAT: "Phòng Chat",
  MATCHMAKING: "Chợ Kèo",
  NOTIFICATION: "Thông Báo",
  SYSTEM: "Hệ Thống",
};

const GROUPS = [
  { value: "", label: "Tất Cả Nhóm" },
  { value: "USER", label: "Người Dùng" },
  { value: "BOOKING", label: "Đặt Sân & Cọc" },
  { value: "PITCH", label: "Cụm Sân Bóng" },
  { value: "TOURNAMENT", label: "Giải Đấu" },
  { value: "MATCHMAKING", label: "Chợ Kèo" },
  { value: "CHAT", label: "Phòng Chat" },
  { value: "NOTIFICATION", label: "Thông Báo" },
  { value: "SYSTEM", label: "Hệ Thống" },
];

function fmtDate(iso?: string) {
  if (!iso) return "—";
  const s = String(iso).replace("T", " ");
  return s.slice(0, 19);
}

export default function AdminAuditLogs({
  notify,
}: {
  notify: (type: "ok" | "err", text: string) => void;
}) {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState("");
  const [archiveInfo, setArchiveInfo] = useState<ArchiveStatus | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [showArchiveHistory, setShowArchiveHistory] = useState(false);

  const loadArchives = useCallback(async () => {
    try {
      const res = await apiRequest<ArchiveStatus>("/api/v1/admin/audit-logs/archives");
      setArchiveInfo(res);
    } catch {
      // Bỏ qua nếu backend chưa bật endpoint
    }
  }, []);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const url = group
        ? `/api/v1/admin/audit-logs?group=${encodeURIComponent(group)}&limit=200`
        : `/api/v1/admin/audit-logs?limit=200`;
      const data = await apiRequest<AuditRow[]>(url);
      setRows(Array.isArray(data) ? data : []);
    } catch (err: any) {
      notify("err", err?.message || "Không tải được nhật ký quản trị.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [group, notify]);

  const handleArchiveNow = async () => {
    setArchiving(true);
    try {
      const res = await apiRequest<{ archived: boolean; message?: string; record?: ArchiveRecord }>(
        "/api/v1/admin/audit-logs/archive-now",
        { method: "POST" }
      );
      if (res.archived && res.record) {
        notify(
          "ok",
          `Đã nén ${res.record.recordCount} log quá 30 ngày (${res.record.fileName}) lên ${res.record.storageProvider}.`
        );
      } else {
        notify("ok", res.message || "Chưa có log nào quá 30 ngày.");
      }
      await Promise.all([load(), loadArchives()]);
    } catch (err: any) {
      notify("err", err?.message || "Không thể đẩy log lên Cloud.");
    } finally {
      setArchiving(false);
    }
  };

  useEffect(() => {
    load();
    loadArchives();
  }, [load, loadArchives]);

  const columns: AdminColumn<AuditRow>[] = [
    {
      key: "id",
      header: "Mã",
      sortable: true,
      sortValue: (r) => r.id,
      render: (r) => <span className="font-mono font-bold text-slate-500">#{r.id}</span>,
    },
    {
      key: "actionGroup",
      header: "Phân hệ",
      sortable: true,
      sortValue: (r) => r.actionGroup,
      render: (r) => (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[13px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
          {GROUP_LABEL[r.actionGroup] ?? r.actionGroup}
        </span>
      ),
    },
    {
      key: "action",
      header: "Hành động",
      sortable: true,
      sortValue: (r) => r.action,
      render: (r) => (
        <span className="font-bold text-slate-900 text-[13px]">
          {ACTION_LABEL[r.action] ?? r.action}
        </span>
      ),
    },
    {
      key: "admin",
      header: "Quản trị viên",
      sortable: true,
      sortValue: (r) => r.adminEmail ?? "",
      render: (r) => (
        <div className="max-w-[190px]">
          <p className="font-bold text-slate-900 truncate text-[13px]">
            {r.adminName || r.adminEmail || "—"}
          </p>
          <p className="text-[12px] font-mono text-slate-500 truncate">{r.adminEmail}</p>
        </div>
      ),
    },
    {
      key: "detail",
      header: "Chi tiết thao tác",
      render: (r) => (
        <p className="text-[13px] text-slate-700 max-w-[420px] break-words leading-relaxed">
          {r.detail || "—"}
        </p>
      ),
    },
    {
      key: "createdAt",
      header: "Thời gian",
      sortable: true,
      sortValue: (r) => r.createdAt ?? "",
      render: (r) => (
        <span className="text-[12px] font-mono text-slate-500 whitespace-nowrap">
          {fmtDate(r.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <SectionCard>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
            <ScrollText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900 text-base">Nhật Ký Kiểm Toán Thao Tác</h2>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Truy vết minh bạch mọi hành vi của Quản trị viên: ai đã làm gì, lên đối tượng nào, vào lúc nào.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <CustomSelect
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            aria-label="Lọc theo nhóm thao tác"
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-[13px] font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-slate-400 cursor-pointer shadow-2xs"
          >
            {GROUPS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </CustomSelect>
          <button
            type="button"
            onClick={load}
            className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[13px] font-bold text-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs active:scale-95"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Tải Lại</span>
          </button>
        </div>
      </div>

      {archiveInfo && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <Cloud className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${archiveInfo.cloudConfigured ? "text-emerald-600" : "text-slate-500"}`} />
              <div className="text-[13px] text-slate-700 leading-snug">
                <span className="font-bold text-slate-900">Tự động lưu trữ log &gt; 30 ngày: </span>
                <span>
                  {archiveInfo.cloudConfigured
                    ? `Đã kết nối Supabase Storage (${archiveInfo.bucket})`
                    : "Đang lưu dự phòng cục bộ (chưa gắn SUPABASE_URL / SUPABASE_SERVICE_KEY)"}
                </span>
                <span className="ml-2 font-mono font-semibold text-[#0369a1]">
                  · Chờ dọn: {archiveInfo.pendingOlderThan30Days} dòng
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {archiveInfo.records.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchiveHistory((v) => !v)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[13px] font-semibold text-slate-700 cursor-pointer"
                >
                  {showArchiveHistory ? "Ẩn lịch sử" : `Lịch sử (${archiveInfo.records.length})`}
                </button>
              )}
              <button
                type="button"
                onClick={handleArchiveNow}
                disabled={archiving}
                className="px-3 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {archiving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                <span>Đẩy Log &gt; 30 ngày lên Cloud</span>
              </button>
            </div>
          </div>

          {showArchiveHistory && archiveInfo.records.length > 0 && (
            <div className="pt-2 border-t border-slate-200 space-y-1.5 max-h-44 overflow-y-auto">
              {archiveInfo.records.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[13px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold text-slate-800 truncate">{rec.fileName}</span>
                    <span className="text-slate-500">({rec.recordCount} dòng · {Math.max(1, Math.round(rec.sizeBytes / 1024))} KB)</span>
                  </div>
                  <div className="flex items-center gap-2 text-[13px] text-slate-600">
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">{rec.storageProvider}</span>
                    <span className="font-mono text-slate-500">{fmtDate(rec.archivedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <AdminTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        loading={loading}
        searchPlaceholder="Tìm theo quản trị, hành động, đối tượng, chi tiết…"
        searchFilter={(r, q) =>
          [r.adminName, r.adminEmail, r.action, r.target, r.detail, r.actionGroup]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q)
        }
        emptyTitle="Chưa có thao tác quản trị nào được ghi nhận."
      />
    </SectionCard>
  );
}
