import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { WorkbenchPage } from './pages/WorkbenchPage.jsx';

function RootView() {
  const { isAuthenticated, initializing } = useAuth();

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F5]">
        <div className="rounded-md border border-[#E4E4E0] bg-white px-4 py-2.5 font-mono text-xs text-[#5C5C57]">
          Loading Hookbench...
        </div>
      </div>
    );
  }

  return isAuthenticated ? <WorkbenchPage /> : <AuthPage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <RootView />
      </AuthProvider>
    </ErrorBoundary>
  );
}
