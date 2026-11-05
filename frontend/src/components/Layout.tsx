import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { LANGS, useI18n } from "../i18n";
import type { Lang } from "../i18n";

export function Layout() {
  const { t, lang, setLang } = useI18n();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <polygon points="50,4 90,27 90,73 50,96 10,73 10,27" />
          </svg>
          <span>Hünär</span>
        </Link>
        <button
          type="button"
          className="menu-toggle"
          aria-expanded={open}
          aria-label="Menu"
          onClick={() => setOpen(!open)}
        >
          <span />
          <span />
          <span />
        </button>
        <nav className={open ? "nav open" : "nav"}>
          <NavLink to="/assessment">{t("nav.assessment")}</NavLink>
          <NavLink to="/careers">{t("nav.careers")}</NavLink>
          <NavLink to="/vacancies">{t("nav.vacancies")}</NavLink>
          <NavLink to="/chat">{t("nav.chat")}</NavLink>
          {user && <NavLink to="/history">{t("nav.history")}</NavLink>}
          {user?.role === "admin" && <NavLink to="/admin">{t("nav.admin")}</NavLink>}
          <div className="nav-end">
            <label className="lang">
              <span className="sr-only">{t("nav.language")}</span>
              <select value={lang} onChange={(event) => setLang(event.target.value as Lang)}>
                {LANGS.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            {user && <NavLink to="/account">{t("nav.account")}</NavLink>}
            {user ? (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  signOut();
                  navigate("/");
                }}
              >
                {t("nav.logout")}
              </button>
            ) : (
              <NavLink to="/login">{t("nav.login")}</NavLink>
            )}
          </div>
        </nav>
      </header>
      <main key={pathname} className="route">
        <Outlet />
      </main>
      <footer className="footer">
        <span>{t("brand.tagline")}</span>
        <Link to="/privacy">{t("footer.privacy")}</Link>
      </footer>
    </>
  );
}
