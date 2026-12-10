import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "抖店全链路运营工作台",
  description: "多店铺经营与团队协作 SaaS 工作台"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
