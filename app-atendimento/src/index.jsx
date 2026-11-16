import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { AuthProvider, useAuth, hasAuthParams } from "react-oidc-context";
import App from "./App";
import { userManager, onSigninCallback, definirUsuario, estaSaindo } from "./services/oidc";

// Login obrigatório: só renderiza o App depois de autenticado.
function RequireAuth({ children }) {
  const auth = useAuth();

  useEffect(() => {
    if (!estaSaindo() && !hasAuthParams() && !auth.isAuthenticated && !auth.activeNavigator && !auth.isLoading && !auth.error) {
      auth.signinRedirect();
    }
  }, [auth.isAuthenticated, auth.activeNavigator, auth.isLoading, auth.error]);

  if (auth.error) {
    return (
      <div style={{ padding: 40, textAlign: "center" }}>
        <h2>Falha na autenticação</h2>
        <p>{auth.error.message}</p>
        <button onClick={() => auth.signinRedirect()}>Tentar novamente</button>
      </div>
    );
  }
  if (!auth.isAuthenticated || estaSaindo()) return null;
  definirUsuario(auth.user);
  return children;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthProvider userManager={userManager} onSigninCallback={onSigninCallback}>
      <RequireAuth>
        <App />
      </RequireAuth>
    </AuthProvider>
  </React.StrictMode>
);
