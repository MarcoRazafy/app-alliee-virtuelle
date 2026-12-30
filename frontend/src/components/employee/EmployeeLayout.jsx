import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import useAuthStore from '../../store/authStore';
import useSidebarStore from '../../store/sidebarStore';
import SidebarToggle from '../SidebarToggle';
import ThemeToggle from '../ThemeToggle';
import ZoomControl from '../ZoomControl';
import ReloadButton from '../ReloadButton';
import ConnectionChrono from './ConnectionChrono';
import ActiveTaskWidget from './ActiveTaskWidget';
import api from '../../services/api';
import * as avatarService from '../../services/avatarService';
import { PageSkeleton } from '../Skeleton';
import TopbarTools from '../TopbarTools';
import {
  IconWorkspace,
  IconDashboard,
  IconCalendarCheck,
  IconChecklist,
  IconBarChart,
  IconCalendarWeek,
  IconFolder,
  IconMegaphone,
  IconUser,
  IconLogout,
  IconChevronDown,
  IconTrendingUp,
  IconSearch,
  IconLock,
  IconMenu,
  IconX,
  IconLayers,
} from '../icons';
import useAnnouncementUnread from '../../hooks/useAnnouncementUnread';
import '../../styles/app.css';
import '../../styles/layout.css';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: IconDashboard, end: true },
  {
    label: 'Gestionnaire de tâche',
    icon: IconChecklist,
    children: [
      { to: '/workspace', label: 'Mon Espace', icon: IconWorkspace },
      { to: '/my-day', label: 'Ma journée', icon: IconCalendarCheck },
      { to: '/tasks', label: 'Mes tâches', icon: IconChecklist },
      { to: '/task-lists', label: 'Liste des tâches', icon: IconLayers, allTasksOnly: true },
    ],
  },
  { to: '/planning', label: 'Planning', icon: IconCalendarWeek },
  { to: '/stats', label: 'Statistique', icon: IconBarChart },
  { to: '/resources', label: 'Ressources', icon: IconFolder },
  { to: '/announcements', label: 'Annonces', icon: IconMegaphone },
  { to: '/profile', label: 'Profil', icon: IconUser },
];

function navItemsFor(user) {
  const allowed = (item) => !item.allTasksOnly || Boolean(user?.can_access_all_tasks);
  return NAV_ITEMS.filter(allowed).map((item) =>
    item.children ? { ...item, children: item.children.filter(allowed) } : item
  );
}

function activeGroups(pathname) {
  const open = {};
  NAV_ITEMS.forEach((item) => {
    if (item.children && item.children.some((c) => pathname.startsWith(c.to))) open[item.label] = true;
  });
  return open;
}

