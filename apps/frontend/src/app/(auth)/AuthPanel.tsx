import { createPortal } from 'react-dom';
import LoadingScreen from '@/components/ui/loading-screen';

export default function AuthPanel({
  children,
  submitting,
}: {
  children: React.ReactNode;
  submitting: boolean;
}) {
  return (
    <>
      {submitting && createPortal(<LoadingScreen />, document.body)}
      <div className="auth-form">{children}</div>
    </>
  );
}
