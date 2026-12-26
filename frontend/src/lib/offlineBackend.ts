/**
 * Offline Fallback Engine (In-Browser Stateful Store)
 *
 * Khi máy chủ cloud (Railway) đang khởi động lạnh (cold-start), bảo trì hoặc
 * mất kết nối, module này tự động trả về dữ liệu Đà Nẵng chuẩn xác (đồng bộ 100%
 * với DataInitializer.java của backend-core) và lưu trữ các thao tác thêm/sửa/xóa
 * ngay trong localStorage để trải nghiệm người dùng trên Vercel luôn mượt mà,
 * không bao giờ hiện bảng lỗi hay kẹt vòng xoay.
 */

const STORAGE_KEY = 'turfzone_offline_store_v1';

export interface OfflineStore {
  users: any[];
  pitches: any[];
  bookings: any[];
  waitlists: any[];
  attendances: Record<string, any[]>;
  tournaments: any[];
  matchmakingPosts: any[];
  reviews: any[];
  chatMessages: any[];
  chatGroups: any[];
  clubs: any[];
  canteenItems: any[];
  notifications: any[];
}

function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function buildDefaultStore(): OfflineStore {
  const today = todayIso(0);
  const tomorrow = todayIso(1);
  const yesterday = todayIso(-1);

  const users = [
    {
      id: 1,
      fullName: 'Quản Trị Hệ Thống',
      email: 'admin@Turfzone.vn',
      phone: '0900000001',
      role: 'ADMIN',
      area: 'Đà Nẵng',
      level: 'Quản trị viên',
      eloRating: 1500,
      enabled: true,
      profileCompleted: true,
    },
    {
      id: 2,
      fullName: 'Trần Thị Chủ Sân',
      email: 'owner@Turfzone.vn',
      phone: '0987654321',
      role: 'OWNER',
      area: 'Quận Hải Châu, Đà Nẵng',
      level: 'Chủ cụm sân',
      position: 'Chủ Cụm Sân',
      eloRating: 1350,
      enabled: true,
      profileCompleted: true,
    },
    {
      id: 3,
      fullName: 'Nguyễn Văn Cầu Thủ',
      email: 'player@Turfzone.vn',
      phone: '0912345678',
      role: 'PLAYER',
      area: 'Quận Hải Châu, Đà Nẵng',
      level: 'Phong trào',
      position: 'Tiền Vệ (CM)',
      favoriteSport: 'Bóng Đá Sân 7',
      dominantFoot: 'Chân phải',
      jerseyNumber: '10',
      height: '174',
      weight: '68',
      preferredTime: '18:00 - 20:00',
      currentClub: 'FC Đà Nẵng Warriors',
      eloRating: 1320,
      isClubRep: true,
      enabled: true,
      profileCompleted: true,
    },
    {
      id: 4,
      fullName: 'Lê Văn Ban Tổ Chức',
      email: 'organizer@Turfzone.vn',
      phone: '0909876543',
      role: 'ORGANIZER',
      area: 'Quận Cẩm Lệ, Đà Nẵng',
      level: 'Trưởng BTC giải',
      position: 'Ban Tổ Chức Giải Đấu',
      eloRating: 1400,
      enabled: true,
      profileCompleted: true,
    },
    {
      id: 5,
      fullName: 'Ban Tổ Chức Giải Sân 7 Đà Nẵng',
      email: 'btc.danang@turfzone.vn',
      phone: '0905123456',
      role: 'ORGANIZER',
      area: 'Quận Hải Châu, Đà Nẵng',
      level: 'Ban Tổ Chức Giải Đấu',
      eloRating: 1420,
      enabled: true,
      profileCompleted: true,
    },
    ...[
      ['Nguyễn Minh Tuấn', 'Tiền Đạo (ST)', 'Quận Hải Châu, Đà Nẵng', 1380, 'FC Sông Hàn'],
      ['Trần Văn Hùng', 'Tiền Vệ (CM)', 'Quận Thanh Khê, Đà Nẵng', 1410, 'Thanh Khê Young'],
      ['Lê Quang Vinh', 'Hậu Vệ (CB)', 'Quận Sơn Trà, Đà Nẵng', 1290, 'Sơn Trà FC'],
      ['Phạm Đức Anh', 'Thủ Môn (GK)', 'Quận Cẩm Lệ, Đà Nẵng', 1340, 'Cẩm Lệ Warriors'],
      ['Võ Hoàng Nam', 'Tiền Đạo (ST)', 'Quận Liên Chiểu, Đà Nẵng', 1460, 'Liên Chiểu Stars'],
      ['Đặng Quốc Bảo', 'Tiền Vệ (CM)', 'Quận Ngũ Hành Sơn, Đà Nẵng', 1310, 'Ngũ Hành Sơn FC'],
      ['Bùi Tiến Đạt', 'Hậu Vệ (CB)', 'Quận Hải Châu, Đà Nẵng', 1250, 'FC Cầu Rồng'],
      ['Huỳnh Tấn Phát', 'Tiền Vệ (CM)', 'Quận Sơn Trà, Đà Nẵng', 1390, 'FC Mỹ Khê'],
      ['Phan Nhật Minh', 'Tiền Đạo (ST)', 'Quận Hải Châu, Đà Nẵng', 1520, 'Hải Châu United'],
      ['Trương Công Vinh', 'Tiền Vệ (CM)', 'Quận Cẩm Lệ, Đà Nẵng', 1430, 'FC Hòa Xuân'],
      ['Hồ Tuấn Tài', 'Tiền Đạo (ST)', 'Huyện Hòa Vang, Đà Nẵng', 1270, 'Hòa Vang Athletic'],
      ['Đỗ Hùng Dũng', 'Tiền Vệ (CM)', 'Quận Hải Châu, Đà Nẵng', 1580, 'FC Tiên Sơn'],
      ['Ngô Hoàng Thịnh', 'Hậu Vệ (CB)', 'Quận Thanh Khê, Đà Nẵng', 1360, 'Thanh Khê Young'],
      ['Vũ Văn Thanh', 'Hậu Vệ (CB)', 'Quận Sơn Trà, Đà Nẵng', 1440, 'Sơn Trà FC'],
      ['Nguyễn Quang Hải', 'Tiền Vệ (CM)', 'Quận Hải Châu, Đà Nẵng', 1620, 'FC Sông Hàn'],
    ].map(([fullName, position, area, eloRating, currentClub], idx) => ({
      id: 100 + idx,
      fullName: String(fullName),
      email: `cauthu${idx + 1}@turfzone.vn`,
      phone: `09051001${String(idx).padStart(2, '0')}`,
      role: 'PLAYER' as const,
      area: String(area),
      level: Number(eloRating) >= 1400 ? 'Hạng Vàng' : 'Phong trào',
      position: String(position),
      favoriteSport: 'Bóng Đá Sân 7',
      dominantFoot: idx % 3 === 0 ? 'Trái' : 'Phải',
      jerseyNumber: String(2 + idx),
      eloRating: Number(eloRating),
      currentClub: String(currentClub),
      enabled: true,
      profileCompleted: true,
    })),
  ];

  const pitches = [
    {
      id: 1,
      name: 'Cụm Sân Bóng Đá Đại Nắng',
      address: '12 Phan Đăng Lưu, P. Hòa Cường Nam, Quận Hải Châu',
      area: 'Quận Hải Châu, Đà Nẵng',
      phone: '0908123456',
      ownerId: 2,
      ownerName: 'Trần Thị Chủ Sân',
      bankCode: '970436',
      bankAccount: '190020262026',
      accountName: 'SAN DAI NANG',
      latitude: 16.035,
      longitude: 108.218,
      avgPricePerHour: 280000,
      peakPricePerHour: 360000,
      rating: 4.8,
      reviewsCount: 42,
      openTime: '14:00',
      closeTime: '23:00',
      slotDurationMinutes: 90,
      pitchTypes: ['SAN_5', 'SAN_7'],
      amenities: ['Giữ xe', 'Wifi', 'Nước uống', 'Áo bib', 'Đèn LED'],
      imageUrl: 'https://images.unsplash.com/photo-1459865264687-595d652de67e?auto=format&fit=crop&w=1200&q=80',
      description: 'Cụm 3 sân 5 và 2 sân 7 cỏ nhân tạo có mái che, phù hợp giao lưu và tổ chức giải phủi.',
    },
    {
      id: 2,
      name: 'Sân Mini Hải Châu Arena',
      address: '45 Phan Đăng Lưu, P. Hòa Cường Bắc, Quận Hải Châu',
      area: 'Quận Hải Châu, Đà Nẵng',
      phone: '0912345678',
      ownerId: 2,
      ownerName: 'Trần Thị Chủ Sân',
      bankCode: '970436',
      bankAccount: '190020262027',
      accountName: 'ARENA HAI CHAU',
      latitude: 16.039,
      longitude: 108.214,
      avgPricePerHour: 240000,
      peakPricePerHour: 300000,
      rating: 4.6,
      reviewsCount: 28,
      openTime: '06:00',
      closeTime: '22:30',
      slotDurationMinutes: 90,
      pitchTypes: ['SAN_5', 'SAN_7'],
      amenities: ['Giữ xe', 'Nước uống', 'Căn tin'],
      imageUrl: 'https://images.unsplash.com/photo-1517927033932-b3d18e61fb3a?auto=format&fit=crop&w=1200&q=80',
      description: 'Sân 5 và sân 7 mặt cỏ mới, thích hợp đá tối và dưỡng sinh sau giờ làm.',
    },
    {
      id: 3,
      name: 'Cụm Sân Tuyên Sơn Sport',
      address: 'Khu Liên Hợp Thể Thao Tuyên Sơn, Quận Hải Châu',
      area: 'Quận Hải Châu, Đà Nẵng',
      phone: '0933888999',
      ownerId: 2,
      ownerName: 'Trần Thị Chủ Sân',
      bankCode: '970436',
      bankAccount: '190020262028',
      accountName: 'DA NANG SPORT',
      latitude: 16.032,
      longitude: 108.225,
      avgPricePerHour: 320000,
      peakPricePerHour: 420000,
      rating: 4.9,
      reviewsCount: 64,
      openTime: '15:00',
      closeTime: '23:30',
      slotDurationMinutes: 90,
      pitchTypes: ['SAN_7', 'SAN_11'],
      amenities: ['Giữ xe', 'Wifi', 'Nước uống', 'Áo bib', 'Đèn LED', 'Phòng thay đồ'],
      imageUrl: '/images/pitch-11.jpg',
      description: 'Cụm sân 7 FIFA và 1 sân 11 chuẩn thi đấu, có khán đài nhỏ, đăng cai giải phủi.',
    },
    {
      id: 4,
      name: 'Sân Bóng Hải Châu Center',
      address: '88 Nguyễn Văn Linh, Quận Hải Châu',
      area: 'Quận Hải Châu, Đà Nẵng',
      phone: '0905111222',
      ownerName: 'Hải Châu Center',
      bankCode: '970436',
      bankAccount: '190020262029',
      accountName: 'HAI CHAU CENTER',
      latitude: 16.054,
      longitude: 108.202,
      avgPricePerHour: 220000,
      peakPricePerHour: 280000,
      rating: 4.6,
      reviewsCount: 31,
      openTime: '06:00',
      closeTime: '22:00',
      slotDurationMinutes: 90,
      pitchTypes: ['SAN_5', 'SAN_7'],
      amenities: ['Giữ xe', 'Nước uống', 'Đèn LED'],
      imageUrl: 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=1200&q=80',
      description: 'Sân trung tâm Đà Nẵng, vị trí đắc địa, khung giờ vàng thường kín nên đặt sớm.',
    },
    {
      id: 5,
      name: 'Sân Cẩm Lệ Futsal & Sân 5',
      address: 'Đường Nguyễn Hữu Thọ, Quận Cẩm Lệ',
      area: 'Quận Cẩm Lệ, Đà Nẵng',
      phone: '0905333444',
      ownerName: 'Cẩm Lệ Futsal',
      bankCode: '970436',
      bankAccount: '190020262030',
      accountName: 'CAM LE FUTSAL',
      latitude: 16.018,
      longitude: 108.205,
      avgPricePerHour: 200000,
      peakPricePerHour: 260000,
      rating: 4.5,
      reviewsCount: 19,
      openTime: '07:00',
      closeTime: '22:30',
      slotDurationMinutes: 90,
      pitchTypes: ['FUTSAL', 'SAN_5'],
      amenities: ['Giữ xe', 'Nước uống', 'Áo bib', 'Căn tin'],
      imageUrl: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80',
      description: 'Sân futsal trong nhà mát mẻ quanh năm, kèm 2 sân 5 ngoài trời cho giao lưu.',
    },
    {
      id: 6,
      name: 'Sân 11 Hòa Xuân Sport Complex',
      address: 'Khu Đô Thị Hòa Xuân, Quận Cẩm Lệ',
      area: 'Quận Cẩm Lệ, Đà Nẵng',
      phone: '0977888999',
      ownerName: 'Hòa Xuân Complex',
      bankCode: '970436',
      bankAccount: '190020262031',
      accountName: 'HOA XUAN COMPLEX',
      latitude: 16.005,
      longitude: 108.215,
      avgPricePerHour: 450000,
      peakPricePerHour: 600000,
      rating: 5.0,
      reviewsCount: 53,
      openTime: '06:00',
      closeTime: '22:00',
      slotDurationMinutes: 90,
      pitchTypes: ['SAN_11', 'SAN_7'],
      amenities: ['Giữ xe', 'Wifi', 'Nước uống', 'Phòng thay đồ', 'Khán đài', 'Đèn LED'],
      imageUrl: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1200&q=80',
      description: 'Sân 11 người cỏ tự nhiên chuẩn quốc gia, sân khấu tổ chức các giải doanh nghiệp.',
    },
    {
      id: 7,
      name: 'Sân Bóng Chuyên Việt Thanh Khê',
      address: '98 Tiểu La, Quận Thanh Khê',
      area: 'Quận Thanh Khê, Đà Nẵng',
      phone: '0988111222',
      ownerName: 'Chuyên Việt Sport',
      bankCode: '970436',
      bankAccount: '190020262032',
      accountName: 'CHUYEN VIET SPORT',
      latitude: 16.063,
      longitude: 108.193,
      avgPricePerHour: 280000,
      peakPricePerHour: 360000,
      rating: 4.7,
      reviewsCount: 37,
      openTime: '06:00',
      closeTime: '23:00',
      slotDurationMinutes: 90,
      pitchTypes: ['FUTSAL', 'SAN_5', 'SAN_7'],
      amenities: ['Giữ xe', 'Wifi', 'Nước uống', 'Phòng thay đồ', 'Căn tin'],
      imageUrl: 'https://images.unsplash.com/photo-1560272564-c83b66b1ad12?auto=format&fit=crop&w=1200&q=80',
      description: 'Cụm sân cỏ nhân tạo & futsal trung tâm Thanh Khê, hệ thống đèn LED chống chói hiện đại.',
    },
    {
      id: 8,
      name: 'Cụm Sân Đầm Sen Liên Chiểu',
      address: '62 Tôn Đức Thắng, Quận Liên Chiểu',
      area: 'Quận Liên Chiểu, Đà Nẵng',
      phone: '0979333444',
      ownerName: 'Đầm Sen Arena',
      bankCode: '970436',
      bankAccount: '190020262033',
      accountName: 'DAM SEN ARENA',
      latitude: 16.074,
      longitude: 108.152,
      avgPricePerHour: 220000,
      peakPricePerHour: 280000,
      rating: 4.5,
      reviewsCount: 24,
      openTime: '05:30',
      closeTime: '22:30',
      slotDurationMinutes: 90,
      pitchTypes: ['SAN_5', 'SAN_7'],
      amenities: ['Giữ xe', 'Nước uống', 'Áo bib', 'Đèn LED'],
      imageUrl: 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=1200&q=80',
      description: 'Cụm sân sinh viên & phong trào sầm uất nhất khu vực Hòa Khánh - Liên Chiểu.',
    },
    {
      id: 9,
      name: 'Sân Đà Nẵng Beachside Sơn Trà',
      address: '12 Phạm Văn Đồng, Quận Sơn Trà',
      area: 'Quận Sơn Trà, Đà Nẵng',
      phone: '0984555666',
      ownerName: 'Beachside Sport',
      bankCode: '970436',
      bankAccount: '190020262034',
      accountName: 'BEACHSIDE SPORT',
      latitude: 16.076,
      longitude: 108.228,
      avgPricePerHour: 260000,
      peakPricePerHour: 340000,
      rating: 4.7,
      reviewsCount: 29,
      openTime: '07:00',
      closeTime: '23:00',
      slotDurationMinutes: 90,
      pitchTypes: ['FUTSAL', 'SAN_7'],
      amenities: ['Giữ xe', 'Wifi', 'Nước uống', 'Phòng thay đồ'],
      imageUrl: 'https://images.unsplash.com/photo-1486286701208-1d58e9338013?auto=format&fit=crop&w=1200&q=80',
      description: 'Sân bóng ven biển Sơn Trà thoáng mát, mặt cỏ chuẩn FIFA Quality.',
    },
  ];

  const completedBracket = {
    tournamentId: 6,
    title: 'Turfzone Grandmaster Series 2026',
    drawnAt: todayIso(-20) + 'T10:00:00',
    method: 'SEED_BY_REGISTERED_AT',
    teamCount: 4,
    rounds: [
      {
        name: 'Bán kết',
        matches: [
          {
            matchId: 'R1-M1',
            teamA: { name: 'FC Đại Nắng', seed: 1, form: 'WWD', record: '2W-1D-0L', winRate: 83 },
            teamB: { name: 'FC Phù Đổng Hải Châu', seed: 4, form: 'LWL', record: '1W-0D-2L', winRate: 33 },
            scoreA: 3,
            scoreB: 2,
            status: 'DONE',
            winner: 'FC Đại Nắng',
            matchDate: todayIso(-14),
            timeSlot: '17:00 - 18:30',
            pitchName: 'Cụm Sân Bóng Đá Đại Nắng',
          },
          {
            matchId: 'R1-M2',
            teamA: { name: 'FC Thanh Khê Brothers', seed: 2, form: 'WLL', record: '1W-0D-2L', winRate: 33 },
            teamB: { name: 'FC Sơn Trà United', seed: 3, form: 'WDW', record: '2W-1D-0L', winRate: 83 },
            scoreA: 1,
            scoreB: 4,
            status: 'DONE',
            winner: 'FC Sơn Trà United',
            matchDate: todayIso(-14),
            timeSlot: '18:30 - 20:00',
            pitchName: 'Cụm Sân Bóng Đá Đại Nắng',
          },
        ],
      },
      {
        name: 'Chung kết',
        matches: [
          {
            matchId: 'R2-M1',
            teamA: { name: 'FC Đại Nắng', seed: 1, form: 'WWD', record: '2W-1D-0L', winRate: 83 },
            teamB: { name: 'FC Sơn Trà United', seed: 3, form: 'WDW', record: '2W-1D-0L', winRate: 83 },
            scoreA: 2,
            scoreB: 1,
            status: 'DONE',
            winner: 'FC Đại Nắng',
            matchDate: todayIso(-7),
            timeSlot: '18:00 - 19:30',
            pitchName: 'Cụm Sân Bóng Đá Đại Nắng',
          },
        ],
      },
    ],
  };

  const tournaments = [
    {
      id: 1,
      title: 'Turfzone Championship Cup 2026 - Cúp Bóng Đá Phong Trào Mở Rộng',
      description: 'Giải bóng đá sân 7 phủi uy tín nhất khu vực Đà Nẵng tranh Cúp Vàng, lưu lịch sử thi đấu và chuỗi phong độ.',
      sportType: 'SAN_7',
      format: 'KNOCKOUT',
      pitchName: 'Cụm Sân Bóng Đá Đại Nắng',
      location: 'Quận Hải Châu, Đà Nẵng',
      totalTeams: 16,
      registeredTeams: 12,
      prizePool: 35000000,
      entryFee: 1500000,
      startDate: todayIso(12),
      endDate: todayIso(16),
      registrationDeadline: todayIso(9),
      status: 'OPEN',
      bankCode: '970436',
      bankAccount: '190020262026',
      accountName: 'BTC TURFZONE DA NANG',
      bannerUrl: '/images/pitch-11.jpg',
      teams: [
        { teamName: 'FC Đà Nẵng Warriors', captainName: 'Nguyễn Văn Cầu Thủ', captainEmail: 'player@Turfzone.vn', captainPhone: '0912345678', memberCount: 14, registrationStatus: 'CONFIRMED', form: 'WWWDW', record: '4W-1D-0L', winRate: 85, played: 5, won: 4, drawn: 1, lost: 0 },
        { teamName: 'FC Hoàng Nam Hải Châu', captainName: 'Trần Tuấn Anh', captainPhone: '0909333444', memberCount: 12, registrationStatus: 'CONFIRMED', form: 'WDWLW', record: '3W-1D-1L', winRate: 68, played: 5, won: 3, drawn: 1, lost: 1 },
        { teamName: 'FC Lộc Phát Cẩm Lệ', captainName: 'Phạm Đăng Khoa', captainPhone: '0908555666', memberCount: 13, registrationStatus: 'CONFIRMED', form: 'WWLWD', record: '3W-1D-1L', winRate: 68, played: 5, won: 3, drawn: 1, lost: 1 },
        { teamName: 'FC Sông Hàn United', captainName: 'Lê Quốc Khánh', captainPhone: '0905222888', memberCount: 14, registrationStatus: 'CONFIRMED', form: 'WWDLL', record: '2W-1D-2L', winRate: 48, played: 5, won: 2, drawn: 1, lost: 2 },
      ],
    },
    {
      id: 2,
      title: 'Cúp Bóng Đá Mini Sân 5 Sinh Viên Đà Nẵng 2026',
      description: 'Sân chơi giao lưu rèn luyện thể lực và kỹ chiến thuật cho các trường Đại học và Cao đẳng toàn thành phố.',
      sportType: 'SAN_5',
      format: 'KNOCKOUT',
      pitchName: 'Sân Mini Hải Châu Arena',
      location: 'Quận Hải Châu, Đà Nẵng',
      totalTeams: 8,
      registeredTeams: 8,
      prizePool: 20000000,
      entryFee: 800000,
      startDate: todayIso(2),
      endDate: todayIso(4),
      registrationDeadline: todayIso(-1),
      status: 'ONGOING',
      bannerUrl: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80',
      teams: [
        { teamName: 'FC Bách Khoa Đà Nẵng', captainName: 'Lê Hoàng Minh', captainPhone: '0912111333', memberCount: 10, registrationStatus: 'CONFIRMED', form: 'WWWW', record: '4W-0D-0L', winRate: 100, played: 4, won: 4, drawn: 0, lost: 0 },
        { teamName: 'FC Kinh Tế Đà Nẵng', captainName: 'Nguyễn Quốc Bảo', captainPhone: '0913222444', memberCount: 10, registrationStatus: 'CONFIRMED', form: 'WWLW', record: '3W-0D-1L', winRate: 75, played: 4, won: 3, drawn: 0, lost: 1 },
      ],
    },
    {
      id: 3,
      title: 'Super League Sân 11 Doanh Nghiệp Đà Nẵng',
      description: 'Giải đấu bóng đá sân 11 người mặt cỏ tự nhiên chuẩn quốc gia dành cho các tổ chức và doanh nghiệp lớn.',
      sportType: 'SAN_11',
      format: 'ROUND_ROBIN',
      pitchName: 'Sân 11 Hòa Xuân Sport Complex',
      location: 'Quận Cẩm Lệ, Đà Nẵng',
      totalTeams: 8,
      registeredTeams: 5,
      prizePool: 50000000,
      entryFee: 3000000,
      startDate: todayIso(18),
      endDate: todayIso(30),
      registrationDeadline: todayIso(14),
      status: 'OPEN',
      bannerUrl: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=1200&q=80',
      teams: [
        { teamName: 'FC Tech Titans Đà Nẵng', captainName: 'Đặng Ngọc Long', captainPhone: '0977888999', memberCount: 18, registrationStatus: 'CONFIRMED', form: 'WWDW', record: '3W-1D-0L', winRate: 82, played: 4, won: 3, drawn: 1, lost: 0 },
      ],
    },
    {
      id: 4,
      title: 'Giải Futsal Giao Hữu Doanh Nghiệp Đà Nẵng 2026',
      description: 'Giải futsal trong nhà dành cho các đội văn phòng và doanh nghiệp, hình thức vòng tròn tính điểm nhanh gọn.',
      sportType: 'FUTSAL',
      format: 'ROUND_ROBIN',
      pitchName: 'Sân Cẩm Lệ Futsal & Sân 5',
      location: 'Quận Cẩm Lệ, Đà Nẵng',
      totalTeams: 8,
      registeredTeams: 6,
      prizePool: 15000000,
      entryFee: 700000,
      startDate: todayIso(20),
      endDate: todayIso(22),
      registrationDeadline: todayIso(16),
      status: 'OPEN',
      bannerUrl: 'https://images.unsplash.com/photo-1553778263-73a83bab9b0c?auto=format&fit=crop&w=1200&q=80',
      teams: [
        { teamName: 'FC FPT Software Đà Nẵng', captainName: 'Phan Quang Huy', captainPhone: '0981222333', memberCount: 10, registrationStatus: 'CONFIRMED', form: 'WWD', record: '2W-1D-0L', winRate: 80, played: 3, won: 2, drawn: 1, lost: 0 },
        { teamName: 'FC Viettel Đà Nẵng', captainName: 'Đỗ Minh Châu', captainPhone: '0982333444', memberCount: 10, registrationStatus: 'CONFIRMED', form: 'WLW', record: '2W-0D-1L', winRate: 67, played: 3, won: 2, drawn: 0, lost: 1 },
      ],
    },
    {
      id: 6,
      title: 'Turfzone Grandmaster Series 2026',
      description: 'Giải đấu cúp tứ hùng Đà Nẵng đã kết thúc — kèm nhánh đấu và lịch sử thi đấu thật để xem ngay bảng xếp hạng phong độ.',
      sportType: 'SAN_7',
      format: 'KNOCKOUT',
      pitchName: 'Cụm Sân Bóng Đá Đại Nắng',
      location: 'Quận Hải Châu, Đà Nẵng',
      totalTeams: 4,
      registeredTeams: 4,
      prizePool: 12000000,
      entryFee: 600000,
      startDate: todayIso(-20),
      endDate: todayIso(-7),
      registrationDeadline: todayIso(-22),
      status: 'COMPLETED',
      bannerUrl: 'https://images.unsplash.com/photo-1526232761682-d26e03ac148e?auto=format&fit=crop&w=1200&q=80',
      bracketJson: JSON.stringify(completedBracket),
      teams: [
        { teamName: 'FC Đại Nắng', captainName: 'Võ Thanh Tâm', captainPhone: '0908777888', memberCount: 12, registrationStatus: 'CONFIRMED', form: 'WWD', record: '2W-1D-0L', winRate: 83, played: 3, won: 2, drawn: 1, lost: 0 },
        { teamName: 'FC Sơn Trà United', captainName: 'Phạm Gia Bảo', captainPhone: '0907654321', memberCount: 12, registrationStatus: 'CONFIRMED', form: 'WDL', record: '1W-1D-1L', winRate: 50, played: 3, won: 1, drawn: 1, lost: 1 },
        { teamName: 'FC Phù Đổng Hải Châu', captainName: 'Đỗ Hoàng Long', captainPhone: '0909988776', memberCount: 12, registrationStatus: 'CONFIRMED', form: 'LWL', record: '1W-0D-2L', winRate: 33, played: 3, won: 1, drawn: 0, lost: 2 },
        { teamName: 'FC Thanh Khê Brothers', captainName: 'Lê Minh Khoa', captainPhone: '0903123456', memberCount: 12, registrationStatus: 'CONFIRMED', form: 'WLL', record: '1W-0D-2L', winRate: 33, played: 3, won: 1, drawn: 0, lost: 2 },
      ],
    },
  ];

  const matchmakingPosts = [
    {
      id: 1,
      postType: 'MATCH',
      teamName: 'FC Phù Đổng Hải Châu',
      captainName: 'Nguyễn Văn An',
      captainPhone: '0908123456',
      reputationScore: 98,
      pitchName: 'Cụm Sân Bóng Đá Đại Nắng (Sân 7A)',
      address: '12 Phan Đăng Lưu, Quận Hải Châu, Đà Nẵng',
      matchTime: '19:00 - 20:30 Tối nay',
      pitchType: 'SAN_7',
      paymentModel: 'SPLIT_EQUAL',
      estimatedFee: 45000,
      matchStyle: 'DUONG_SINH',
      ageGroup: 'U25_U35',
      homeKitColor: 'Đỏ',
      refereeOption: 'THUE_TRONG_TAI',
      waterOption: 'CAM_THUNG',
      form: 'WWDLW',
      winRate: 68,
      note: 'Cần tìm đối đặt cọc tiền sân 50/50, thi đấu fairplay, có trọng tài điều hành.',
      status: 'OPEN',
      createdAt: new Date(Date.now() - 25 * 60000).toISOString(),
    },
    {
      id: 2,
      postType: 'SOS_GUEST',
      neededPosition: 'THU_MON',
      neededCount: 1,
      teamName: 'FC Bách Khoa Đà Nẵng',
      captainName: 'Trần Tuấn Anh',
      captainPhone: '0912345678',
      reputationScore: 96,
      pitchName: 'Sân Mini Hải Châu Arena',
      address: '45 Phan Đăng Lưu, Quận Hải Châu, Đà Nẵng',
      matchTime: '18:30 - 20:00 Tối nay',
      pitchType: 'SAN_5',
      paymentModel: 'HOST_COVER',
      estimatedFee: 0,
      matchStyle: 'DUONG_SINH',
      ageGroup: 'U20_U25',
      homeKitColor: 'Xanh dương',
      refereeOption: 'TU_BAT',
      waterOption: 'CAM_THUNG',
      form: 'WWWLW',
      winRate: 75,
      note: 'SOS! Thủ môn đội mình bận đột xuất, cần tìm 1 GK bắt giúp tối nay, miễn phí 100% tiền sân + bao nước!',
      status: 'OPEN',
      createdAt: new Date(Date.now() - 40 * 60000).toISOString(),
    },
    {
      id: 3,
      postType: 'MATCH',
      teamName: 'FC Đà Nẵng Warriors',
      captainName: 'Vũ Minh Tuấn',
      captainPhone: '0933888999',
      reputationScore: 99,
      pitchName: 'Cụm Sân Tuyên Sơn Sport (Sân 7 FIFA)',
      address: 'Khu Liên Hợp Thể Thao Tuyên Sơn, Quận Hải Châu',
      matchTime: '20:30 - 22:00 Tối mai',
      pitchType: 'SAN_7',
      paymentModel: 'LOSER_PAYS',
      estimatedFee: 60000,
      matchStyle: 'NHIET_HUYET',
      ageGroup: 'U25_U35',
      homeKitColor: 'Trắng',
      refereeOption: 'THUE_TRONG_TAI',
      waterOption: 'CAM_THUNG',
      form: 'WWWDW',
      winRate: 82,
      note: 'Kèo căng cọ xát chuẩn bị giải Cup, chia tiền sân 7-3 hoặc 5-5 tùy thỏa thuận, mời các đội phong độ tốt.',
      status: 'OPEN',
      createdAt: new Date(Date.now() - 120 * 60000).toISOString(),
    },
    {
      id: 4,
      postType: 'SOS_GUEST',
      neededPosition: 'HAU_VE',
      neededCount: 2,
      teamName: 'FC Thanh Khê Brothers',
      captainName: 'Bùi Trọng Nhân',
      captainPhone: '0901222333',
      reputationScore: 94,
      pitchName: 'Sân Bóng Chuyên Việt Thanh Khê',
      address: '98 Tiểu La, Quận Thanh Khê, Đà Nẵng',
      matchTime: '17:30 - 19:00 Chiều nay',
      pitchType: 'SAN_7',
      paymentModel: 'SPLIT_EQUAL',
      estimatedFee: 35000,
      matchStyle: 'DUONG_SINH',
      ageGroup: 'U25_U35',
      homeKitColor: 'Vàng',
      refereeOption: 'TU_BAT',
      waterOption: 'CAM_THUNG',
      form: 'WDWLL',
      winRate: 55,
      note: 'Đội thiếu 2 hậu vệ cho ca chiều nay, đội văn phòng giao lưu đúng giờ.',
      status: 'OPEN',
      createdAt: new Date(Date.now() - 15 * 60000).toISOString(),
    },
    {
      id: 5,
      postType: 'MATCH',
      teamName: 'FC Sơn Trà Beachside',
      captainName: 'Ngô Thành Đạt',
      captainPhone: '0902333444',
      reputationScore: 97,
      pitchName: 'Sân Đà Nẵng Beachside Sơn Trà',
      address: '12 Phạm Văn Đồng, Quận Sơn Trà, Đà Nẵng',
      matchTime: '19:30 - 21:00 Thứ Sáu',
      pitchType: 'FUTSAL',
      paymentModel: 'SPLIT_EQUAL',
      estimatedFee: 45000,
      matchStyle: 'DUONG_SINH',
      ageGroup: 'U25_U35',
      homeKitColor: 'Xanh lá',
      refereeOption: 'TU_BAT',
      waterOption: 'TU_MANG',
      form: 'WWDWW',
      winRate: 78,
      note: 'Kèo giao lưu futsal ven biển mát mẻ, ưu tiên các đội văn phòng đá kỹ thuật, hạn chế va chạm.',
      status: 'OPEN',
      createdAt: new Date(Date.now() - 90 * 60000).toISOString(),
    },
  ];

  const bookings = [
    {
      id: 101,
      pitchId: 1,
      courtName: 'Sân 7A',
      courtType: 'SAN_7',
      bookingDate: today,
      timeSlot: '17:00 - 18:30',
      customerName: 'Nguyễn Văn Cầu Thủ',
      customerPhone: '0912345678',
      totalPrice: 420000,
      depositPaid: 210000,
      cashDue: 210000,
      status: 'BOOKED',
      via: 'Đặt qua Website',
      code: 'TZ-101-DN',
      isClubBooking: true,
      clubName: 'FC Đà Nẵng Warriors',
      createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    },
    {
      id: 102,
      pitchId: 1,
      courtName: 'Sân 5A',
      courtType: 'SAN_5',
      bookingDate: today,
      timeSlot: '18:30 - 20:00',
      customerName: 'Trần Quốc Bảo',
      customerPhone: '0905123789',
      totalPrice: 360000,
      depositPaid: 180000,
      cashDue: 180000,
      status: 'PLAYING',
      via: 'Tạo Tại Quầy (Đã Cọc)',
      code: 'TZ-102-DN',
      createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
    },
    {
      id: 103,
      pitchId: 1,
      courtName: 'Sân 7B',
      courtType: 'SAN_7',
      bookingDate: tomorrow,
      timeSlot: '18:30 - 20:00',
      customerName: 'Nguyễn Văn Cầu Thủ',
      customerPhone: '0912345678',
      totalPrice: 540000,
      depositPaid: 270000,
      cashDue: 270000,
      status: 'BOOKED',
      via: 'VietQR',
      code: 'TZ-103-DN',
      isClubBooking: true,
      clubName: 'FC Đà Nẵng Warriors',
      createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
    },
    {
      id: 104,
      pitchId: 2,
      courtName: 'Sân 5A',
      courtType: 'SAN_5',
      bookingDate: yesterday,
      timeSlot: '18:30 - 20:00',
      customerName: 'Lê Hoàng Minh',
      customerPhone: '0912111333',
      totalPrice: 360000,
      depositPaid: 180000,
      cashDue: 0,
      cashCollected: 180000,
      status: 'COMPLETED',
      via: 'Đặt qua Website',
      code: 'TZ-104-DN',
      createdAt: new Date(Date.now() - 3600000 * 26).toISOString(),
    },
  ];

  const attendances: Record<string, any[]> = {
    '101': [
      { id: 1, bookingId: 101, playerName: 'Nguyễn Văn Cầu Thủ (Đội trưởng)', playerPhone: '0912345678', status: 'GOING', votedAt: new Date().toISOString() },
      { id: 2, bookingId: 101, playerName: 'Trần Tuấn Anh', playerPhone: '0909333444', status: 'GOING', votedAt: new Date().toISOString() },
      { id: 3, bookingId: 101, playerName: 'Lê Hoàng Minh', playerPhone: '0912111333', status: 'GOING', votedAt: new Date().toISOString() },
      { id: 4, bookingId: 101, playerName: 'Phạm Đăng Khoa', playerPhone: '0908555666', status: 'MAYBE', votedAt: new Date().toISOString() },
    ],
  };

  const clubs = [
    {
      id: 1,
      name: 'FC Đà Nẵng Warriors',
      shortName: 'DNW',
      area: 'Quận Hải Châu, Đà Nẵng',
      sportType: 'SAN_7',
      level: 'Bán chuyên',
      description: 'CLB bóng đá phong trào Hải Châu - Đà Nẵng, sinh hoạt định kỳ tối Thứ 3 & Thứ 6 hàng tuần tại Cụm Sân Đại Nắng.',
      captainEmail: 'player@Turfzone.vn',
      captainName: 'Nguyễn Văn Cầu Thủ',
      captainPhone: '0912345678',
      memberCount: 14,
      eloRating: 1380,
      members: [
        { email: 'player@Turfzone.vn', fullName: 'Nguyễn Văn Cầu Thủ', phone: '0912345678', position: 'Tiền Vệ (CM)', jerseyNumber: '10', isRepresentative: true, role: 'CAPTAIN' },
        { email: 'tuananh@Turfzone.vn', fullName: 'Trần Tuấn Anh', phone: '0909333444', position: 'Tiền Đạo (ST)', jerseyNumber: '9', isRepresentative: false, role: 'MEMBER' },
        { email: 'hoangminh@Turfzone.vn', fullName: 'Lê Hoàng Minh', phone: '0912111333', position: 'Thủ Môn (GK)', jerseyNumber: '1', isRepresentative: false, role: 'MEMBER' },
        { email: 'dangkhoa@Turfzone.vn', fullName: 'Phạm Đăng Khoa', phone: '0908555666', position: 'Hậu Vệ (CB)', jerseyNumber: '4', isRepresentative: false, role: 'MEMBER' },
      ],
    },
  ];

  const canteenItems = [
    { id: 1, pitchId: 1, name: 'Thùng Nước Suối Aquafina (24 chai)', category: 'DRINK', price: 120000, stock: 25, soldCount: 42, unit: 'Thùng' },
    { id: 2, pitchId: 1, name: 'Nước Thể Thao Revive Chanh Muối', category: 'DRINK', price: 15000, stock: 80, soldCount: 156, unit: 'Chai' },
    { id: 3, pitchId: 1, name: 'Thuê Áo Bib Tập Luyện (Bộ 10 áo)', category: 'EQUIPMENT', price: 50000, stock: 12, soldCount: 38, unit: 'Bộ' },
    { id: 4, pitchId: 1, name: 'Thuê Bóng Thi Đấu Động Lực FIFA', category: 'EQUIPMENT', price: 40000, stock: 10, soldCount: 29, unit: 'Quả' },
  ];

  const chatMessages = [
    {
      id: 1,
      channel: 'keo-nhanh',
      senderEmail: 'player@Turfzone.vn',
      senderName: 'Nguyễn Văn Cầu Thủ',
      senderRole: 'PLAYER',
      content: 'Tối nay 19h00 đội mình còn trống kèo sân 7A Cụm Sân Đại Nắng (Hải Châu), anh em đội nào rảnh giao lưu 50/50 không?',
      pinned: true,
      createdAt: new Date(Date.now() - 1800000).toISOString(),
    },
    {
      id: 2,
      channel: 'keo-nhanh',
      senderEmail: 'owner@Turfzone.vn',
      senderName: 'Trần Thị Chủ Sân',
      senderRole: 'OWNER',
      content: 'Cụm Sân Đại Nắng tối nay vừa trống thêm 1 ca 20:00 - 21:30 sân 5B, đội nào đặt nhắn mình giữ sân nhé!',
      pinned: false,
      createdAt: new Date(Date.now() - 900000).toISOString(),
    },
    {
      id: 3,
      channel: 'giai-dau',
      senderEmail: 'organizer@Turfzone.vn',
      senderName: 'Lê Văn Ban Tổ Chức',
      senderRole: 'ORGANIZER',
      content: 'Giải Turfzone Championship Cup 2026 tại Hải Châu đang còn 4 suất đăng ký cuối cùng, các đội trưởng nhanh tay hoàn tất danh sách nhé!',
      pinned: true,
      createdAt: new Date(Date.now() - 3600000).toISOString(),
    },
  ];

  const notifications = [
    {
      id: 1,
      targetRole: 'ALL',
      targetEmail: null,
      title: 'Xác nhận lịch đặt sân hôm nay',
      message: 'Ca đá 17:00 - 18:30 tại Cụm Sân Bóng Đá Đại Nắng (Sân 7A) đã được xác nhận cọc.',
      type: 'BOOKING',
      link: '/?tab=schedule',
      readFlag: false,
      createdAt: new Date(Date.now() - 1200000).toISOString(),
    },
    {
      id: 2,
      targetRole: 'ALL',
      targetEmail: null,
      title: 'Kèo SOS tìm Thủ môn gần bạn',
      message: 'FC Bách Khoa Đà Nẵng đang cần gấp 1 Thủ môn ca 18:30 tối nay tại Sân Mini Hải Châu Arena (Miễn phí tiền sân).',
      type: 'MATCHMAKING',
      link: '/?tab=matchmaking',
      readFlag: false,
      createdAt: new Date(Date.now() - 2400000).toISOString(),
    },
  ];

  return {
    users,
    pitches,
    bookings,
    waitlists: [],
    attendances,
    tournaments,
    matchmakingPosts,
    reviews: [],
    chatMessages,
    chatGroups: [
      { id: 1, name: 'Hội Bóng Đá Phong Trào Hải Châu - Đà Nẵng', memberCount: 48, lastMessage: 'Tối nay 19:00 sân Đại Nắng nhé.', updatedAt: new Date().toISOString() },
      { id: 2, name: 'CLB FC Đà Nẵng Warriors', memberCount: 14, lastMessage: 'Anh em vào điểm danh ca 17h00 hôm nay nhé.', updatedAt: new Date().toISOString() },
    ],
    clubs,
    canteenItems,
    notifications,
  };
}

