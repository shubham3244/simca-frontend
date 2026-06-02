import { RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ConfirmProvider } from '../components/ui/ConfirmDialog';
import { useSessionBootstrap } from '../features/auth/hooks/useSessionBootstrap';
import { router } from '../router';

function App() {
  useSessionBootstrap();
  return (
    <ConfirmProvider>
      <RouterProvider router={router} />
      <Toaster position="top-right" richColors closeButton />
    </ConfirmProvider>
  );
}

export default App;
