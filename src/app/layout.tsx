import type { Metadata } from "next";
import type { ReactNode } from "react";

import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "AI 교육, 오늘",
    template: "%s | AI 교육, 오늘",
  },
  description:
    "AI와 디지털 기술의 변화를 국내 기사로 읽고, 교육에 던지는 질문을 함께 생각합니다.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ko">
      <body>
        <a className="skip-link" href="#main-content">
          본문 바로가기
        </a>
        {children}
      </body>
    </html>
  );
}