function loadStore(): OfflineStore {
  if (typeof window === 'undefined') return buildDefaultStore();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.pitches) && parsed.pitches.length > 0) {
        return parsed;
      }
    }
  } catch {
    /* ignore */
  }
  const fresh = buildDefaultStore();
  saveStore(fresh);
  return fresh;
}

function saveStore(store: OfflineStore) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function parseBody(options?: RequestInit): any {
  if (!options?.body) return {};
  if (typeof options.body === 'string') {
    try {
      return JSON.parse(options.body);
    } catch {
      return {};
    }
  }
  return {};
}

function getCurrentOfflineUser(store: OfflineStore): any {
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('Turfzone_user');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.email) return parsed;
      }
    } catch {
      /* ignore */
    }
  }
  return store.users[2]; // default player@Turfzone.vn
}

function generateTimeSlots(openTime = '14:00', closeTime = '23:00', durationMin = 90): string[] {
  const startH = parseInt(openTime.split(':')[0] || '14', 10) || 14;
  const endH = parseInt(closeTime.split(':')[0] || '23', 10) || 23;
  const step = durationMin > 0 ? durationMin : 90;
  const slots: string[] = [];
  for (let m = startH * 60; m + step <= endH * 60; m += step) {
    const h1 = String(Math.floor(m / 60)).padStart(2, '0');
    const m1 = String(m % 60).padStart(2, '0');
    const end = m + step;
    const h2 = String(Math.floor(end / 60)).padStart(2, '0');
    const m2 = String(end % 60).padStart(2, '0');
    slots.push(`${h1}:${m1} - ${h2}:${m2}`);
  }
  return slots.length > 0
    ? slots
    : ['15:30 - 17:00', '17:00 - 18:30', '18:30 - 20:00', '20:00 - 21:30', '21:30 - 23:00'];
}

