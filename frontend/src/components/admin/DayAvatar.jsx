/** Photo ou initiales d'une personne, avec une pastille verte quand elle est connectée. */
function DayAvatar({ name, online = false, url, className = '' }) {
  const initials = (name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  return (
    <span className={`tday-avatar${online ? ' tday-avatar--on' : ''} ${className}`} aria-hidden="true">
      {url ? <img src={url} alt="" /> : initials || '?'}
    </span>
  );
}

export default DayAvatar;
