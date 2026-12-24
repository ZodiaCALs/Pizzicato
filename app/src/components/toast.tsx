import { createContext, use, useState, type ReactNode } from 'react';
import { Snackbar } from 'react-native-paper';

const ToastContext = createContext<(message: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  return (
    <ToastContext value={setMessage}>
      {children}
      <Snackbar visible={message !== null} onDismiss={() => setMessage(null)} duration={3500}>
        {message ?? ''}
      </Snackbar>
    </ToastContext>
  );
}

export function useToast(): (message: string) => void {
  return use(ToastContext);
}
