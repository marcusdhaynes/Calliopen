import React, { useState } from 'react';
import { Header } from './components/Header/Header';
import { Desk } from './components/Desk/Desk';
import { Footer } from './components/Footer/Footer';
import { DrawerPanel } from './components/Drawer/DrawerPanel';
import { DrawerButton } from './components/Drawer/DrawerButton';
import { Backend } from './components/Backend/Backend';
import { useAuth, AuthProvider } from './hooks/useAuth';
import { useTheme } from './hooks/useTheme';
import { PageProvider } from './hooks/usePage';
import { FileStoreProvider } from './hooks/useFileStore';
import { useDriveSync } from './hooks/useDriveSync';
import { UpdateBanner } from './updates/UpdateBanner';
import { SomnielLoginPanel } from './somniel/SomnielLogin';

function AppContent() {
  const { theme, toggleTheme } = useTheme();
  const { user, accessToken, signInWithGoogle, clearAccessToken } = useAuth();
  const { isSyncing } = useDriveSync(accessToken, clearAccessToken);
  
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isBackendOpen, setIsBackendOpen] = useState(false);
  const [isSomnielLoginOpen, setIsSomnielLoginOpen] = useState(false);

  return (
    <div className={`min-h-screen ${theme}`}>
      <div className="bg-[var(--bg-desk)] text-[var(--text-main)] min-h-screen selection:bg-main/20 selection:text-main relative">
        <Header 
          theme={theme} 
          onToggleTheme={toggleTheme} 
          user={user}
          onLogin={signInWithGoogle}
          onOpenSomnielLogin={() => setIsSomnielLoginOpen(true)}
          onOpenBackend={() => setIsBackendOpen(true)}
          onCloseBackend={() => setIsBackendOpen(false)}
          isBackendOpen={isBackendOpen}
        />
        <UpdateBanner />
        <Desk isDrawerOpen={isDrawerOpen} />
        
        <DrawerPanel isOpen={isDrawerOpen} />

        <DrawerButton 
          isOpen={isDrawerOpen} 
          onClick={() => setIsDrawerOpen(!isDrawerOpen)} 
          isBackendOpen={isBackendOpen}
        />
        
        <Footer />

        {isSomnielLoginOpen && (
          <div
            className="fixed inset-0 z-[200] bg-black/50 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Somniel Login"
            onClick={() => setIsSomnielLoginOpen(false)}
          >
            <div
              className="w-full max-w-md my-8 rounded-2xl bg-[var(--bg-page)] text-[var(--text-main)] shadow-2xl p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold tracking-wide">Somniel Login</h2>
                <button
                  type="button"
                  onClick={() => setIsSomnielLoginOpen(false)}
                  className="text-xs uppercase tracking-widest opacity-60 hover:opacity-100"
                >
                  Close
                </button>
              </div>
              <SomnielLoginPanel />
              <div className="mt-5 pt-4 border-t border-black/10 dark:border-white/10">
                <p className="text-xs opacity-70 mb-2">
                  Google Drive book sync still uses your existing Google connection.
                </p>
                {user ? (
                  <button
                    type="button"
                    onClick={() => { setIsSomnielLoginOpen(false); setIsBackendOpen(true); }}
                    className="text-xs font-medium underline underline-offset-2"
                  >
                    Open backend &amp; Drive files{user.email ? ` (${user.email})` : ''}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={signInWithGoogle}
                    className="text-xs font-medium underline underline-offset-2"
                  >
                    Connect Google Drive
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <Backend 
          isOpen={isBackendOpen} 
          onClose={() => setIsBackendOpen(false)} 
          user={user}
          accessToken={accessToken}
          onLogin={signInWithGoogle}
        />
        
        {isSyncing && (
          <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-[var(--bg-page)]/80 backdrop-blur-sm border border-[var(--border-color)] px-3 py-1.5 rounded-full shadow-lg">
            <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            <span className="text-[9px] uppercase tracking-widest font-medium opacity-60">Syncing...</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <FileStoreProvider>
        <PageProvider>
          <AppContent />
        </PageProvider>
      </FileStoreProvider>
    </AuthProvider>
  );
}
