import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import AuthLayout from '../components/auth/AuthLayout';
import AuthBanner from '../components/auth/AuthBanner';
import PasswordInput from '../components/auth/PasswordInput';
import SplashScreen from '../components/SplashScreen';

const SPLASH_DURATION = 5000;

function Login() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSplash, setShowSplash] = useState(false);
  const login = useAuthStore((state) => state.login);
  const user = useAuthStore((state) => state.user);
  const error = useAuthStore((state) => state.error);
  const navigate = useNavigate();
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  async function handleSubmit(e) {
    e.preventDefault();
    setIsSubmitting(true);
    const form = new FormData(e.currentTarget);
    const id = String(form.get('identifier') || identifier).trim();
    const pwd = String(form.get('password') || password);
    const success = await login(id, pwd);
    if (success) {
      setShowSplash(true);
      timerRef.current = setTimeout(() => navigate('/dashboard'), SPLASH_DURATION);
    } else {
      setIsSubmitting(false);
    }
  }

  if (showSplash) {
    return <SplashScreen duration={SPLASH_DURATION} user={user} />;
  }

  return (
    <AuthLayout
      title="Connexion"
      subtitle="Accédez à votre espace L'Alliée Virtuelle"
      footer={
        <>
          Pas encore de compte ? <Link to="/register">S'inscrire</Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="auth-field">
          <label htmlFor="identifier">Email ou nom d'utilisateur</label>
          <input
            id="identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="vous@exemple.com"
            required
          />
        </div>
        <div className="auth-field">
          <label htmlFor="password">Mot de passe</label>
          <PasswordInput
            id="password"
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </div>

        {error && <AuthBanner type="error">{error}</AuthBanner>}

        <button type="submit" className="auth-button" disabled={isSubmitting}>
          {isSubmitting && <span className="auth-spinner" />}
          {isSubmitting ? 'Connexion...' : 'Se connecter'}
        </button>
      </form>
    </AuthLayout>
  );
}

export default Login;
