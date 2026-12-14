import { apiRequest } from "./api";

/* =========================================================
 * CLB bóng đá — người dùng đại diện CLB quản lý CLB + thành viên.
 * Vai trò đại diện gắn bằng cờ isClubRep trong hồ sơ (giữ nguyên role PLAYER/OWNER).
 * ========================================================= */

export interface ClubMemberRow {
  id?: number;
  email?: string;
  name?: string | null;
  phone?: string | null;
  position?: string | null;
  jerseyNumber?: number | null;
  joinNote?: string | null;
  status?: "APPROVED" | "PENDING" | "REJECTED" | string;
  isRepresentative: boolean;
  joinedAt?: string | null;
}

export interface ClubGalleryItem {
  url: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface Club {
  id: number;
  name: string;
  slug: string;
  inviteCode?: string | null;
  description?: string | null;
  area?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  galleryUrls?: string[];
  galleryItems?: ClubGalleryItem[];
  ownerEmail?: string;
  ownerName?: string | null;
  maxMembers?: number;
  memberCount: number;
  memberList?: ClubMemberRow[];
  pendingMembers?: ClubMemberRow[];
  /** true nếu người đang xem là đại diện CLB này. */
  canManage: boolean;
  createdAt?: string | null;
}

/** Các CLB tôi đại diện + CLB tôi là thành viên. */
export async function fetchMyClubs(): Promise<Club[]> {
  const data = await apiRequest<Club[]>("/api/v1/clubs/mine");
  return Array.isArray(data) ? data : [];
}

/** Chi tiết 1 CLB. */
export async function fetchClub(clubId: number): Promise<Club> {
  return apiRequest<Club>(`/api/v1/clubs/${clubId}`);
}

/** Tạo CLB mới — người tạo tự động là đại diện. */
export async function createClub(payload: {
  name: string;
  description?: string;
  area?: string;
  phone?: string;
  logoUrl?: string;
  maxMembers?: number;
}): Promise<{ message: string; club: Club }> {
  return apiRequest<{ message: string; club: Club }>("/api/v1/clubs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Sửa thông tin CLB (chỉ đại diện). */
export async function updateClub(
  clubId: number,
  payload: Partial<{
    name: string;
    description: string;
    area: string;
    phone: string;
    logoUrl: string;
    coverUrl: string;
    galleryUrls: string[];
    galleryItems: ClubGalleryItem[];
    maxMembers: number;
  }>
): Promise<{ message: string; club: Club }> {
  return apiRequest<{ message: string; club: Club }>(`/api/v1/clubs/${clubId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

/** Xóa CLB (chỉ đại diện). */
export async function deleteClub(clubId: number): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/api/v1/clubs/${clubId}`, { method: "DELETE" });
}

/** Thêm thành viên bằng email (chỉ đại diện). */
export async function addClubMember(
  clubId: number,
  email: string
): Promise<{ message: string; club: Club }> {
  return apiRequest<{ message: string; club: Club }>(`/api/v1/clubs/${clubId}/members`, {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/** Gỡ thành viên (chỉ đại diện). */
export async function removeClubMember(
  clubId: number,
  email: string
): Promise<{ message: string; club: Club }> {
  return apiRequest<{ message: string; club: Club }>(
    `/api/v1/clubs/${clubId}/members/${encodeURIComponent(email)}`,
    { method: "DELETE" }
  );
}

/** Bổ nhiệm / thu hồi vai trò đại diện (chỉ đại diện). */
export async function setClubRepresentative(
  clubId: number,
  email: string,
  isRepresentative: boolean
): Promise<{ message: string; club: Club }> {
  return apiRequest<{ message: string; club: Club }>(
    `/api/v1/clubs/${clubId}/members/${encodeURIComponent(email)}/representative`,
    { method: "PATCH", body: JSON.stringify({ isRepresentative }) }
  );
}

/** Gửi yêu cầu gia nhập CLB bằng mã CLB hoặc ID CLB (chờ đại diện duyệt). */
export async function joinClubByCode(payload: {
  clubId?: number;
  inviteCode?: string;
  position?: string;
  jerseyNumber?: number;
  note?: string;
}): Promise<{ message: string; clubName?: string }> {
  return apiRequest<{ message: string; clubName?: string }>("/api/v1/clubs/join-by-code", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Duyệt yêu cầu gia nhập CLB (chỉ đại diện). */
export async function approveClubMember(
  clubId: number,
  memberEmail: string
): Promise<{ message: string; club: Club }> {
  return apiRequest<{ message: string; club: Club }>(`/api/v1/clubs/${clubId}/members/approve`, {
    method: "POST",
    body: JSON.stringify({ memberEmail }),
  });
}

/** Từ chối yêu cầu gia nhập CLB (chỉ đại diện). */
export async function rejectClubMember(
  clubId: number,
  memberEmail: string
): Promise<{ message: string; club: Club }> {
  return apiRequest<{ message: string; club: Club }>(`/api/v1/clubs/${clubId}/members/reject`, {
    method: "POST",
    body: JSON.stringify({ memberEmail }),
  });
}

/** Tạo lại mã mời CLB (chỉ đại diện). */
export async function regenerateClubCode(
  clubId: number
): Promise<{ message: string; club: Club }> {
  return apiRequest<{ message: string; club: Club }>(`/api/v1/clubs/${clubId}/regenerate-code`, {
    method: "POST",
  });
}

/** Tìm kiếm và khám phá các CLB công khai trên hệ thống. */
export async function discoverPublicClubs(query: string = ""): Promise<Club[]> {
  const qs = query.trim() ? `?query=${encodeURIComponent(query.trim())}` : "";
  const data = await apiRequest<Club[]>(`/api/v1/clubs/discover${qs}`);
  return Array.isArray(data) ? data : [];
}
