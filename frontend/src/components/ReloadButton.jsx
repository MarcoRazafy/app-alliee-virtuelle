import { useState } from 'react';
import { IconRefresh } from './icons';

function ReloadButton({ className = '' }) {
  const [spinning, setSpinning] = useState(false);

  const handleReload = () => {
    setSpinning(true);
    setTimeout(() => window.location.reload(), 150);
  };

  return (
    <button
      type="button"
      className={`icon-btn reload-btn${spinning ? ' reload-btn--spinning' : ''}${className ? ` ${className}` : ''}`}
      onClick={handleReload}
      aria-label="Actualiser la page"
      title="Actualiser la page"
    >
      <IconRefresh width="16" height="16" />
    </button>
  );
}

export default ReloadButton;
