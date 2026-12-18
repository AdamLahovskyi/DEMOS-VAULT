import { useEffect, useState } from "react";

import { getHealth, getMe, getStoredToken, setStoredToken, type User } from "./api/client";
import { AuthForm } from "./components/AuthForm";
import { BrandMark } from "./components/BrandMark";
import { LibraryWorkspace } from "./components/LibraryWorkspace";
import { SharedProjectView } from "./components/SharedProjectView";

function getShareTokenFromPath(): string | null {
  const match = window.location.pathname.match(/^\/share\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function App() {
  const [apiOnline, setApiOnline] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const shareToken = getShareTokenFromPath();

  useEffect(() => {
    getHealth()
      .then(() => setApiOnline(true))
      .catch(() => setApiOnline(false));

    if (shareToken || !getStoredToken()) {
      setCheckingSession(false);
      return;
    }

    getMe()
      .then(setUser)
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setCheckingSession(false));
  }, [shareToken]);

  function handleSignOut() {
    setStoredToken(null);
    setUser(null);
  }

  if (shareToken) {
    return <SharedProjectView token={shareToken} />;
  }

  if (checkingSession) {
    return (
      <div className="auth-stage">
        <BrandMark large />
      </div>
    );
  }

  if (!user) {
    return <AuthForm onAuthenticated={setUser} />;
  }

  return <LibraryWorkspace user={user} apiOnline={apiOnline} onSignOut={handleSignOut} />;
}
