import { useEffect, useState } from 'react';
import * as avatarService from '../services/avatarService';
import { firstNameOf } from '../utils/birthdayPoster';
import { initialsOf, splashDateLabel } from '../utils/splashIdentity';
import '../styles/splash.css';

const PHOTO_WAIT_MS = 2500;

function SplashScreen({ duration = 5000, user = null }) {
  const [photoUrl, setPhotoUrl] = useState(null);
  const [photoReady, setPhotoReady] = useState(false);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    let objectUrl = null;
    const giveUp = setTimeout(() => { cancelled = true; }, PHOTO_WAIT_MS);

    avatarService
      .getMyAvatarBlob()
      .then((blob) => {
        if (cancelled || !blob || !blob.size) return;
        objectUrl = URL.createObjectURL(blob);
        setPhotoUrl(objectUrl);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      clearTimeout(giveUp);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [user]);

  const firstName = user ? firstNameOf(user) : '';
  const initials = initialsOf(user?.full_name);
  const hasPhoto = Boolean(photoUrl && photoReady);

  let avatar;
  if (hasPhoto) {
    avatar = <img src={photoUrl} alt="" className="splash-avatar" />;
  } else if (initials) {
    avatar = <span className="splash-avatar splash-avatar--initials" aria-hidden="true">{initials}</span>;
  } else {
    avatar = <img src="/logo.png" alt="" className="splash-avatar splash-avatar--logo" />;
  }

  return (
    <div
      className={`splash${hasPhoto ? ' splash--photo' : ''}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Chargement de votre espace"
    >
      {photoUrl && (
        <div className="splash-backdrop" aria-hidden="true">
          <img src={photoUrl} alt="" className="splash-backdrop-img" onLoad={() => setPhotoReady(true)} />
          <span className="splash-scrim" />
        </div>
      )}

      <div className="splash-inner">
        <div className="splash-avatar-wrap">
          <svg className="splash-ring" viewBox="0 0 136 136" aria-hidden="true">
            <circle className="splash-ring-track" cx="68" cy="68" r="58" />
            <circle
              className="splash-ring-fill"
              cx="68"
              cy="68"
              r="58"
              style={{ animationDuration: `${duration}ms` }}
            />
          </svg>
          {avatar}
        </div>

        <div className="splash-text">
          <p className="splash-date">{splashDateLabel()}</p>
          <h1 className="splash-greeting">{firstName ? `Bonjour ${firstName}` : 'Bienvenue'}</h1>
          <p className="splash-hint">
            {user?.role === 'EMPLOYEE' ? 'Chargement de vos tâches du jour…' : 'Préparation de votre espace…'}
          </p>
        </div>
      </div>

      <p className="splash-brand">
        <img src="/logo.png" alt="" className="splash-brand-logo" />
        L'Alliée Virtuelle
      </p>
    </div>
  );
}

export default SplashScreen;
