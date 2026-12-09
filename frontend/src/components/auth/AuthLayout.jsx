import { Link } from 'react-router-dom';
import ThemeToggle from '../ThemeToggle.jsx';
import '../../styles/auth.css';

function AuthLayout({ title, subtitle, wide, children, footer, showAboutLink = true }) {
  return (
    <div className="auth-page">
      <ThemeToggle className="auth-theme-toggle" />
      <div className={`auth-card${wide ? ' auth-card--wide' : ''}`}>
        <div className="auth-logo-wrap">
          <img src="/logo.png" alt="L'Alliée Virtuelle" className="auth-logo" />
        </div>
        <h1 className="auth-title">{title}</h1>
        {subtitle && <p className="auth-subtitle">{subtitle}</p>}
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
      {showAboutLink && (
        <Link to="/a-propos" className="auth-about-link">
          À propos
        </Link>
      )}
    </div>
  );
}

export default AuthLayout;
