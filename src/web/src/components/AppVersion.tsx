const REPO = 'https://github.com/jafin/valtuutus-visualizer'

/** The deployed version, set by the Pages workflow from the tag it creates; local builds show the latest tag plus their commit. */
export function AppVersion() {
  const version = import.meta.env.VITE_APP_VERSION as string | undefined
  if (!version) {
    return (
      <span className="text-xs text-slate-500" title="Local build: latest version tag + commit">
        {__DEV_VERSION__ || 'dev build'}
      </span>
    )
  }
  return (
    <a className="text-xs text-slate-500 hover:text-slate-300" href={`${REPO}/tree/${version}`} target="_blank" rel="noopener noreferrer" title="Source for this version">
      {version}
    </a>
  )
}