export async function handleOfflineApi(urlStr: string, options: RequestInit = {}): Promise<Response> {
  const store = loadStore();
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(urlStr, 'http://localhost:8080');
  const path = parsedUrl.pathname;
  const query = parsedUrl.searchParams;
  const body = parseBody(options);

  // 1. Health check
  if (path === '/health' || path === '/api/v1/health') {
    return jsonResponse({ status: 'UP', mode: 'edge-resilient', service: 'Turfzone-backend-core' });
  }

  // 2. Auth endpoints
  if (path === '/api/v1/auth/login' && method === 'POST') {
    const emailInput = String(body.email || '').trim().toLowerCase();
    const passwordInput = String(body.password || '');
    if (!emailInput || !passwordInput) {
      return jsonResponse({ message: 'Vui lòng nhập đầy đủ Email/SĐT và Mật khẩu.' }, 400);
    }
    const found = store.users.find(
      (u) =>
        String(u.email || '').toLowerCase() === emailInput ||
        (u.phone && String(u.phone).replace(/\s/g, '') === emailInput.replace(/\s/g, ''))
    );
    if (!found) {
      return jsonResponse(
        { message: 'Email hoặc số điện thoại không đúng, hoặc mật khẩu chưa chính xác.' },
        401
      );
    }
    if (found.password && found.password !== passwordInput) {
      return jsonResponse(
        { message: 'Email hoặc số điện thoại không đúng, hoặc mật khẩu chưa chính xác.' },
        401
      );
    }
    if (found.enabled === false) {
      return jsonResponse(
        { message: 'Tài khoản đã bị quản trị viên khóa.' },
        403
      );
    }
    return jsonResponse({
      token: `tz-edge-token-${found.role}-${found.id || 1}`,
      tokenType: 'Bearer',
      user: found,
      message: 'Đăng nhập thành công',
    });
  }

  if (path === '/api/v1/auth/register' && method === 'POST') {
    const regEmail = String(body.email || `user${Date.now()}@Turfzone.vn`).trim().toLowerCase();
    const exists = store.users.some((u) => String(u.email || '').toLowerCase() === regEmail);
    if (exists) {
      return jsonResponse({ message: `Email '${regEmail}' đã tồn tại trong hệ thống.` }, 400);
    }
    const normalizedRole =
      body.role === 'OWNER' ? 'OWNER' : body.role === 'ORGANIZER' ? 'ORGANIZER' : 'PLAYER';
    const newUser = {
      id: Date.now(),
      fullName: body.fullName || (normalizedRole === 'ORGANIZER' ? 'Ban Tổ Chức Mới' : 'Cầu Thủ Mới'),
      email: regEmail,
      password: body.password || '',
      phone: body.phone || '0905111222',
      role: normalizedRole,
      position: body.position || (normalizedRole === 'ORGANIZER' ? 'Ban Tổ Chức' : normalizedRole === 'OWNER' ? 'Chủ Cụm Sân' : 'Tiền Vệ (CM)'),
      area: body.area || 'Quận Hải Châu, Đà Nẵng',
      favoriteSport: body.favoriteSport || 'Bóng Đá Sân 7',
      level: body.level || (normalizedRole === 'ORGANIZER' ? 'Ban tổ chức' : 'Phong trào'),
      eloRating: 1200,
      enabled: true,
      profileCompleted: normalizedRole === 'ORGANIZER',
    };
    store.users.push(newUser);
    saveStore(store);
    return jsonResponse({
      token: `tz-edge-token-${newUser.role}-${newUser.id}`,
      tokenType: 'Bearer',
      user: newUser,
      message: 'Đăng ký tài khoản thành công',
    });
  }

  if (path === '/api/v1/auth/me') {
    const current = getCurrentOfflineUser(store);
    if (method === 'PUT') {
      const updated = { ...current, ...body };
      const idx = store.users.findIndex((u) => u.email === current.email);
      if (idx >= 0) store.users[idx] = updated;
      saveStore(store);
      return jsonResponse(updated);
    }
    return jsonResponse(current);
  }

  // 3. Pitches & Bookings
  if (path === '/api/v1/pitches' && method === 'GET') {
    return jsonResponse(store.pitches);
  }

  if (path === '/api/v1/pitches/my-pitches' && method === 'GET') {
    return jsonResponse(store.pitches.slice(0, 3));
  }

  if (path === '/api/v1/pitches' && method === 'POST') {
    const created = {
      id: store.pitches.length + 1,
      rating: 4.8,
      reviewsCount: 10,
      openTime: '06:00',
      closeTime: '23:00',
      slotDurationMinutes: 90,
      pitchTypes: ['SAN_5', 'SAN_7'],
      amenities: ['Giữ xe', 'Wifi', 'Nước uống', 'Đèn LED'],
      imageUrl: 'https://images.unsplash.com/photo-1459865264687-595d652de67e?auto=format&fit=crop&w=1200&q=80',
      ...body,
    };
    store.pitches.unshift(created);
    saveStore(store);
    return jsonResponse(created, 201);
  }

  const pitchMatrixMatch = path.match(/^\/api\/v1\/pitches\/([^/]+)\/matrix$/);
  if (pitchMatrixMatch && method === 'GET') {
    const pid = Number(String(pitchMatrixMatch[1]).replace(/\D/g, '')) || 1;
    const pitch = store.pitches.find((p) => Number(p.id) === pid) || store.pitches[0];
    const dateStr = query.get('date') || todayIso(0);
    const dur = Number(query.get('duration')) || pitch.slotDurationMinutes || 90;
    const slotLabels = generateTimeSlots(pitch.openTime || '14:00', pitch.closeTime || '23:00', dur);
    const courts = [
      { id: `${pid}-1`, name: 'Sân 5A', type: 'SAN_5' },
      { id: `${pid}-2`, name: 'Sân 7A', type: 'SAN_7' },
      { id: `${pid}-3`, name: 'Sân 7B', type: 'SAN_7' },
    ];
    const matrix = courts.map((c) => {
      const base = pitch.avgPricePerHour || 260000;
      const peak = pitch.peakPricePerHour || 340000;
      const courtKey = `${pid}_${c.name}`;
      const savedImages = (store as any).courtImagesMap?.[courtKey];
      const courtImages = savedImages && savedImages.length > 0 ? savedImages : (c.type === 'SAN_5'
        ? ['https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=800&q=80', 'https://images.unsplash.com/photo-1459865264687-595d652de67e?auto=format&fit=crop&w=800&q=80']
        : ['/images/pitch-7.jpg', '/images/pitch-11.jpg']);
      const slots = slotLabels.map((time, idx) => {
        const startHour = parseInt(time.split(':')[0] || '17', 10);
        const isPeak = startHour >= 17 && startHour <= 20;
        const priceNum = Math.round(((isPeak ? peak : base) * dur) / 60);
        const existing = store.bookings.find(
          (b) =>
            Number(b.pitchId) === pid &&
            b.bookingDate === dateStr &&
            String(b.courtName || '').trim().toLowerCase() === c.name.trim().toLowerCase() &&
            String(b.timeSlot || '').trim().toLowerCase() === time.trim().toLowerCase() &&
            String(b.status || '').toUpperCase() !== 'CANCELLED'
        );
        const normalizedStatus = existing
          ? String(existing.status || 'booked').toLowerCase()
          : 'empty';
        return {
          id: `${c.id}-${idx}`,
          time,
          durationMinutes: dur,
          bookingId: existing ? existing.id : null,
          bookingTimeSlot: existing ? existing.timeSlot : null,
          status: normalizedStatus,
          isPendingPayment: normalizedStatus === 'pending_payment',
          customer: existing?.customerName || undefined,
          phone: existing?.customerPhone || undefined,
          price: `${Math.round(priceNum / 1000)}k`,
          priceValue: priceNum,
          depositPaid: existing?.depositPaid ? `${Math.round(existing.depositPaid / 1000)}k` : undefined,
          cashDue: existing?.cashDue ? `${Math.round(existing.cashDue / 1000)}k` : undefined,
          via: existing?.via || undefined,
          code: existing?.code || undefined,
        };
      });
      return {
        pitchId: c.id,
        pitchName: c.name,
        type: c.type,
        basePrice: base,
        peakPrice: peak,
        status: 'ACTIVE',
        images: courtImages,
        imageUrl: courtImages[0],
        slots,
      };
    });
    return jsonResponse(matrix);
  }

  const pitchGalleryMatch = path.match(/^\/api\/v1\/pitches\/([^/]+)\/gallery$/);
  if (pitchGalleryMatch && method === 'PUT') {
    const pid = Number(String(pitchGalleryMatch[1]).replace(/\D/g, '')) || 1;
    const p = store.pitches.find((item) => Number(item.id) === pid);
    if (p) {
      (p as any).gallery = body.gallery || [];
      saveStore(store);
    }
    return jsonResponse({ message: 'Đã cập nhật album ảnh cụm sân', gallery: body.gallery || [] });
  }

  const courtImagesMatch = path.match(/^\/api\/v1\/pitches\/([^/]+)\/courts\/images$/);
  if (courtImagesMatch && method === 'PUT') {
    const pid = Number(String(courtImagesMatch[1]).replace(/\D/g, '')) || 1;
    if (!(store as any).courtImagesMap) (store as any).courtImagesMap = {};
    const key = `${pid}_${body.courtName}`;
    (store as any).courtImagesMap[key] = body.images || [];
    saveStore(store);
    return jsonResponse({ message: 'Đã cập nhật album ảnh sân con', courtName: body.courtName, images: body.images || [] });
  }

  const pitchStatsMatch = path.match(/^\/api\/v1\/pitches\/([^/]+)\/stats$/);
  if (pitchStatsMatch && method === 'GET') {
    const pid = Number(String(pitchStatsMatch[1]).replace(/\D/g, '')) || 1;
    const pitch = store.pitches.find((p) => Number(p.id) === pid) || store.pitches[0];
    const dateStr = query.get('date') || todayIso(0);
    const pitchBookings = store.bookings.filter((b) => Number(b.pitchId) === pid && b.status !== 'CANCELLED');
    const totalRevenue = pitchBookings.reduce((sum, b) => sum + (Number(b.totalPrice) || 360000), 0) || 2450000;
    return jsonResponse({
      pitchId: pid,
      pitchName: pitch.name,
      date: dateStr,
      totalRevenue,
      occupancyRate: 68,
      totalSlots: 18,
      bookedSlots: Math.max(4, pitchBookings.length),
      onlineBookings: Math.max(3, pitchBookings.length - 1),
      counterBookings: 2,
      openTime: pitch.openTime || '14:00',
      closeTime: pitch.closeTime || '23:00',
      slotDurationMinutes: pitch.slotDurationMinutes || 90,
    });
  }

  const pitchBookMatch = path.match(/^\/api\/v1\/pitches\/([^/]+)\/(book|book-offline)$/);
  if (pitchBookMatch && method === 'POST') {
    const pid = Number(String(pitchBookMatch[1]).replace(/\D/g, '')) || 1;
    const isOffline = pitchBookMatch[2] === 'book-offline';
    const currentUser = getCurrentOfflineUser(store);
    const courtName = String(body.courtName || body.subPitchName || 'Sân 7A');
    const bookingDate = String(body.bookingDate || body.date || todayIso(0));
    const timeSlot = String(body.timeSlot || '18:30 - 20:00');
    const conflict = store.bookings.some(
      (b) =>
        Number(b.pitchId) === pid &&
        String(b.bookingDate || '') === bookingDate &&
        String(b.courtName || '').toLowerCase() === courtName.toLowerCase() &&
        String(b.timeSlot || '').trim().toLowerCase() === timeSlot.trim().toLowerCase() &&
        String(b.status || '').toUpperCase() !== 'CANCELLED'
    );
    if (conflict) {
      return jsonResponse({ message: 'Khung giờ này đã có đội đặt! Vui lòng chọn giờ khác.' }, 400);
    }

    const total = Number(body.totalPrice) || 360000;
    const hasExplicitDeposit = body.depositPaid !== undefined && body.depositPaid !== null && body.depositPaid !== '';
    const isTrustHold = String(body.depositType || '').toUpperCase() === 'TRUST' || Number(body.depositPercent) === 0;
    const isCashAtPitch = String(body.paymentMethod || '').toUpperCase() === 'CASH_AT_PITCH';
    const deposit = isTrustHold || isCashAtPitch
      ? 0
      : hasExplicitDeposit
      ? Math.max(0, Number(body.depositPaid))
      : Math.round(total * 0.5);

    const newBooking = {
      id: Date.now(),
      pitchId: pid,
      courtName,
      courtType: body.courtType || 'SAN_7',
      bookingDate,
      timeSlot,
      customerName: body.customerName || currentUser?.fullName || 'Nguyễn Văn Cầu Thủ',
      customerPhone: body.customerPhone || currentUser?.phone || '0912345678',
      totalPrice: total,
      depositPaid: deposit,
      cashDue: Math.max(0, total - deposit),
      status: isOffline ? 'BOOKED' : 'PENDING_PAYMENT',
      paymentMethod: isCashAtPitch ? 'CASH_AT_PITCH' : 'VIETQR',
      paymentStatus: isOffline ? 'CONFIRMED' : 'UNPAID',
      paymentExpiresAt: isOffline || isCashAtPitch ? null : new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      via: body.via || (isOffline ? 'Tạo Tại Quầy' : 'Đặt qua Website'),
      code: `TZ-${String(Date.now()).slice(-5)}`,
      isClubBooking: Boolean(body.isClubBooking),
      clubName: body.clubName || undefined,
      createdAt: new Date().toISOString(),
    };
    store.bookings.unshift(newBooking);
    saveStore(store);
    return jsonResponse(newBooking, 201);
  }

  if (path === '/api/v1/pitches/bookings/my-bookings' || path === '/api/v1/pitches/bookings/search') {
    const q = (query.get('query') || '').trim().toLowerCase();
    const list = q
      ? store.bookings.filter(
          (b) =>
            String(b.code || '').toLowerCase().includes(q) ||
            String(b.customerPhone || '').toLowerCase().includes(q) ||
            String(b.customerName || '').toLowerCase().includes(q)
        )
      : store.bookings;
    return jsonResponse(list);
  }

  if (path === '/api/v1/pitches/bookings/my-waitlists' && method === 'GET') {
    return jsonResponse(store.waitlists);
  }

  if (path === '/api/v1/pitches/bookings/waitlist' && method === 'POST') {
    const currentUser = getCurrentOfflineUser(store);
    const pitch = store.pitches.find((p) => Number(p.id) === Number(body.pitchId)) || store.pitches[0];
    const wl = {
      id: Date.now(),
      pitchId: Number(body.pitchId) || 1,
      pitchName: pitch.name,
      courtName: body.courtName || 'Sân 7A',
      bookingDate: body.bookingDate || todayIso(0),
      timeSlot: body.timeSlot || '18:30 - 20:00',
      customerName: currentUser?.fullName || 'Nguyễn Văn Cầu Thủ',
      customerPhone: currentUser?.phone || '0912345678',
      status: 'WAITING',
      createdAt: new Date().toISOString(),
    };
    store.waitlists.unshift(wl);
    saveStore(store);
    return jsonResponse({ message: 'Đã đăng ký nhận thông báo khi ca sân trống chỗ!', waitlist: wl });
  }

  if (path === '/api/v1/pitches/bookings/recurring' && method === 'POST') {
    const currentUser = getCurrentOfflineUser(store);
    const groupId = `REC-${Date.now().toString().slice(-5)}`;
    const newBooking = {
      id: Date.now(),
      pitchId: Number(body.pitchId) || 1,
      courtName: body.courtName || 'Sân 7A',
      bookingDate: body.startDate || todayIso(1),
      timeSlot: body.timeSlot || '18:30 - 20:00',
      customerName: currentUser?.fullName || 'Nguyễn Văn Cầu Thủ',
      customerPhone: currentUser?.phone || '0912345678',
      totalPrice: 380000,
      depositPaid: 190000,
      cashDue: 190000,
      status: 'BOOKED',
      via: 'Đặt Định Kỳ CLB',
      code: groupId,
      isClubBooking: true,
      clubName: body.clubName || 'FC Đà Nẵng Warriors',
      isRecurring: true,
      recurringGroupId: groupId,
      createdAt: new Date().toISOString(),
    };
    store.bookings.unshift(newBooking);
    saveStore(store);
    return jsonResponse({
      message: 'Đã tạo lịch đặt sân cố định hàng tuần thành công!',
      recurringGroupId: groupId,
      totalSessions: 4,
      bookings: [newBooking],
    });
  }

  const bookingAttendanceMatch = path.match(/^\/api\/v1\/pitches\/bookings\/([^/]+)\/attendance$/);
  if (bookingAttendanceMatch) {
    const bid = String(bookingAttendanceMatch[1]);
    const list = store.attendances[bid] || [];
    if (method === 'GET') {
      return jsonResponse(list);
    }
    if (method === 'POST') {
      const record = {
        id: Date.now(),
        bookingId: Number(bid),
        playerName: body.playerName || 'Cầu Thủ',
        playerPhone: body.playerPhone || '',
        status: body.status || 'GOING',
        votedAt: new Date().toISOString(),
      };
      const filtered = list.filter((x: any) => x.playerName !== record.playerName);
      const next = [...filtered, record];
      store.attendances[bid] = next;
      saveStore(store);
      return jsonResponse({ message: 'Đã cập nhật điểm danh!', record, attendance: next });
    }
    if (method === 'DELETE') {
      const playerName = query.get('playerName') || '';
      const next = list.filter((x: any) => x.playerName !== playerName);
      store.attendances[bid] = next;
      saveStore(store);
      return jsonResponse({ message: 'Đã xóa khỏi danh sách điểm danh', attendance: next });
    }
  }

  const bookingActionMatch = path.match(/^\/api\/v1\/pitches\/bookings\/([^/]+)\/(reschedule|customer-reschedule|cancel|cancel-by-customer|check-in|confirm-payment|complete|remind-handover)$/);
  if (bookingActionMatch) {
    const bid = Number(bookingActionMatch[1]);
    const action = bookingActionMatch[2];
    const b = store.bookings.find((x) => Number(x.id) === bid);
    if (b) {
      if (action === 'reschedule' || action === 'customer-reschedule') {
        b.bookingDate = body.newBookingDate || b.bookingDate;
        b.timeSlot = body.newTimeSlot || b.timeSlot;
      } else if (action === 'cancel' || action === 'cancel-by-customer') {
        b.status = 'CANCELLED';
      } else if (action === 'check-in') {
        b.status = 'PLAYING';
      } else if (action === 'confirm-payment') {
        b.status = 'BOOKED';
      } else if (action === 'complete') {
        b.status = 'COMPLETED';
        b.cashCollected = (b.cashDue || 0);
        b.cashDue = 0;
      }
      saveStore(store);
    }
    return jsonResponse({
      success: true,
      message: 'Thao tác cập nhật ca đặt sân thành công!',
      booking: b || null,
    });
  }

  const singlePitchMatch = path.match(/^\/api\/v1\/pitches\/([^/]+)$/);
  if (singlePitchMatch) {
    const pid = Number(String(singlePitchMatch[1]).replace(/\D/g, '')) || 1;
    const found = store.pitches.find((p) => Number(p.id) === pid) || store.pitches[0];
    if (method === 'PUT') {
      Object.assign(found, body);
      saveStore(store);
    }
    return jsonResponse(found);
  }

  // 4. Tournaments
  if (path === '/api/v1/tournaments' && method === 'GET') {
    return jsonResponse(store.tournaments);
  }

  if (path === '/api/v1/tournaments' && method === 'POST') {
    const currentUser = getCurrentOfflineUser(store);
    const title = String(body?.title ?? '').trim();
    if (!title) return jsonResponse({ message: 'Tên giải đấu không được để trống.' }, 400);
    const totalTeams = Number(body?.totalTeams ?? 8);
    if (!Number.isFinite(totalTeams) || totalTeams < 2) {
      return jsonResponse({ message: 'Số đội tham gia tối thiểu là 2.' }, 400);
    }
    const role = String(currentUser?.role ?? '').toUpperCase();
    if (role === 'OWNER' && totalTeams > 16) {
      return jsonResponse({ message: 'Tài khoản Chủ Sân hỗ trợ tạo giải tối đa 16 đội.' }, 400);
    }
    if (Number(body?.entryFee ?? 0) < 0) {
      return jsonResponse({ message: 'Lệ phí giải không thể âm.' }, 400);
    }
    if (Number(body?.prizePool ?? 0) < 0) {
      return jsonResponse({ message: 'Tiền thưởng giải không thể âm.' }, 400);
    }
    const created = {
      id: Date.now(),
      status: 'OPEN',
      format: body?.format || 'KNOCKOUT',
      joinMode: body?.joinMode || 'PUBLIC',
      registeredTeams: 0,
      teams: [],
      organizerId: currentUser?.id ?? null,
      organizerEmail: currentUser?.email ?? null,
      createdAt: new Date().toISOString(),
      ...body,
      title,
      totalTeams,
    };
    store.tournaments.unshift(created);
    saveStore(store);
    return jsonResponse(created, 201);
  }

  if (path === '/api/v1/tournaments/scorers/top' && method === 'GET') {
    return jsonResponse([
      { playerName: 'Nguyễn Văn Cầu Thủ', teamName: 'FC Đà Nẵng Warriors', goals: 7, assists: 4, rank: 1 },
      { playerName: 'Võ Thanh Tâm', teamName: 'FC Đại Nắng', goals: 6, assists: 2, rank: 2 },
      { playerName: 'Trần Tuấn Anh', teamName: 'FC Hoàng Nam Hải Châu', goals: 5, assists: 3, rank: 3 },
      { playerName: 'Phạm Gia Bảo', teamName: 'FC Sơn Trà United', goals: 4, assists: 2, rank: 4 },
      { playerName: 'Lê Hoàng Minh', teamName: 'FC Bách Khoa Đà Nẵng', goals: 4, assists: 1, rank: 5 },
    ]);
  }

  const tournamentSubMatch = path.match(/^\/api\/v1\/tournaments\/(\d+)(?:\/(.*))?$/);
  if (tournamentSubMatch) {
    const tid = Number(tournamentSubMatch[1]);
    const sub = tournamentSubMatch[2] || '';
    const tournament = store.tournaments.find((t) => Number(t.id) === tid) || store.tournaments[0];

    if (!sub) {
      if (method === 'PUT') {
        Object.assign(tournament, body);
        saveStore(store);
      }
      return jsonResponse(tournament);
    }

    if (sub === 'bracket' && method === 'GET') {
      if (tournament.bracketJson) {
        return jsonResponse(JSON.parse(tournament.bracketJson));
      }
      return jsonResponse(null, 404);
    }

    if (sub === 'scorers' && method === 'GET') {
      return jsonResponse([
        { playerName: 'Võ Thanh Tâm', teamName: 'FC Đại Nắng', goals: 5, assists: 2, rank: 1 },
        { playerName: 'Nguyễn Văn Cầu Thủ', teamName: 'FC Đà Nẵng Warriors', goals: 4, assists: 3, rank: 2 },
        { playerName: 'Phạm Gia Bảo', teamName: 'FC Sơn Trà United', goals: 3, assists: 1, rank: 3 },
      ]);
    }

    if (sub === 'finance' && method === 'GET') {
      const fee = Number(tournament.entryFee) || 1000000;
      const prize = Number(tournament.prizePool) || 15000000;
      const confirmed = (tournament.teams || []).length;
      return jsonResponse({
        tournamentId: tournament.id,
        tournamentTitle: tournament.title,
        status: tournament.status || 'OPEN',
        entryFee: fee,
        prizePool: prize,
        totalTeams: confirmed,
        capacity: tournament.totalTeams || 16,
        confirmedTeams: confirmed,
        pendingTeams: 0,
        simulatedTeams: 0,
        totalCollected: confirmed * fee,
        totalAwaiting: 0,
        prizeToPay: prize,
        netAfterPrize: confirmed * fee - prize,
        fillPercent: Math.min(100, Math.round((confirmed / (tournament.totalTeams || 16)) * 100)),
      });
    }

    if (sub === 'register' || sub === 'teams/manual') {
      const entry = {
        teamName: body.teamName || 'FC Đội Mới Đà Nẵng',
        captainName: body.captainName || 'Đội Trưởng',
        captainPhone: body.captainPhone || '0912345678',
        memberCount: Number(body.memberCount) || 12,
        memberNames: body.memberNames || '',
        registrationStatus: 'CONFIRMED',
        form: 'WWD',
        record: '2W-1D-0L',
        winRate: 75,
      };
      tournament.teams = [...(tournament.teams || []), entry];
      tournament.registeredTeams = tournament.teams.length;
      saveStore(store);
      return jsonResponse({ message: 'Đăng ký đội bóng thành công!', registeredTeams: tournament.registeredTeams });
    }

    if (sub === 'teams/pending') {
      return jsonResponse([]);
    }

    if (sub === 'referees') {
      return jsonResponse([
        { id: 1, tournamentId: tid, fullName: 'Trọng Tài Nguyễn Quốc Việt', phone: '0905888999', status: 'ACTIVE', notes: 'Trọng tài Liên đoàn Bóng đá Đà Nẵng' },
      ]);
    }

    if (sub === 'access') {
      return jsonResponse({ joinMode: tournament.joinMode || 'PUBLIC', invitedEmails: tournament.invitedEmails || [] });
    }

    if (sub === 'fill-teams' && method === 'POST') {
      const cap = Number(tournament.totalTeams) || 8;
      const currentTeams: any[] = [...(tournament.teams || [])];
      const wantCount = body?.count ? Number(body.count) : (cap - currentTeams.length);
      const target = Math.min(cap, currentTeams.length + Math.max(1, wantCount));
      const pool = [
        "FC Sông Hàn", "FC Hải Châu", "FC Cẩm Lệ", "FC Ngũ Hành Sơn",
        "FC Liên Chiểu", "FC Thanh Khê", "FC Sơn Trà", "FC Hòa Vang",
        "FC Mỹ Khê", "FC Điện Bàn", "FC Đà Nẵng Warriors", "FC Đại Nắng"
      ];
      let added = 0;
      let idx = 1;
      const existing = new Set(currentTeams.map((t: any) => (t.teamName || '').toLowerCase()));
      while (currentTeams.length < target) {
        let name = pool.find(p => !existing.has(p.toLowerCase()));
        if (!name) name = `FC Sân Phủi ${String(idx++).padStart(2, '0')}`;
        existing.add(name.toLowerCase());
        currentTeams.push({
          teamName: name,
          captainName: 'Nguyễn Văn ' + name.replace('FC ', ''),
          captainPhone: '0905' + Math.floor(100000 + Math.random() * 900000),
          memberCount: 14,
          registrationStatus: 'SIMULATED',
          simulated: true,
          registeredAt: new Date().toISOString(),
          form: 'WWD',
          record: '3W-1D-0L',
          winRate: 80,
        });
        added++;
      }
      tournament.teams = currentTeams;
      tournament.registeredTeams = currentTeams.length;
      tournament.bracketJson = null;
      saveStore(store);
      return jsonResponse({
        message: `Đã giả lập thêm ${added} đội ngẫu nhiên (giải có ${currentTeams.length}/${cap} đội). Các đội bạn đã nhập thủ công được giữ nguyên.`,
        added,
        registeredTeams: tournament.registeredTeams,
      });
    }

    if (sub === 'simulated-teams' && method === 'DELETE') {
      const before = (tournament.teams || []).length;
      tournament.teams = (tournament.teams || []).filter(
        (t: any) => !t.simulated && t.registrationStatus !== 'SIMULATED'
      );
      const removed = before - tournament.teams.length;
      tournament.registeredTeams = tournament.teams.length;
      tournament.bracketJson = null;
      saveStore(store);
      return jsonResponse({
        message: `Đã xóa ${removed} đội Test, giữ lại ${tournament.teams.length} đội thật.`,
        removed,
        registeredTeams: tournament.registeredTeams,
      });
    }

    if (sub === 'draw' && method === 'POST') {
      const allTeams = tournament.teams || [];
      const confirmedTeams = allTeams.filter(
        (t: any) => t.registrationStatus !== 'PENDING_PAYMENT'
      );
      const teams = confirmedTeams.length >= 2 ? confirmedTeams : allTeams;

      if (teams.length < 2) {
        return jsonResponse(
          { message: 'Cần ít nhất 2 đội để tiến hành bốc thăm chia nhánh.' },
          400
        );
      }

      const roundName = (count: number): string => {
        switch (count) {
          case 2: return 'Chung kết';
          case 4: return 'Bán kết';
          case 8: return 'Tứ kết';
          case 16: return 'Vòng 1/16';
          case 32: return 'Vòng 1/32';
          default: return `Vòng loại (${count} đội)`;
        }
      };

      const rounds: any[] = [];
      const isRoundRobin = tournament.format === 'ROUND_ROBIN';

      if (isRoundRobin) {
        const n = teams.length;
        const circle: any[] = [...teams];
        if (n % 2 === 1) circle.push(null);
        const hasBye = n % 2 === 1;
        const roundsCount = hasBye ? n : n - 1;

        for (let r = 0; r < roundsCount; r++) {
          const matches: any[] = [];
          for (let i = 0; i < Math.floor(circle.length / 2); i++) {
            const a = circle[i];
            const b = circle[circle.length - 1 - i];
            if (!a || !b) {
              const active = a || b;
              matches.push({
                matchId: `RR-V${r + 1}-BYE`,
                bye: { name: active.teamName },
                status: 'BYE',
              });
            } else {
              matches.push({
                matchId: `RR-V${r + 1}-M${i + 1}`,
                teamA: { name: a.teamName, form: a.form || 'WWD', record: a.record || '2W-1D-0L', winRate: a.winRate || 75 },
                teamB: { name: b.teamName, form: b.form || 'WWD', record: b.record || '2W-1D-0L', winRate: b.winRate || 75 },
                scoreA: 0,
                scoreB: 0,
                status: 'SCHEDULED',
                winner: null,
              });
            }
          }
          rounds.push({
            name: `Vòng ${r + 1}`,
            matches,
          });
          const last = circle.pop();
          if (last !== undefined) circle.splice(1, 0, last);
        }
      } else {
        // KNOCKOUT
        const n = teams.length;
        let p = 2;
        while (p < n) p *= 2;
        const byes = p - n;

        const round1Matches: any[] = [];
        const advancers: string[] = [];

        for (let i = 0; i < byes; i++) {
          const t = teams[i];
          const matchId = `R1-BYE${i + 1}`;
          round1Matches.push({
            matchId,
            bye: { name: t.teamName, seed: i + 1, form: t.form || 'WWD', record: t.record || '2W-1D-0L', winRate: t.winRate || 75 },
            status: 'BYE',
            winner: t.teamName,
          });
          advancers.push(t.teamName);
        }

        const rest = teams.slice(byes);
        const pairs = Math.floor(rest.length / 2);
        for (let i = 0; i < pairs; i++) {
          const a = rest[i];
          const b = rest[rest.length - 1 - i];
          const matchId = `R1-M${i + 1}`;
          round1Matches.push({
            matchId,
            teamA: { name: a.teamName, seed: byes + i + 1, form: a.form || 'WWD', record: a.record || '2W-1D-0L', winRate: a.winRate || 75 },
            teamB: { name: b.teamName, seed: n - i, form: b.form || 'WWD', record: b.record || '2W-1D-0L', winRate: b.winRate || 75 },
            scoreA: 0,
            scoreB: 0,
            status: 'SCHEDULED',
            winner: null,
          });
          advancers.push(`Thắng ${matchId}`);
        }

        rounds.push({
          name: roundName(p),
          matches: round1Matches,
        });

        let remaining = p / 2;
        let roundIdx = 2;
        let slots = advancers;
        while (remaining >= 2) {
          const matches: any[] = [];
          const next: string[] = [];
          for (let i = 0; i + 1 < slots.length; i += 2) {
            const matchId = `R${roundIdx}-M${Math.floor(i / 2) + 1}`;
            matches.push({
              matchId,
              teamA: { name: slots[i], tbd: true },
              teamB: { name: slots[i + 1], tbd: true },
              scoreA: 0,
              scoreB: 0,
              status: 'TBD',
              winner: null,
            });
            next.push(`Thắng ${matchId}`);
          }
          rounds.push({
            name: roundName(remaining),
            matches,
          });
          slots = next;
          remaining = Math.floor(remaining / 2);
          roundIdx++;
        }
      }

      const bracket = {
        tournamentId: tournament.id,
        title: tournament.title,
        drawnAt: new Date().toISOString(),
        method: 'SEEDED_REGISTRATION',
        teamCount: teams.length,
        rounds,
      };

      tournament.bracketJson = JSON.stringify(bracket);
      tournament.hasBracket = true;
      saveStore(store);

      return jsonResponse({
        message: `Bốc thăm chia nhánh thành công cho ${teams.length} đội!`,
        bracket,
      });
    }

    if (sub === 'simulate-results' && method === 'POST') {
      if (!tournament.bracketJson) {
        return jsonResponse({ message: 'Giải đấu chưa bốc thăm chia nhánh.' }, 400);
      }
      const nextStageOnly = query.get('nextStageOnly') === 'true';
      const bracket = JSON.parse(tournament.bracketJson);
      const rounds: any[] = Array.isArray(bracket.rounds) ? bracket.rounds : [];
      let simulatedCount = 0;
      let lastStage = '';
      let champion = '';

      const advanceWinner = (matchId: string, winnerName: string) => {
        const marker = `Thắng ${matchId}`;
        for (const r of rounds) {
          for (const m of r.matches || []) {
            if (m.teamA?.name === marker) {
              m.teamA = { ...m.teamA, name: winnerName, tbd: false };
            }
            if (m.teamB?.name === marker) {
              m.teamB = { ...m.teamB, name: winnerName, tbd: false };
            }
            if (m.status === 'TBD' && m.teamA?.name && !m.teamA?.tbd && m.teamB?.name && !m.teamB?.tbd) {
              m.status = 'UPCOMING';
            }
          }
        }
      };

      for (const r of rounds) {
        const playable = (r.matches || []).filter(
          (m: any) =>
            m.status !== 'COMPLETED' &&
            m.teamA?.name &&
            !m.teamA?.tbd &&
            m.teamB?.name &&
            !m.teamB?.tbd
        );
        if (playable.length === 0) continue;

        lastStage = r.name || '';
        for (const m of playable) {
          let sA = Math.floor(Math.random() * 4) + 1;
          let sB = Math.floor(Math.random() * 4);
          if (sA === sB) sA += 1;
          const winnerName = sA > sB ? m.teamA.name : m.teamB.name;
          m.scoreA = sA;
          m.scoreB = sB;
          m.status = 'COMPLETED';
          m.winner = winnerName;
          advanceWinner(m.matchId, winnerName);
          simulatedCount++;
          champion = winnerName;
        }
        if (nextStageOnly) break;
      }

      const allDone = rounds.length > 0 && rounds.every((r) => (r.matches || []).every((m: any) => m.status === 'COMPLETED'));
      if (allDone) {
        tournament.status = 'COMPLETED';
      }
      tournament.bracketJson = JSON.stringify(bracket);
      saveStore(store);

      return jsonResponse({
        message:
          simulatedCount > 0
            ? nextStageOnly
              ? `Đã giả lập xong ${simulatedCount} trận thuộc ${lastStage || 'vòng đấu'}!`
              : `Đã giả lập xong toàn bộ ${simulatedCount} trận đấu! Nhà vô địch: ${champion}`
            : 'Tất cả các vòng đấu đã hoàn thành kết quả.',
        simulated: simulatedCount,
        champion,
        stage: lastStage,
        completed: allDone,
        bracket,
      });
    }
  }

  // 5. Matchmaking & Community
  if (path === '/api/v1/community/matchmaking-posts') {
    if (method === 'GET') {
      return jsonResponse(store.matchmakingPosts);
    }
    if (method === 'POST') {
      const currentUser = getCurrentOfflineUser(store);
      const created = {
        id: Date.now(),
        postType: body.postType || 'MATCH',
        neededPosition: body.neededPosition || undefined,
        neededCount: body.neededCount || undefined,
        teamName: body.teamName || currentUser?.currentClub || 'FC Đà Nẵng Warriors',
        captainName: body.captainName || currentUser?.fullName || 'Nguyễn Văn Cầu Thủ',
        captainPhone: body.captainPhone || currentUser?.phone || '0912345678',
        reputationScore: 98,
        pitchName: body.pitchName || 'Cụm Sân Bóng Đá Đại Nắng',
        address: body.address || 'Quận Hải Châu, Đà Nẵng',
        matchTime: body.matchTime || '19:30 Tối nay',
        pitchType: body.pitchType || 'SAN_7',
        paymentModel: body.paymentModel || 'SPLIT_EQUAL',
        estimatedFee: Number(body.estimatedFee ?? 50000),
        matchStyle: body.matchStyle || 'DUONG_SINH',
        ageGroup: body.ageGroup || 'U25_U35',
        homeKitColor: body.homeKitColor || 'Đỏ',
        refereeOption: body.refereeOption || 'TU_BAT',
        waterOption: body.waterOption || 'CAM_THUNG',
        eloRating: Number(body.eloRating ?? currentUser?.eloRating ?? 1200),
        isDirectInvite: Boolean(body.isDirectInvite),
        invitedContact: body.invitedContact || undefined,
        note: body.note || 'Giao lưu vui vẻ, fairplay đúng giờ.',
        status: 'OPEN',
        createdAt: new Date().toISOString(),
      };
      store.matchmakingPosts.unshift(created);
      if (created.isDirectInvite && created.invitedContact) {
        if (!store.notifications) store.notifications = [];
        store.notifications.unshift({
          id: Date.now() + 1,
          targetRole: 'PLAYER',
          targetEmail: created.invitedContact.includes('@') ? created.invitedContact : null,
          title: `🎯 Lời mời thi đấu giao hữu từ ${created.teamName}`,
          message: `${created.teamName} đã gửi lời mời giao hữu đích danh cho bạn tại ${created.pitchName} (${created.matchTime}). Bấm để xem chi tiết và nhận kèo!`,
          type: 'MATCH_INVITE',
          link: `/?tab=matchmaking&matchId=${created.id}`,
          read: false,
          createdAt: new Date().toISOString(),
        });
      }
      saveStore(store);
      return jsonResponse(created, 201);
    }
  }

  const acceptMatchmaking = path.match(/^\/api\/v1\/community\/matchmaking-posts\/([^/]+)\/accept$/);
  if (acceptMatchmaking) {
    const mid = Number(acceptMatchmaking[1]);
    const post = store.matchmakingPosts.find((p) => Number(p.id) === mid);
    if (post) {
      post.status = 'MATCHED';
      post.opponentTeam = body.opponentTeam || 'FC Đối Thủ Đà Nẵng';
      post.opponentPhone = body.opponentPhone || '0912345678';
      post.awayKitColor = body.awayKitColor || 'Xanh dương';
      saveStore(store);
    }
    return jsonResponse(post || { status: 'MATCHED' });
  }

  const completeMatchmaking = path.match(/^\/api\/v1\/community\/matchmaking-posts\/([^/]+)\/complete$/);
  if (completeMatchmaking) {
    const mid = Number(completeMatchmaking[1]);
    const post = store.matchmakingPosts.find((p) => Number(p.id) === mid);
    const scoreA = Math.max(0, Number(body.scoreA ?? 0));
    const scoreB = Math.max(0, Number(body.scoreB ?? 0));
    let eloChangeA = 5;
    let eloChangeB = 5;
    if (scoreA > scoreB) {
      eloChangeA = 25;
      eloChangeB = -18;
    } else if (scoreB > scoreA) {
      eloChangeA = -18;
      eloChangeB = 25;
    }
    if (post) {
      post.status = 'COMPLETED';
      post.isCompleted = true;
      post.scoreA = scoreA;
      post.scoreB = scoreB;
      post.eloChangeA = eloChangeA;
      post.eloChangeB = eloChangeB;
      post.completedAt = new Date().toISOString();
      saveStore(store);
    }
    return jsonResponse({
      message: 'Xác nhận kết quả trận đấu thành công!',
      post: post || { status: 'COMPLETED' },
      eloChangeA,
      eloChangeB,
    });
  }

  if (path === '/api/v1/community/players/leaderboard') {
    return jsonResponse([
      { rank: 1, teamName: 'FC Duy Tân', played: 5, won: 4, drawn: 0, lost: 1, winRate: 80, form: 'WWLWW', record: '4-0-1' },
      { rank: 2, teamName: 'FC Hòa Xuân', played: 4, won: 3, drawn: 0, lost: 1, winRate: 75, form: 'WLWW', record: '3-0-1' },
      { rank: 3, teamName: 'Sơn Trà FC', played: 4, won: 2, drawn: 2, lost: 0, winRate: 50, form: 'DWDW', record: '2-2-0' },
      { rank: 4, teamName: 'FC Kiến Trúc ĐN', played: 4, won: 2, drawn: 1, lost: 1, winRate: 50, form: 'LWDW', record: '2-1-1' },
    ]);
  }

  if (path.startsWith('/api/v1/community/reviews')) {
    if (method === 'POST') {
      const rev = { id: Date.now(), ...body, createdAt: new Date().toISOString() };
      store.reviews.unshift(rev);
      saveStore(store);
      return jsonResponse(rev, 201);
    }
    return jsonResponse({ averageStars: 4.9, totalReviews: 18, onTimeRate: 96, fairPlayRate: 98, reviews: store.reviews });
  }

  // 6. Clubs, Chat, Canteen, Notifications, Admin
  if (path === '/api/v1/clubs/discover') {
    const q = (query.get('query') || '').trim().toLowerCase();
    const list = store.clubs
      .filter((c: any) => {
        if (!q) return true;
        return (
          String(c.inviteCode || '').toLowerCase().includes(q) ||
          (c.name || '').toLowerCase().includes(q) ||
          (c.area || '').toLowerCase().includes(q) ||
          (c.description || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
    return jsonResponse(list);
  }

  if (path === '/api/v1/clubs/join-by-code' && method === 'POST') {
    const cid = body.clubId != null ? Number(body.clubId) : null;
    const code = String(body.inviteCode || '').trim().toUpperCase();
    const club = cid
      ? store.clubs.find((c: any) => Number(c.id) === cid)
      : store.clubs.find((c: any) => String(c.inviteCode || '').toUpperCase() === code);
    if (!club) {
      return jsonResponse({ message: 'Không tìm thấy CLB tương ứng.' }, 404);
    }
    return jsonResponse({
      message: `Đã gửi yêu cầu gia nhập CLB "${club.name}". Vui lòng chờ đội trưởng duyệt.`,
      clubName: club.name,
    });
  }

  if (path === '/api/v1/clubs/mine' || path === '/api/v1/clubs') {
    if (method === 'POST') {
      const currentUser = getCurrentOfflineUser(store);
      const newId = Date.now();
      const code = `TZ${String(newId).slice(-4).padStart(4, '0')}`;
      const creatorName = currentUser?.fullName || 'Đội Trưởng';
      const creatorEmail = currentUser?.email || '';
      const club = {
        id: newId,
        inviteCode: code,
        ownerName: creatorName,
        ownerEmail: creatorEmail,
        memberCount: 1,
        memberList: [
          {
            email: creatorEmail,
            name: creatorName,
            phone: currentUser?.phone || '',
            isRepresentative: true,
            status: 'APPROVED',
          },
        ],
        members: [],
        galleryUrls: [],
        galleryItems: [],
        pendingMembers: [],
        canManage: true,
        ...body,
      };
      store.clubs.unshift(club);
      saveStore(store);
      return jsonResponse({ message: 'Tạo CLB thành công', club }, 201);
    }
    if (path === '/api/v1/clubs/mine') {
      const currentUser = getCurrentOfflineUser(store);
      const email = (currentUser?.email || '').toLowerCase().trim();
      const offlineList = store.clubs.filter((c) => Number(c.id) !== 1);
      if (offlineList.length === 0 && email && typeof window !== 'undefined') {
        try {
          const cachedRaw = localStorage.getItem(`Turfzone_clubs_v1_${email}`);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            if (Array.isArray(cached) && cached.length > 0) {
              return jsonResponse(cached);
            }
          }
        } catch {
          // ignore
        }
      }
      return jsonResponse(offlineList);
    }
    return jsonResponse(store.clubs);
  }

  const singleClubMatch = path.match(/^\/api\/v1\/clubs\/(\d+)/);
  if (singleClubMatch) {
    const cid = Number(singleClubMatch[1]);
    const club = store.clubs.find((c) => Number(c.id) === cid) || store.clubs[0];
    if (method === 'PUT' && club) {
      Object.assign(club, body);
      saveStore(store);
    }
    return jsonResponse({ message: 'Thành công', club, ...club });
  }

  if (path === '/api/v1/chat/channels') {
    return jsonResponse([
      {
        slug: 'keo-nhanh',
        name: 'Kèo Nhanh Đà Nẵng',
        desc: 'Bắt đối & tìm người thế chỗ SOS trong ngày',
        lastMessage: store.chatMessages[0]?.content || '',
        lastSender: store.chatMessages[0]?.senderName || '',
        lastTime: store.chatMessages[0]?.createdAt || null,
        lastSenderEmail: store.chatMessages[0]?.senderEmail || '',
      },
      {
        slug: 'giai-dau',
        name: 'Bàn Luận Giải Đấu',
        desc: 'Thông báo lịch thi đấu & kết quả giải phủi',
        lastMessage: store.chatMessages[2]?.content || '',
        lastSender: store.chatMessages[2]?.senderName || '',
        lastTime: store.chatMessages[2]?.createdAt || null,
        lastSenderEmail: store.chatMessages[2]?.senderEmail || '',
      },
      {
        slug: 'tim-san',
        name: 'Hỏi Sân Trống Giờ Vàng',
        desc: 'Chủ sân báo ca trống 17h30 - 20h30 tại Đà Nẵng',
        lastMessage: store.chatMessages[1]?.content || '',
        lastSender: store.chatMessages[1]?.senderName || '',
        lastTime: store.chatMessages[1]?.createdAt || null,
        lastSenderEmail: store.chatMessages[1]?.senderEmail || '',
      },
    ]);
  }

  if (path === '/api/v1/chat/conversations') {
    const currentUser = getCurrentOfflineUser(store);
    const myEmail = (currentUser?.email || '').toLowerCase();
    if (!myEmail) return jsonResponse([]);
    const byPartner = new Map<string, any>();
    for (let i = store.chatMessages.length - 1; i >= 0; i--) {
      const m = store.chatMessages[i];
      if (!m?.recipientEmail) continue;
      const sEmail = (m.senderEmail || '').toLowerCase();
      const rEmail = (m.recipientEmail || '').toLowerCase();
      if (sEmail !== myEmail && rEmail !== myEmail) continue;
      const isMine = sEmail === myEmail;
      const partnerEmail = isMine ? m.recipientEmail : m.senderEmail;
      if (!partnerEmail || byPartner.has(partnerEmail.toLowerCase())) continue;
      const partnerUser = store.users.find((u) => u.email.toLowerCase() === partnerEmail.toLowerCase());
      byPartner.set(partnerEmail.toLowerCase(), {
        partnerEmail,
        partnerName: partnerUser?.fullName || (isMine ? partnerEmail : m.senderName || partnerEmail),
        lastMessage: m.content || '',
        lastTime: m.createdAt,
        isMine,
      });
    }
    return jsonResponse(Array.from(byPartner.values()));
  }

  if (path === '/api/v1/chat/unread-count') {
    return jsonResponse({ dm: 0, group: 0, total: 0 });
  }

  if (path === '/api/v1/chat/users/profile') {
    const targetEmail = (query.get('email') || '').trim().toLowerCase();
    const u = store.users.find((x) => x.email.toLowerCase() === targetEmail);
    if (!u) return jsonResponse({ message: 'Không tìm thấy hồ sơ thành viên.' }, 404);
    return jsonResponse({
      name: u.fullName,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      avatar: u.avatar,
      position: u.position,
      level: u.level,
      area: u.area,
      eloRating: u.eloRating ?? 1200,
      currentClub: u.currentClub,
      favoriteSport: u.favoriteSport,
      dominantFoot: u.dominantFoot,
      jerseyNumber: u.jerseyNumber,
      height: u.height,
      weight: u.weight,
      preferredTime: u.preferredTime,
    });
  }

  if (path === '/api/v1/chat/users') {
    const q = (query.get('query') || '').trim().toLowerCase();
    const roleFilter = (query.get('role') || '').trim().toUpperCase();
    const isDiscover = query.get('discover') === 'true';
    const filtered = store.users
      .filter((u) => {
        if (isDiscover && !roleFilter && u.role !== 'PLAYER') return false;
        if (!roleFilter && u.role === 'ADMIN') return false;
        if (roleFilter && u.role !== roleFilter) return false;
        if (!q) return true;
        return (
          (u.fullName || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.area || '').toLowerCase().includes(q) ||
          (u.currentClub || '').toLowerCase().includes(q)
        );
      })
      .slice(0, isDiscover ? 500 : 20)
      .map((u) => ({
        name: u.fullName,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        avatar: u.avatar,
        position: u.position,
        level: u.level,
        area: u.area,
        eloRating: u.eloRating ?? 1200,
        currentClub: u.currentClub,
        favoriteSport: u.favoriteSport,
        dominantFoot: u.dominantFoot,
        jerseyNumber: u.jerseyNumber,
        height: u.height,
        weight: u.weight,
        preferredTime: u.preferredTime,
      }));
    return jsonResponse(filtered);
  }

  if (path === '/api/v1/chat/messages') {
    if (method === 'POST') {
      const currentUser = getCurrentOfflineUser(store);
      const msg = {
        id: Date.now(),
        channel: body.channel || 'keo-nhanh',
        recipientEmail: body.recipientEmail || null,
        senderEmail: currentUser?.email || 'player@Turfzone.vn',
        senderName: currentUser?.fullName || 'Nguyễn Văn Cầu Thủ',
        senderRole: currentUser?.role || 'PLAYER',
        content: body.content || '',
        pinned: false,
        createdAt: new Date().toISOString(),
      };
      store.chatMessages.push(msg);
      saveStore(store);
      return jsonResponse(msg, 201);
    }
    const ch = query.get('channel');
    const list = ch ? store.chatMessages.filter((m) => m.channel === ch) : store.chatMessages;
    return jsonResponse(list);
  }

  if (path.startsWith('/api/v1/chat-groups')) {
    return jsonResponse(store.chatGroups);
  }

  if (path.startsWith('/api/v1/canteen/items')) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const sellMatch = path.match(/^\/api\/v1\/canteen\/items\/([^/]+)\/sell$/);
    const itemMatch = path.match(/^\/api\/v1\/canteen\/items\/([^/]+)$/);

    if (method === 'POST' && sellMatch) {
      const id = Number(sellMatch[1]);
      const qty = Math.max(1, Number(body?.qty ?? 1));
      const item = store.canteenItems.find((it) => Number(it.id) === id);
      if (!item) return jsonResponse({ message: 'Không tìm thấy món này.' }, 400);
      const stock = Number(item.stock ?? 0);
      if (stock < qty) {
        return jsonResponse({ message: `Tồn kho không đủ (còn ${stock}).` }, 400);
      }
      if (!item.soldDate || String(item.soldDate).slice(0, 10) !== todayIso) {
        item.soldDate = new Date().toISOString();
        item.soldToday = 0;
      }
      item.stock = stock - qty;
      item.soldToday = Number(item.soldToday ?? 0) + qty;
      saveStore(store);
      return jsonResponse(item);
    }

    if (method === 'PUT' && itemMatch) {
      const id = Number(itemMatch[1]);
      const item = store.canteenItems.find((it) => Number(it.id) === id);
      if (!item) return jsonResponse({ message: 'Không tìm thấy món này.' }, 400);
      if (body?.name !== undefined) {
        const trimmed = String(body.name).trim();
        if (!trimmed) return jsonResponse({ message: 'Tên món không được để trống.' }, 400);
        item.name = trimmed;
      }
      if (body?.price !== undefined && body.price !== '') {
        const price = Number(body.price);
        if (!Number.isFinite(price) || price <= 0) {
          return jsonResponse({ message: 'Giá bán phải là số lớn hơn 0.' }, 400);
        }
        item.price = Math.round(price);
      }
      if (body?.stock !== undefined && body.stock !== '') {
        const stock = Number(body.stock);
        if (!Number.isFinite(stock) || stock < 0) {
          return jsonResponse({ message: 'Tồn kho phải là số nguyên không âm (>= 0).' }, 400);
        }
        item.stock = Math.round(stock);
      }
      if (body?.unit !== undefined) item.unit = String(body.unit).trim();
      saveStore(store);
      return jsonResponse(item);
    }

    if (method === 'DELETE' && itemMatch) {
      const id = Number(itemMatch[1]);
      const idx = store.canteenItems.findIndex((it) => Number(it.id) === id);
      if (idx === -1) return jsonResponse({ message: 'Không tìm thấy món này.' }, 400);
      store.canteenItems.splice(idx, 1);
      saveStore(store);
      return jsonResponse({ message: 'Đã xoá món.', id });
    }

    if (method === 'POST') {
      const item = {
        id: Date.now(),
        pitchId: Number(body?.pitchId ?? 1),
        ownerId: Number(body?.ownerId ?? 1),
        name: String(body?.name ?? '').trim(),
        unit: body?.unit ? String(body.unit).trim() : '',
        price: Number(body?.price ?? 0),
        stock: Math.max(0, Number(body?.stock ?? 0)),
        soldToday: 0,
        soldDate: new Date().toISOString(),
      };
      store.canteenItems.push(item);
      saveStore(store);
      return jsonResponse(item, 201);
    }

    const pitchFilter = query.get('pitchId');
    const items = pitchFilter
      ? store.canteenItems.filter((it) => !it.pitchId || Number(it.pitchId) === Number(pitchFilter))
      : store.canteenItems;
    const normalized = items.map((it) => ({
      ...it,
      soldToday: it.soldDate && String(it.soldDate).slice(0, 10) === todayIso ? Number(it.soldToday ?? 0) : 0,
    }));
    return jsonResponse(normalized);
  }

  if (path.startsWith('/api/v1/notifications')) {
    return jsonResponse(store.notifications);
  }

  if (path === '/api/v1/admin/users/pending-owners' && method === 'GET') {
    const pending = store.users.filter(
      (u) => String(u.role || '').toUpperCase() === 'OWNER' && u.approvalStatus === 'PENDING_APPROVAL'
    );
    return jsonResponse(pending);
  }

  const deleteAdminUserMatch = path.match(/^\/api\/v1\/admin\/users\/(\d+)$/);
  if (deleteAdminUserMatch && method === 'DELETE') {
    const targetId = Number(deleteAdminUserMatch[1]);
    const idx = store.users.findIndex((u) => Number(u.id) === targetId);
    if (idx === -1) {
      return jsonResponse({ message: 'Không tìm thấy người dùng #' + targetId + '.' }, 400);
    }
    const target = store.users[idx];
    if (String(target.role || '').toUpperCase() === 'ADMIN') {
      const adminCount = store.users.filter((u) => String(u.role || '').toUpperCase() === 'ADMIN').length;
      if (adminCount <= 1) {
        return jsonResponse({ message: 'Không thể xóa quản trị viên cuối cùng.' }, 400);
      }
    }
    store.users.splice(idx, 1);
    return jsonResponse({ message: 'Đã xóa tài khoản ' + (target.email || '#' + targetId) + '.', id: targetId });
  }

  if (path === '/api/v1/admin/users' && method === 'GET') {
    const page = Math.max(0, Number(query.get('page') || 0));
    const size = Math.max(1, Math.min(200, Number(query.get('size') || 20)));
    const kw = (query.get('q') || '').trim().toLowerCase();
    const roleFilter = (query.get('role') || '').trim().toUpperCase();

    const countByRole: Record<string, number> = {};
    for (const u of store.users) {
      const r = String(u.role || 'PLAYER').toUpperCase();
      countByRole[r] = (countByRole[r] || 0) + 1;
    }

    const filtered = store.users.filter((u) => {
      const r = String(u.role || '').toUpperCase();
      if (roleFilter && r !== roleFilter) return false;
      if (!kw) return true;
      const hay = `${u.fullName || ''} ${u.email || ''} ${u.phone || ''} ${u.level || ''} ${u.area || ''}`.toLowerCase();
      return hay.includes(kw);
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / size));
    const safePage = Math.min(page, totalPages - 1);
    const content = filtered.slice(safePage * size, safePage * size + size);

    return jsonResponse({
      content,
      total,
      totalPages,
      page: safePage,
      size,
      countByRole,
    });
  }

  if (/^\/api\/v1\/admin\/users\/\d+\/detail$/.test(path) && method === 'GET') {
    const uid = Number(path.split('/')[4]);
    const target = store.users.find((u) => Number(u.id) === uid) || null;
    const userBookings = store.bookings.filter((b) => Number(b.userId) === uid || (target && b.customerEmail === target.email));
    const userPosts = store.matchmakingPosts.filter((p) => Number(p.userId) === uid || (target && p.authorEmail === target.email));
    return jsonResponse({ user: target, bookings: userBookings, posts: userPosts });
  }

  if (/^\/api\/v1\/admin\/users\/\d+\/status$/.test(path) && method === 'PATCH') {
    const uid = Number(path.split('/')[4]);
    const target = store.users.find((u) => Number(u.id) === uid);
    if (!target) {
      return jsonResponse({ message: 'Không tìm thấy người dùng.' }, 404);
    }
    target.enabled = Boolean(body.enabled);
    saveStore(store);
    return jsonResponse({
      message: target.enabled
        ? `Đã mở khóa tài khoản ${target.email}.`
        : `Đã khóa tài khoản ${target.email}.`,
      user: target,
    });
  }

  if (/^\/api\/v1\/admin\/users\/\d+\/role$/.test(path) && method === 'PATCH') {
    const uid = Number(path.split('/')[4]);
    const target = store.users.find((u) => Number(u.id) === uid);
    if (!target) {
      return jsonResponse({ message: 'Không tìm thấy người dùng.' }, 404);
    }
    const nextRole = String(body.role || '').toUpperCase();
    if (!['PLAYER', 'OWNER', 'ORGANIZER', 'ADMIN'].includes(nextRole)) {
      return jsonResponse({ message: 'Vai trò không hợp lệ.' }, 400);
    }
    target.role = nextRole;
    saveStore(store);
    return jsonResponse({ message: `Đã cập nhật vai trò ${target.email} thành ${nextRole}.`, user: target });
  }

  if (/^\/api\/v1\/admin\/users\/\d+$/.test(path) && method === 'DELETE') {
    const uid = Number(path.split('/')[4]);
    const target = store.users.find((u) => Number(u.id) === uid);
    if (!target) {
      return jsonResponse({ message: 'Không tìm thấy người dùng.' }, 404);
    }
    if (String(target.role || '').toUpperCase() === 'ADMIN') {
      const adminCount = store.users.filter((u) => String(u.role || '').toUpperCase() === 'ADMIN').length;
      if (adminCount <= 1) {
        return jsonResponse({ message: 'Không thể xóa quản trị viên cuối cùng.' }, 400);
      }
    }
    store.users = store.users.filter((u) => Number(u.id) !== uid);
    saveStore(store);
    return jsonResponse({ message: `Đã xóa tài khoản ${target.email}.`, id: uid });
  }

  if (/^\/api\/v1\/admin\/owners\/\d+\/approval$/.test(path) && method === 'PATCH') {
    const uid = Number(path.split('/')[4]);
    const target = store.users.find((u) => Number(u.id) === uid);
    if (!target) {
      return jsonResponse({ message: 'Không tìm thấy chủ sân.' }, 404);
    }
    target.approvalStatus = body.status === 'REJECTED' ? 'REJECTED' : 'APPROVED';
    saveStore(store);
    return jsonResponse({ message: `Đã cập nhật trạng thái duyệt chủ sân ${target.email}.`, user: target });
  }

  if (path === '/api/v1/admin/overview') {
    return jsonResponse({
      totalUsers: store.users.length + 124,
      totalPlayers: 98,
      totalOwners: 18,
      totalOrganizers: 8,
      totalPitches: store.pitches.length,
      totalBookings: store.bookings.length + 340,
      totalRevenue: 86400000,
      activeTournaments: store.tournaments.length,
      openMatchmakingPosts: store.matchmakingPosts.length,
    });
  }

  if (path === '/api/v1/admin/revenue-report') {
    return jsonResponse({
      totalRevenue: 86400000,
      monthlyRevenue: [
        { month: '06/2026', revenue: 12500000, bookings: 48 },
        { month: '07/2026', revenue: 14200000, bookings: 54 },
        { month: '08/2026', revenue: 15800000, bookings: 61 },
        { month: '09/2026', revenue: 13900000, bookings: 52 },
        { month: '10/2026', revenue: 14600000, bookings: 57 },
        { month: '11/2026', revenue: 15400000, bookings: 62 },
      ],
    });
  }

  if (
    path === '/api/v1/auth/forgot-password' ||
    path === '/api/v1/auth/verify-reset-otp' ||
    path === '/api/v1/auth/reset-password'
  ) {
    return jsonResponse(
      {
        message:
          'Không kết nối được tới máy chủ lúc này (máy chủ có thể đang khởi động lại). Vui lòng thử lại sau vài giây.',
      },
      503
    );
  }

  return jsonResponse({ ok: true, message: 'Thành công' });
}

