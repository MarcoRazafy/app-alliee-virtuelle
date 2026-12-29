import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import useLoginPopupStore from '../store/loginPopupStore';
import { IconX } from './icons';
import { firstNameOf } from '../utils/birthdayPoster';
import {
  markOccasionSeen,
  newYearOccasion,
  previewOccasion,
  timeUntilNewYear,
  wasOccasionSeen,
} from '../utils/newYearGreeting';
import '../styles/new-year-greeting.css';

const OPEN_DELAY_MS = 900;

/* Feux d'artifice : 3 gerbes de 12 étincelles, en CSS */
const BURSTS = [
  { x: '16%', y: '26%', delay: 0, color: '#fbbf24' },
  { x: '82%', y: '20%', delay: 0.7, color: '#f472b6' },
  { x: '70%', y: '62%', delay: 1.4, color: '#60a5fa' },
];
const SPARKS = Array.from({ length: 12 }, (_, i) => i * 30);
const STARS = Array.from({ length: 22 }, (_, i) => ({
  x: (i * 41) % 100,
  y: (i * 23) % 100,
  delay: (i % 6) * 0.45,
  size: 1 + (i % 3),
}));

function Sky() {
  return (
    <span className="ny-sky" aria-hidden="true">
      {STARS.map((s, i) => (
        <span
          key={i}
          className="ny-star"
          style={{ '--x': `${s.x}%`, '--y': `${s.y}%`, '--d': `${s.delay}s`, '--s': `${s.size}px` }}
        />
      ))}
      {BURSTS.map((b, i) => (
        <span key={i} className="ny-burst" style={{ '--x': b.x, '--y': b.y, '--d': `${b.delay}s`, '--c': b.color }}>
          {SPARKS.map((angle) => (
            <span key={angle} className="ny-spark" style={{ '--a': `${angle}deg` }} />
          ))}
        </span>
      ))}
    </span>
  );
}

/* « 2026 » qui bascule vers « 2027 » : seuls les chiffres qui changent tournent */
function YearFlip({ year }) {
  const next = String(year);
  const prev = String(year - 1);
  let common = 0;
  while (common < next.length && prev[common] === next[common]) common += 1;
  return (
    <span className="ny-year" aria-label={next}>
      <span aria-hidden="true">{next.slice(0, common)}</span>
      <span className="ny-flip" aria-hidden="true">
        <span className="ny-flip-track">
          <span>{prev.slice(common)}</span>
          <span>{next.slice(common)}</span>
        </span>
      </span>
    </span>
  );
}

export default function NewYearGreeting() {
  const user = useAuthStore((state) => state.user);
  const birthdayStatus = useLoginPopupStore((state) => state.birthday);
  const setStatus = useLoginPopupStore((state) => state.setNewYear);
  const location = useLocation();
  const navigate = useNavigate();
  const [occasion, setOccasion] = useState(null);
  const [countdown, setCountdown] = useState('');
  const handled = useRef(new Set());

  useEffect(() => {
    if (!user || location.pathname === '/login') return undefined;
    const now = new Date();
    const due = previewOccasion(location.search, now) || newYearOccasion(now);
    if (!due) return undefined;
    const key = `${user.id}:${due.kind}-${due.year}${due.preview ? ':preview' : ''}`;
    if (handled.current.has(key)) return undefined;
    if (!due.preview && wasOccasionSeen(window.localStorage, user.id, due)) return undefined;

    setStatus('pending');
    if (birthdayStatus !== 'idle') return undefined;
    const userId = user.id;
    const timer = setTimeout(() => {
      if (useAuthStore.getState().user?.id !== userId) return;
      if (useLoginPopupStore.getState().birthday !== 'idle') return;
      handled.current.add(key);
      if (!due.preview) markOccasionSeen(window.localStorage, userId, due);
      setOccasion(due);
      setStatus('open');
    }, OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [user, location.pathname, location.search, birthdayStatus, setStatus]);

  useEffect(() => {
    if (user) return;
    setOccasion(null);
    setStatus('idle');
  }, [user, setStatus]);

  useEffect(() => {
    if (occasion?.kind !== 'eve') return undefined;
    const tick = () => setCountdown(timeUntilNewYear(new Date()));
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [occasion]);

  useEffect(() => {
    if (!occasion) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') close();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!occasion || !user) return null;

  function close() {
    setOccasion(null);
    setStatus('idle');
  }

  const firstName = firstNameOf(user);
  const isEmployee = user.role === 'EMPLOYEE';
  const eve = occasion.kind === 'eve';

  return (
    <div
      className="ny-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className={`ny-card${eve ? ' ny-card--eve' : ''}`} role="dialog" aria-modal="true" aria-labelledby="ny-title">
        <Sky />
        <button type="button" className="ny-close" onClick={close} aria-label="Fermer">
          <IconX />
        </button>

        <div className="ny-content">
          <p className="ny-kicker">{eve ? `30 décembre · dernier jour de travail de ${occasion.year - 1}` : 'Nouvelle année'}</p>
          {eve ? <YearFlip year={occasion.year} /> : <span className="ny-year ny-year--glow">{occasion.year}</span>}

          {eve ? (
            <>
              <h2 id="ny-title">
                {firstName ? `${firstName}, prêt(e)` : 'Prêt(e)'} pour l’année {occasion.year}&nbsp;?
              </h2>
              <p className="ny-text">
                Merci pour tout le travail accompli cette année.
                {isEmployee && ' Avant de partir, pensez à envoyer votre Daily du soir.'}
              </p>
              {countdown && (
                <p className="ny-countdown" aria-live="off">
                  Plus que <strong>{countdown}</strong> avant {occasion.year}
                </p>
              )}
            </>
          ) : (
            <>
              <h2 id="ny-title">
                Bonne année {occasion.year}
                {firstName ? `, ${firstName}` : ''} !
              </h2>
              <p className="ny-text">
                Toute l’équipe de L’Alliée Virtuelle vous souhaite une excellente année : santé, réussite et de beaux projets
                ensemble.
              </p>
            </>
          )}

          <div className="ny-actions">
            {eve && isEmployee && (
              <button
                type="button"
                className="ny-btn ny-btn--ghost"
                onClick={() => {
                  close();
                  navigate('/my-day');
                }}
              >
                Mon Daily
              </button>
            )}
            <button type="button" className="ny-btn" onClick={close} autoFocus>
              {eve ? 'Je suis prêt(e) !' : 'Merci, bonne année !'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
