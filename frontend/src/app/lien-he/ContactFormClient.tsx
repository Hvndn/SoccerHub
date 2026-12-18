"use client";

import React, { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";

export default function ContactFormClient() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [need, setNeed] = useState("Đặt sân / Hỗ trợ lịch đặt");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
        <div className="flex items-center gap-2 text-emerald-800 font-bold text-base">
          <CheckCircle2 className="w-5 h-5" />
          <span>Đã tiếp nhận yêu cầu liên hệ</span>
        </div>
        <p className="text-[14px] text-emerald-900 leading-relaxed">
          Cảm ơn <strong>{name}</strong>. Đội ngũ Turfzone sẽ liên hệ qua số <strong>{phone}</strong> trong thời gian sớm nhất.
        </p>
        <button
          type="button"
          onClick={() => {
            setSubmitted(false);
            setName("");
            setPhone("");
            setMessage("");
          }}
          className="px-4 py-2 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-[13px] font-semibold cursor-pointer hover:bg-emerald-100"
        >
          Gửi yêu cầu khác
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="contact-name" className="block text-[13px] font-semibold text-slate-700 mb-1">
            Họ và tên
          </label>
          <input
            id="contact-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nguyễn Văn An"
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
          />
        </div>
        <div>
          <label htmlFor="contact-phone" className="block text-[13px] font-semibold text-slate-700 mb-1">
            Số điện thoại
          </label>
          <input
            id="contact-phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0905 123 456"
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
          />
        </div>
      </div>

      <div>
        <label htmlFor="contact-need" className="block text-[13px] font-semibold text-slate-700 mb-1">
          Nhu cầu hỗ trợ
        </label>
        <select
          id="contact-need"
          value={need}
          onChange={(e) => setNeed(e.target.value)}
          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
        >
          <option value="Đặt sân / Hỗ trợ lịch đặt">Đặt sân / Hỗ trợ lịch đặt</option>
          <option value="Hợp tác mở cụm sân đối tác">Hợp tác mở cụm sân đối tác</option>
          <option value="Tổ chức giải đấu phong trào">Tổ chức giải đấu phong trào</option>
          <option value="Hỗ trợ thanh toán VietQR & hoàn cọc">Hỗ trợ thanh toán VietQR &amp; hoàn cọc</option>
        </select>
      </div>

      <div>
        <label htmlFor="contact-message" className="block text-[13px] font-semibold text-slate-700 mb-1">
          Nội dung chi tiết
        </label>
        <textarea
          id="contact-message"
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Nhập thông tin sân, khung giờ hoặc nội dung cần hỗ trợ"
          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
        />
      </div>

      <button
        type="submit"
        className="px-5 py-2.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer"
      >
        <Send className="w-4 h-4" />
        <span>Gửi Yêu Cầu Liên Hệ</span>
      </button>
    </form>
  );
}
