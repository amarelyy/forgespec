import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router';
import type { User } from '../index';
import { api } from '../ui/api';
import { AuthDialog, AuthMode } from '../ui/AuthDialog';
import { SessionContext } from './context';
import { Dashboard } from './Dashboard';
import { Library } from './Library';
import { ProjectGate, ProjectsProvider } from './projects';
import { Settings } from './Settings';
import { Shell } from './Shell';
import { History } from './History';
import { SubAssemblies } from './SubAssemblies';
import { Compatibility } from './Compatibility';
import { ExportPage } from './ExportPage';
import { Workspace } from './Workspace';
import { ShopOrderPage } from '../shop/Order';
import { ShopHome, ShopKit } from '../shop/Shop';
import { ShopProvider } from '../shop/cart';
import '@xyflow/react/dist/style.css';
import './workspace.css';

/** Everything behind the login (US-01): without a session the log in dialog is shown instead of the page. */
export default function WorkspaceRoutes() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [mode, setMode] = useState<AuthMode>('login');

  useEffect(() => {
    if (!api.isAuthenticated) return setUser(null);
    api.auth.profile().then(setUser, () => setUser(null));
  }, []);

  if (user === undefined) return <p className="ws-wait">Loading workspace...</p>;
  if (user === null) {
    return (
      <div className="ws-gate">
        <AuthDialog mode={mode} reason="Log in to enter your workspace." api={api} onModeChange={setMode} onClose={() => navigate('/')} onSuccess={setUser} />
      </div>
    );
  }

  const logout = async () => {
    await api.auth.logout().catch(() => undefined);
    navigate('/');
  };

  return (
    <SessionContext.Provider value={{ api, user, setUser, logout }}>
      <ProjectsProvider>
      <ShopProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="library/*" element={<Library />} />
          <Route path="rules" element={<Compatibility />} />
          <Route path="shop" element={<ShopHome />} />
          <Route path="shop/:kit" element={<ShopKit />} />
          <Route path="shop/orders/:id" element={<ShopOrderPage />} />
          <Route path="settings" element={<Settings />} />
          <Route path="projects/:slug" element={<ProjectGate />}>
            <Route index element={<Navigate to="bom" replace />} />
            <Route path="bom" element={<Workspace />} />
            <Route path="history" element={<History />} />
            <Route path="compatibility" element={<Compatibility />} />
            <Route path="sub-assemblies" element={<SubAssemblies />} />
            <Route path="export" element={<ExportPage />} />
            <Route path="library/*" element={<Library />} />
            <Route path="rules" element={<Compatibility />} />
            <Route path="shop" element={<ShopHome />} />
            <Route path="shop/:kit" element={<ShopKit />} />
            <Route path="shop/orders/:id" element={<ShopOrderPage />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
      </ShopProvider>
      </ProjectsProvider>
    </SessionContext.Provider>
  );
}
