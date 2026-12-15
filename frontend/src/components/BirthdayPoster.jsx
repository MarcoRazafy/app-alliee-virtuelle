import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import useLoginPopupStore from '../store/loginPopupStore';
import * as userService from '../services/userService';
import DockAvatar from './messaging/DockAvatar';
import { IconX } from './icons';
import {
  birthdayHeadline,
  consumeBirthdayPending,
  firstNameOf,
  joinNames,
  markSeenOn,
  splitBirthdays,
  wasSeenOn,
} from '../utils/birthdayPoster';
import '../styles/birthday-poster.css';

const CONFETTI_COLORS = ['#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i % 7) * 0.3,
  duration: 2.8 + (i % 5) * 0.35,
  rotate: (i * 47) % 360,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
}));

function Confetti() {
  return (
    <span className="bd-confetti-layer" aria-hidden="true">
      {CONFETTI.map((piece, index) => (
        <span
          key={index}
          className="bd-confetti"
          style={{
            '--x': `${piece.left}%`,
            '--delay': `${piece.delay}s`,
            '--dur': `${piece.duration}s`,
            '--rot': `${piece.rotate}deg`,
            '--color': piece.color,
          }}
        />
      ))}
    </span>
  );
}

export default function BirthdayPoster() {
  const user = useAuthStore((state) => state.user);
  const setStatus = useLoginPopupStore((state) => state.setBirthday);
  const location = useLocation();
  const navigate = useNavigate();
  const [poster, setPoster] = useState(null);

  useEffect(() => {
    if (!user || location.pathname === '/login') return;
    if (!consumeBirthdayPending(window.sessionStorage)) return;
    const userId = user.id;
    setStatus('loading');
    userService
      .getTodayBirthdays()
      .then((data) => {
        const people = data?.people || [];
        const stillHere = useAuthStore.getState().user?.id === userId;
        if (!stillHere || people.length === 0 || wasSeenOn(window.localStorage, userId, data.date)) {
          setStatus('idle');
          return;
        }
        markSeenOn(window.localStorage, userId, data.date);
        setPoster(splitBirthdays(people, userId));
        setStatus('open');
      })
      .catch(() => setStatus('idle'));
  }, [user, location.pathname, setStatus]);

  useEffect(() => {
    if (user) return;
    setPoster(null);
    setStatus('idle');
  }, [user, setStatus]);

  useEffect(() => {
    if (!poster) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setPoster(null);
        setStatus('idle');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [poster, setStatus]);

  if (!poster || !user) return null;

  const { me, others } = poster;

  function close() {
    setPoster(null);
    setStatus('idle');
  }

  function wish(person) {
    close();
    navigate(user.role === 'ADMIN' ? '/admin/messaging' : '/messaging', { state: { employeeId: person.id } });
  }

  return (
    <div
      className="bd-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className={`bd-poster${me ? ' bd-poster--me' : ''}`} role="dialog" aria-modal="true" aria-labelledby="bd-title">
        <Confetti />
        <button type="button" className="bd-close" onClick={close} aria-label="Fermer">
          <IconX />
        </button>

        {me ? (
          <div className="bd-content">
            <span className="bd-hero" aria-hidden="true">🥳</span>
            <p className="bd-kicker">Aujourd’hui, c’est votre jour</p>
            <h2 id="bd-title">Joyeux anniversaire, {firstNameOf(me)} ! 🎂</h2>
            <p className="bd-text">
              Toute l’équipe vous souhaite une excellente journée, pleine de réussite et de bonne humeur. 🥰
            </p>
            {others.length > 0 && (
              <p className="bd-shared">Vous partagez ce jour avec {joinNames(others.map(firstNameOf))} 🎉</p>
            )}
            <div className="bd-actions">
              <button type="button" className="btn-primary" onClick={close} autoFocus>
                Merci ! 🥰
              </button>
            </div>
          </div>
        ) : (
          <div className="bd-content">
            <span className="bd-hero" aria-hidden="true">🎂</span>
            <p className="bd-kicker">Anniversaire du jour</p>
            <h2 id="bd-title">{birthdayHeadline(others)}</h2>
            <ul className="bd-people">
              {others.map((person) => (
                <li key={person.id} className="bd-person">
                  <DockAvatar id={person.id} name={person.full_name} hasAvatar={Boolean(person.has_avatar)} size={44} />
                  <span className="bd-person-text">
                    <strong>{person.full_name}</strong>
                    {person.position && <span>{person.position}</span>}
                  </span>
                  <button type="button" className="btn-outline btn-sm" onClick={() => wish(person)}>
                    Lui souhaiter 🎉
                  </button>
                </li>
              ))}
            </ul>
            <div className="bd-actions">
              <button type="button" className="btn-primary" onClick={close} autoFocus>
                Fermer
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
