import type { ReactNode } from "react";

export function AuthMessage({
  tone,
  id,
  children,
}: {
  tone: "error" | "info" | "success";
  id?: string;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      className={`auth-message auth-message-${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
