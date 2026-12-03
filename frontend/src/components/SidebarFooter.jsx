import { useTheme } from '../context/ThemeContext';

export function SidebarFooter({ onOpenSettings }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="sidebar-footer">
      <button
        type="button"
        className="sidebar-footer-btn"
        onClick={toggleTheme}
        title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      >
        <div className="sidebar-footer-btn-content">
          <i
            className={`fas ${theme === 'dark' ? 'fa-sun' : 'fa-moon'} sidebar-footer-icon`}
          />
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </div>
        <span className="sidebar-theme-indicator">
          {theme === 'dark' ? 'Dark' : 'Light'}
        </span>
      </button>

      <button
        type="button"
        className="sidebar-footer-btn"
        onClick={onOpenSettings}
        title="Settings"
        aria-label="Open Settings"
      >
        <div className="sidebar-footer-btn-content">
          <i className="fas fa-sliders-h sidebar-footer-icon" />
          <span>Settings</span>
        </div>
      </button>
    </div>
  );
}
