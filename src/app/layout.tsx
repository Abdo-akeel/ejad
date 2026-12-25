import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";

const trial = () => process.env.TRIAL === "1";
export const generateMetadata = (): Metadata => ({
  title: { default: "إيجاد للوساطة العقارية", template: "%s | إيجاد" },
  description: "أرسل مواصفاتك وميزانيتك، ونفرز لك العقارات المطابقة فعلياً في كل مناطق ليبيا.",
  ...(trial() && { robots: { index: false, follow: false } }),
});
export const viewport: Viewport = { themeColor: "#46513B" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        {trial() && <p className="bg-ink px-4 py-1.5 text-center text-sm text-white">نسخة تجريبية. لا تدخل بيانات عملاء حقيقيين.</p>}
        {children}
      </body>
    </html>
  );
}
