'use client';

import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import SwipeToast from './SwipeToast';
import type { ToastItemData } from './toast.types';

const variants = {
  success: { Icon: CheckCircle2, color: '#10b981' },
  warning: { Icon: AlertTriangle, color: '#f59e0b' },
  error: { Icon: AlertCircle, color: '#f43f5e' },
  info: { Icon: Info, color: '#0ea5e9' },
};

export function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastItemData;
  onDismiss: (id: string) => void;
}) {
  const { Icon, color } = variants[toast.type];
  return (
    <SwipeToast
      inline
      closeButton
      pauseOnHover
      title={toast.title || toast.type.charAt(0).toUpperCase() + toast.type.slice(1)}
      description={toast.message}
      icon={<Icon size={20} color={color} />}
      background="hsl(var(--card))"
      color="hsl(var(--foreground))"
      fuseColor={color}
      duration={toast.duration}
      className="pointer-events-auto"
      onClose={() => onDismiss(toast.id)}
    />
  );
}
