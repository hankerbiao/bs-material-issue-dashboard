import type { ReactNode } from "react";
import { Toaster, toast } from "@/components/ui/toaster";

type ToastTone = "success" | "error" | "info";

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Toaster position="bottom-right" closeButton hairline />
    </>
  );
}

const api = {
  push(tone: ToastTone, title: string, description?: string) {
    if (tone === "success") toast.success(title, { description });
    else if (tone === "error") toast.error(title, { description });
    else toast.info(title, { description });
  },
};

export function useToast() {
  return api;
}
