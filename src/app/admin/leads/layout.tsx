import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import "./leads.css";

// Bagian "Leads Chat": tampilan mengikuti dashboard extension MS Leads Tracker (font Manrope, kanvas hangat).
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = { title: "Leads Chat" };

export default function LeadsLayout({ children }: { children: React.ReactNode }) {
  return <div className={`lt ${manrope.variable}`}>{children}</div>;
}
