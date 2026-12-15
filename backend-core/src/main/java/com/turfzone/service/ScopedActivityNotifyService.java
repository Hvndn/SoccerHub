package com.turfzone.service;

import com.turfzone.model.*;
import com.turfzone.repository.BookingRepository;
import com.turfzone.repository.ChatMessageRepository;
import com.turfzone.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.*;

/**
 * Gửi thông báo phạm vi hẹp (chỉ người liên quan trong giải đấu hoặc lịch đặt sân mới thấy)
 * đồng thời tới cả Biểu tượng Chuông (Notification) và Tin nhắn riêng (Chat DM).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ScopedActivityNotifyService {

    private final NotificationService notificationService;
    private final ChatMessageRepository chatMessageRepository;
    private final UserRepository userRepository;
    private final BookingRepository bookingRepository;

    /** Gửi chuông + DM cho tất cả đội trưởng trong phạm vi 1 giải đấu. */
    public void notifyTournamentParticipants(Tournament t, User actor, String title, String message, String type) {
        if (t == null || t.getTeams() == null) return;
        try {
            Set<String> emails = new LinkedHashSet<>();
            for (TournamentTeamEntry team : t.getTeams()) {
                if (team.getCaptainEmail() != null && !team.getCaptainEmail().isBlank()) {
                    emails.add(team.getCaptainEmail().trim().toLowerCase());
                }
            }
            String link = "/?tab=tournaments&tournamentId=" + t.getId();
            dispatchToEmails(emails, actor, title, message, type, link);
        } catch (Exception e) {
            log.warn("Lỗi gửi thông báo phạm vi giải {}: {}", t.getId(), e.getMessage());
        }
    }

    /** Gửi chuông + DM cho riêng 1 đội trong giải đấu (theo tên đội). */
    public void notifyTournamentTeam(Tournament t, User actor, String teamName, String title, String message, String type) {
        if (t == null || t.getTeams() == null || teamName == null) return;
        try {
            Set<String> emails = new LinkedHashSet<>();
            for (TournamentTeamEntry team : t.getTeams()) {
                if (team.getTeamName() != null
                        && team.getTeamName().equalsIgnoreCase(teamName.trim())
                        && team.getCaptainEmail() != null
                        && !team.getCaptainEmail().isBlank()) {
                    emails.add(team.getCaptainEmail().trim().toLowerCase());
                }
            }
            String link = "/?tab=tournaments&tournamentId=" + t.getId();
            dispatchToEmails(emails, actor, title, message, type, link);
        } catch (Exception e) {
            log.warn("Lỗi gửi thông báo đội {} trong giải {}: {}", teamName, t.getId(), e.getMessage());
        }
    }

    /** Gửi chuông + DM cho khách hàng của 1 đơn đặt sân cụ thể. */
    public void notifyBookingCustomer(Booking b, User actor, String title, String message, String type) {
        if (b == null || b.getCustomerPhone() == null || b.getCustomerPhone().isBlank()) return;
        try {
            Set<String> emails = resolveEmailsByPhone(b.getCustomerPhone());
            dispatchToEmails(emails, actor, title, message, type, "/?tab=schedule");
        } catch (Exception e) {
            log.warn("Lỗi gửi thông báo booking {}: {}", b.getId(), e.getMessage());
        }
    }

    /** Gửi chuông + DM cho các khách đang có lịch đặt sân từ hôm nay trở đi tại cụm sân bị thay đổi. */
    public void notifyPitchUpcomingCustomers(Long pitchId, User actor, String title, String message, String type) {
        if (pitchId == null) return;
        try {
            String today = LocalDate.now().toString();
            List<Booking> list = bookingRepository.findByPitchId(pitchId);
            Set<String> emails = new LinkedHashSet<>();
            for (Booking b : list) {
                if (b.getBookingDate() != null && b.getBookingDate().compareTo(today) >= 0
                        && ("BOOKED".equalsIgnoreCase(b.getStatus()) || "PLAYING".equalsIgnoreCase(b.getStatus()))
                        && b.getCustomerPhone() != null && !b.getCustomerPhone().isBlank()) {
                    emails.addAll(resolveEmailsByPhone(b.getCustomerPhone()));
                }
            }
            dispatchToEmails(emails, actor, title, message, type, "/?tab=schedule");
        } catch (Exception e) {
            log.warn("Lỗi gửi thông báo khách tại sân {}: {}", pitchId, e.getMessage());
        }
    }

    private Set<String> resolveEmailsByPhone(String phone) {
        Set<String> emails = new LinkedHashSet<>();
        String cleanPhone = phone.trim();
        for (User u : userRepository.findUsersByPhone(cleanPhone)) {
            if (u.getEmail() != null && !u.getEmail().isBlank()) {
                emails.add(u.getEmail().trim().toLowerCase());
            }
        }
        return emails;
    }

    private void dispatchToEmails(Set<String> emails, User actor, String title, String message, String type, String link) {
        if (emails.isEmpty()) return;
        String senderEmail = actor != null && actor.getEmail() != null
                ? actor.getEmail().trim().toLowerCase()
                : "system@turfzone.vn";
        String senderName = actor != null && actor.getFullName() != null && !actor.getFullName().isBlank()
                ? actor.getFullName()
                : "Thông Báo Hệ Thống";
        String senderRole = actor != null && actor.getRole() != null
                ? actor.getRole().name()
                : "ADMIN";

        String chatContent = "[" + title + "] " + message;
        if (chatContent.length() > 495) {
            chatContent = chatContent.substring(0, 492) + "...";
        }

        for (String targetEmail : emails) {
            if (targetEmail.equalsIgnoreCase(senderEmail)) continue;

            // 1. Gửi tới Biểu tượng Chuông thông báo (đích danh)
            notificationService.notify("PLAYER", targetEmail, title, message, type, link);

            // 2. Gửi Tin nhắn riêng (DM) — chỉ người trong phạm vi mới thấy
            String recipientName = userRepository.findByEmail(targetEmail)
                    .map(u -> u.getFullName() != null && !u.getFullName().isBlank() ? u.getFullName() : targetEmail)
                    .orElse(targetEmail);

            chatMessageRepository.save(ChatMessage.builder()
                    .senderName(senderName)
                    .senderEmail(senderEmail)
                    .senderRole(senderRole)
                    .recipientEmail(targetEmail)
                    .recipientName(recipientName)
                    .channel("general")
                    .content(chatContent)
                    .build());
        }
    }
}
