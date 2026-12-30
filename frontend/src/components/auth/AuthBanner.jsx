import { IconAlertCircle, IconCheckCircle } from '../icons.jsx';

const ICONS = {
  error: <IconAlertCircle width="18" height="18" color="#ef4444" />,
  success: <IconCheckCircle width="18" height="18" color="#22c55e" />,
};

function AuthBanner({ type, children }) {
  return (
    <div className={`auth-banner auth-banner--${type}`}>
      {ICONS[type]}
      <span>{children}</span>
    </div>
  );
}

export default AuthBanner;