function EmployeeLayout({ title, breadcrumb, subtitle, locked, skeleton = null, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const mergeUser = useAuthStore((state) => state.mergeUser);
  const navItems = navItemsFor(user);
  const { unread: announcementUnread } = useAnnouncementUnread();

  const [avatarUrl, setAvatarUrl] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const narrow = !useSidebarStore((state) => state.wide);
  const setWide = useSidebarStore((state) => state.setWide);
  const [openMenus, setOpenMenus] = useState(() => activeGroups(location.pathname));
  const menuRef = useRef(null);
  const searchRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    setOpenMenus((prev) => ({ ...prev, ...activeGroups(location.pathname) }));
  }, [location.pathname]);

  useEffect(() => {
    let objectUrl;
    api
      .get('/api/auth/me')
      .then((res) => {
        mergeUser({
          can_access_all_tasks: Boolean(res.data.can_access_all_tasks),
          can_edit_own_time: Boolean(res.data.can_edit_own_time),
          position: res.data.position || null,
          has_avatar: Boolean(res.data.has_avatar),
        });
        if (!res.data.has_avatar) return null;
        return avatarService.getMyAvatarBlob();
      })
      .then((blob) => {
        if (!blob) return;
        objectUrl = URL.createObjectURL(blob);
        setAvatarUrl(objectUrl);
      })
      .catch(() => setAvatarUrl(null));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchFocused(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    function handleKeydown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        searchInputRef.current?.blur();
        setSearchFocused(false);
      }
    }
    document.addEventListener('keydown', handleKeydown);
    return () => document.removeEventListener('keydown', handleKeydown);
  }, []);

  function toggleMenu(label) {
    // Menu étroit : les sous-menus n'ont pas la place, on l'élargit en ouvrant celui qui est demandé.
    if (narrow && window.matchMedia('(min-width: 901px)').matches) {
      setWide(true);
      setOpenMenus((prev) => ({ ...prev, [label]: true }));
      return;
    }
    setOpenMenus((prev) => ({ ...prev, [label]: !prev[label] }));
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  function renderLeaf(item, isSub = false) {
    const { to, label, icon: Icon, end } = item;
    const isActive = end ? location.pathname === to : location.pathname.startsWith(to);
    const base = isSub ? 'sidebar-sublink' : 'sidebar-link';
    const activeCls = isSub ? 'sidebar-sublink--active' : 'sidebar-link--active';

    if (locked && !isActive) {
      return (
        <span key={to} className={`${base} sidebar-link--locked`} title="Validez votre journée pour continuer">
          {!isSub && <Icon />}
          <span>{label}</span>
          <IconLock className="sidebar-lock-icon" />
        </span>
      );
    }

    return (
      <Link key={to} to={to} className={`${base}${isActive ? ` ${activeCls}` : ''}`} title={narrow ? label : undefined}>
        {!isSub && <Icon />}
        <span>{label}</span>
        {to === '/announcements' && announcementUnread > 0 && (
          <span className="sidebar-badge">{announcementUnread}</span>
        )}
      </Link>
    );
  }

  const firstName = user?.full_name?.split(' ')[0] || '';

  const searchMatches = searchQuery.trim()
    ? navItems
        .flatMap((item) => (item.children ? item.children : [item]))
        .filter((item) => item.label.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : [];

  function handleSearchSubmit(e) {
    e.preventDefault();
    if (searchMatches.length > 0) {
      navigate(searchMatches[0].to);
      setSearchQuery('');
      setSearchFocused(false);
      searchInputRef.current?.blur();
    }
  }

  return (
    <div className="shell">
      {mobileNavOpen && <div className="sidebar-overlay" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar${narrow ? ' sidebar--rail' : ''}${mobileNavOpen ? ' sidebar--mobile-open' : ''}`}>
        <button
          type="button"
          className="sidebar-close-btn"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Fermer le menu"
        >
          <IconX />
        </button>
        <div className="sidebar-brand">
          <img src="/logo-mark.png" alt="" aria-hidden="true" className="sidebar-logo-mark" />
          <img src="/logo.png" alt="L'Alliée Virtuelle" className="sidebar-logo" />
        </div>
        <SidebarToggle />

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            if (!item.children) return renderLeaf(item);

            const { label, icon: Icon, children } = item;
            const isOpen = !!openMenus[label];
            return (
              <div key={label} className="sidebar-subnav">
                <button
                  type="button"
                  className={`sidebar-parent${
                    (narrow || !isOpen) && children.some((c) => location.pathname.startsWith(c.to)) ? ' sidebar-parent--active' : ''
                  }`}
                  title={narrow ? label : undefined}
                  onClick={() => toggleMenu(label)}
                  aria-expanded={isOpen}
                >
                  <span className="sidebar-link-main">
                    <Icon />
                    <span>{label}</span>
                  </span>
                  <span className={`sidebar-expand-btn${isOpen ? ' sidebar-expand-btn--open' : ''}`}>
                    <IconChevronDown />
                  </span>
                </button>
                {isOpen && <div className="sidebar-sublinks">{children.map((c) => renderLeaf(c, true))}</div>}
              </div>
            );
          })}
        </nav>

        {locked ? (
          <span className="sidebar-cta sidebar-cta--locked">
            <span className="sidebar-cta-icon">
              <IconLock />
            </span>
            <p className="sidebar-cta-title">Validez votre journée</p>
            <p className="sidebar-cta-link">pour débloquer le reste de l'application</p>
          </span>
        ) : (
          <Link to="/stats" className="sidebar-cta" title={narrow ? 'Voir mes statistiques' : undefined}>
            <span className="sidebar-cta-icon">
              <IconTrendingUp />
            </span>
            <p className="sidebar-cta-title">Boostez votre productivité</p>
            <p className="sidebar-cta-link">
              Voir mes statistiques <IconChevronDown style={{ transform: 'rotate(-90deg)' }} />
            </p>
          </Link>
        )}

        <button type="button" className="sidebar-logout" onClick={handleLogout} title={narrow ? 'Déconnexion' : undefined}>
          <IconLogout />
          <span>Déconnexion</span>
        </button>
      </aside>

      <div className="shell-main">
        <header className="shell-header">
          <div className="shell-header-titlebar">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Ouvrir le menu"
            >
              <IconMenu />
            </button>
            <div>
              {title && <h1 className="shell-header-title">{title}</h1>}
              {breadcrumb && (
                <p className="breadcrumb">
                  {breadcrumb.map((crumb, index) => (
                    <span key={crumb.label}>
                      {index > 0 && <span className="breadcrumb-sep">›</span>}
                      {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <span>{crumb.label}</span>}
                    </span>
                  ))}
                </p>
              )}
              {subtitle && <p className="shell-header-subtitle">{subtitle}</p>}
            </div>
          </div>

          <div className="shell-header-actions">
            <ActiveTaskWidget />
            <form className="search-input" ref={searchRef} onSubmit={handleSearchSubmit}>
              <IconSearch />
              <input
                ref={searchInputRef}
                type="text"
                placeholder={locked ? 'Validez votre journée pour continuer' : "Rechercher (Ctrl + K)"}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                disabled={locked}
              />
              {!locked && searchFocused && searchMatches.length > 0 && (
                <div className="search-dropdown">
                  {searchMatches.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      className="search-dropdown-item"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchFocused(false);
                      }}
                    >
                      <item.icon /> {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </form>

            <TopbarTools messagingPath="/messaging" assistantPath="/assistant" locked={locked} />

            <ReloadButton />
            <ZoomControl />
            <ThemeToggle />
            <div className="user-menu" ref={menuRef}>
              <button type="button" className="user-menu-trigger" onClick={() => setMenuOpen((v) => !v)}>
                {avatarUrl ? (
                  <img src={avatarUrl} alt={user?.full_name} className="user-menu-avatar" />
                ) : (
                  <span className="user-menu-avatar user-menu-avatar--placeholder">{firstName[0] || '?'}</span>
                )}
                <span className="user-menu-info">
                  <span className="user-menu-name">{user?.full_name}</span>
                  <span className="user-menu-role">Employé</span>
                </span>
                <IconChevronDown />
              </button>
              {menuOpen && (
                <div className="user-menu-dropdown">
                  {locked ? (
                    <span className="user-menu-dropdown-disabled">
                      <IconUser /> Mon profil
                    </span>
                  ) : (
                    <Link to="/profile" onClick={() => setMenuOpen(false)}>
                      <IconUser /> Mon profil
                    </Link>
                  )}
                  <button type="button" onClick={handleLogout}>
                    <IconLogout /> Déconnexion
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main key={location.pathname} className="shell-content app-route-stage">
          {skeleton ? <PageSkeleton variant={skeleton} /> : children}
        </main>
      </div>

      <ConnectionChrono className="connection-chrono--visible" />
    </div>
  );
}

export default EmployeeLayout;
