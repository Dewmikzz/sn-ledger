export type DashboardTheme = 'photo' | 'plain';

const storageKey = 'pshycowork:dashboard-theme';
const options = [
  { id: 'photo', label: 'Paddy Fields' },
  { id: 'plain', label: 'Plain' },
] as const;

export function readDashboardTheme(): DashboardTheme {
  try { return localStorage.getItem(storageKey) === 'plain' ? 'plain' : 'photo'; }
  catch { return 'photo'; }
}

export function saveDashboardTheme(theme: DashboardTheme) {
  try { localStorage.setItem(storageKey, theme); }
  catch { /* The current session can still use the selected theme. */ }
}

export function DashboardThemeSettings({ theme, onChange }: {
  theme: DashboardTheme;
  onChange: (theme: DashboardTheme) => void;
}) {
  return <section className="panel settings-card dashboard-theme-settings">
    <h2>Dashboard theme</h2>
    <fieldset className="dashboard-theme-options">
      <legend className="sr-only">Choose a dashboard background</legend>
      {options.map(option => <label className="dashboard-theme-option" key={option.id}>
        <input type="radio" name="dashboard-theme" checked={theme === option.id} onChange={() => onChange(option.id)}/>
        <span className="dashboard-theme-preview" data-theme={option.id} aria-hidden="true">
          <span/><span/><span/>
        </span>
        <span className="dashboard-theme-name">{option.label}</span>
      </label>)}
    </fieldset>
  </section>;
}
