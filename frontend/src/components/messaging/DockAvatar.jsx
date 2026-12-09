import { useEffect, useState } from 'react';
import { getUserAvatarBlob } from '../../services/avatarService';
import { getGroupAvatarBlob } from '../../services/messageService';
import { IconUsers } from '../icons';

// Une seule requête par avatar pour toute la session, partagée entre la liste et les fenêtres.
const cache = new Map();

function loadAvatar(kind, id) {
  const key = `${kind}:${id}`;
  if (!cache.has(key)) {
    const fetcher = kind === 'group' ? getGroupAvatarBlob : getUserAvatarBlob;
    cache.set(
      key,
      fetcher(id)
        .then((blob) => URL.createObjectURL(blob))
        .catch(() => null)
    );
  }
  return cache.get(key);
}

function initialsOf(name) {
  return (name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || '?';
}

function DockAvatar({ kind = 'user', id, name, hasAvatar = false, online = false, size = 36 }) {
  const [url, setUrl] = useState(null);

  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (!id || !hasAvatar) return undefined;
    loadAvatar(kind, id).then((loaded) => alive && setUrl(loaded));
    return () => {
      alive = false;
    };
  }, [kind, id, hasAvatar]);

  return (
    <span className={`mdock-avatar${kind === 'group' ? ' mdock-avatar--group' : ''}`} style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : kind === 'group' ? <IconUsers /> : <span>{initialsOf(name)}</span>}
      {online && <span className="mdock-avatar-online" title="En ligne" />}
    </span>
  );
}

export default DockAvatar;
