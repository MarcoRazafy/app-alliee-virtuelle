import { useState } from 'react';
import { IconEye, IconEyeOff } from '../icons.jsx';

function PasswordInput({ id, name, value, onChange, placeholder = '••••••••', required = false, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="auth-password-wrap">
      <input
        id={id}
        name={name}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        className="auth-password-toggle"
        onClick={() => setShow((current) => !current)}
        aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
        title={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
        tabIndex={-1}
      >
        {show ? <IconEyeOff width="18" height="18" /> : <IconEye width="18" height="18" />}
      </button>
    </div>
  );
}

export default PasswordInput;
