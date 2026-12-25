import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: { default: "إيجاد للوساطة العقارية", template: "%s | إيجاد" },
  description: "أرسل مواصفاتك وميزانيتك، ونفرز لك العقارات المطابقة فعلياً في كل مناطق ليبيا.",
};
export const viewport: Viewport = { themeColor: "#46513B" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
