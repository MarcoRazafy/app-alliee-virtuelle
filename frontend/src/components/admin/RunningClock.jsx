import { useEffect, useState } from 'react';
import { formatClock } from '../../utils/formatters';

/** Chrono qui avance chaque seconde. */
function RunningClock({ start }) {
  const elapsed = () => Math.max(0, Math.floor((Date.now() - new Date(start).getTime()) / 1000));
  const [seconds, setSeconds] = useState(elapsed);

  useEffect(() => {
    setSeconds(elapsed());
    const timer = setInterval(() => setSeconds(elapsed()), 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);

  return <span className="epan-clock">{formatClock(seconds)}</span>;
}

export default RunningClock;
