import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router';
import { App } from '../ui/App';
import { RouteBoundary } from '../ui/ErrorBoundary';

// The workspace (and its canvas library) is only downloaded when someone opens it.
const WorkspaceRoutes = lazy(() => import('./WorkspaceRoutes'));

function Landing({ page }: { page?: 'about' }) {
  const navigate = useNavigate();
  return <App page={page} onEnterWorkspace={(to) => navigate(to ?? '/dashboard')} />;
}

export function Root() {
  return (
    <BrowserRouter>
      <RouteBoundary>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/about" element={<Landing page="about" />} />
        <Route
          path="/*"
          element={
            <Suspense fallback={<p style={{ padding: 24 }}>Loading workspace...</p>}>
              <WorkspaceRoutes />
            </Suspense>
          }
        />
      </Routes>
      </RouteBoundary>
    </BrowserRouter>
  );
}
