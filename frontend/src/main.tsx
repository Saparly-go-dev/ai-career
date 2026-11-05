import "@fontsource-variable/golos-text/index.css";
import "@fontsource-variable/literata/index.css";
import "./styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AuthProvider, RequireAuth } from "./auth";
import { Layout } from "./components/Layout";
import { I18nProvider, useI18n } from "./i18n";
import { Account } from "./pages/Account";
import { Admin } from "./pages/Admin";
import { ForgotPassword, ResetPassword } from "./pages/PasswordReset";
import { Privacy } from "./pages/Privacy";
import { AssessmentPage } from "./pages/Assessment";
import { AuthPage } from "./pages/Auth";
import { Careers } from "./pages/Careers";
import { Chat } from "./pages/Chat";
import { History } from "./pages/History";
import { Home } from "./pages/Home";
import { Results } from "./pages/Results";
import { Vacancies } from "./pages/Vacancies";

function NotFound() {
  const { t } = useI18n();
  return <p className="page muted">{t("notFound")}</p>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="login" element={<AuthPage mode="login" />} />
              <Route path="register" element={<AuthPage mode="register" />} />
              <Route path="forgot-password" element={<ForgotPassword />} />
              <Route path="reset-password" element={<ResetPassword />} />
              <Route path="privacy" element={<Privacy />} />
              <Route path="careers" element={<Careers />} />
              <Route path="vacancies" element={<Vacancies />} />
              <Route path="account" element={<RequireAuth><Account /></RequireAuth>} />
              <Route path="assessment" element={<RequireAuth><AssessmentPage /></RequireAuth>} />
              <Route path="results/:id" element={<RequireAuth><Results /></RequireAuth>} />
              <Route path="history" element={<RequireAuth><History /></RequireAuth>} />
              <Route path="chat" element={<RequireAuth><Chat /></RequireAuth>} />
              <Route path="admin" element={<RequireAuth admin><Admin /></RequireAuth>} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  </StrictMode>,
);
