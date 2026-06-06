import { useEffect } from "react";
import { useToast, setDefaultToastDuration } from "@/components/ui/use-toast";
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast";
import { base44 } from "@/api/base44Client";

export function Toaster() {
  const { toasts } = useToast();

  // Load notification duration setting once on mount
  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "notification_duration" })
      .then(results => {
        if (results?.length > 0) {
          const seconds = parseInt(results[0].value, 10);
          if (!isNaN(seconds) && seconds > 0) {
            setDefaultToastDuration(seconds * 1000);
          }
        }
      })
      .catch(() => {});
  }, []);

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        );
      })}
      <ToastViewport />
    </ToastProvider>
  );
}