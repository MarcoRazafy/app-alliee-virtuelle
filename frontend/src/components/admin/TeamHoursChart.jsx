import HoverTips from './HoverTips';
import { dayLabel, formatHours, hoursScale } from '../../utils/teamDay';

/** Heures de connexion de toute l'équipe, jour par jour. Seuls le maximum et aujourd'hui sont chiffrés. */
function TeamHoursChart({ days, today }) {
  const scale = hoursScale(days);
  const best = Math.max(...days.map((day) => day.seconds));
  const bestIndex = days.findIndex((day) => day.seconds === best);

  return (
    <section className="tday-panel" aria-labelledby="tday-hours-title">
      <div className="tday-head">
        <h2 id="tday-hours-title">Heures de connexion par jour</h2>
        <span className="tday-note">toute l’équipe</span>
      </div>
      {scale.max === 0 ? (
        <div className="tday-empty tday-empty--padded">Aucune connexion enregistrée ces derniers jours.</div>
      ) : (
        <HoverTips className="tday-chart">
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              className="tday-chart-line"
              style={{ bottom: `${(tick / scale.max) * 100}%` }}
              aria-hidden="true"
            >
              <span>{tick} h</span>
            </span>
          ))}
          <ul className="tday-bars" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
            {days.map((day, index) => {
              const isToday = day.date === today;
              const showValue = isToday || index === bestIndex;
              const label = dayLabel(day.date, today);
              const text = `${isToday ? 'Aujourd’hui' : label.join(' ')} : ${formatHours(day.seconds)}`;
              return (
                <li key={day.date}>
                  <span
                    className="tday-bar-zone"
                    tabIndex={0}
                    role="img"
                    aria-label={text}
                    data-tip={showValue ? undefined : text}
                  >
                    {showValue && <span className="tday-bar-value">{formatHours(day.seconds)}</span>}
                    <i
                      data-tip-anchor
                      className={isToday ? 'tday-bar tday-bar--today' : 'tday-bar'}
                      style={{ height: `${(day.seconds / 3600 / scale.max) * 100}%` }}
                    />
                  </span>
                  <span className="tday-bar-day" aria-hidden="true">
                    {label.map((part) => (
                      <span key={part}>{part}</span>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </HoverTips>
      )}
    </section>
  );
}

export default TeamHoursChart;
