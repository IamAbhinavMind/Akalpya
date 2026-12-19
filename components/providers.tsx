"use client";

import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Tooltip from "@radix-ui/react-tooltip";
import { X } from "@phosphor-icons/react";

interface ToastMessage {
  id: string;
  text: string;
  tone: "default" | "error" | "success";
}

interface ToastContextValue {
  push: (text: string, tone?: ToastMessage["tone"]) => void;
}

const ToastContext = React.createContext<ToastContextValue>({
  push: () => {},
});

export function useToast() {
  return React.useContext(ToastContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  const [toasts, setToasts] = React.useState<ToastMessage[]>([]);

  const push = React.useCallback((text: string, tone: ToastMessage["tone"] = "default") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider delayDuration={250}>
        <ToastContext.Provider value={{ push }}>
          {children}
          <div
            aria-live="polite"
            className="no-print pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2"
          >
            {toasts.map((toast) => (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex items-center gap-3 rounded-sm border px-3.5 py-2.5 text-[13px] transition-all duration-150 ${
                  toast.tone === "error"
                    ? "border-red-pen bg-warn text-red-pen"
                    : toast.tone === "success"
                      ? "border-approved bg-surface text-approved"
                      : "border-ink bg-surface text-ink"
                }`}
              >
                <span>{toast.text}</span>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                  className="text-ink-muted hover:text-ink"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </ToastContext.Provider>
      </Tooltip.Provider>
    </QueryClientProvider>
  );
}
