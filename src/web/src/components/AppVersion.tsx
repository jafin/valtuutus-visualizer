const REPO = 'https://github.com/jafin/valtuutus-visualizer'

/** The deployed version, set by the Pages workflow from the tag it creates; local builds show their commit instead. */
export function AppVersion() {
  const version = import.meta.env.VITE_APP_VERSION as string | undefined
  if (!version) return <span className="text-xs text-slate-500">dev build{__GIT_HASH__ && ` ${__GIT_HASH__}`}</span>
  return (
    <a className="text-xs text-slate-500 hover:text-slate-300" href={`${REPO}/tree/${version}`} target="_blank" rel="noopener noreferrer" title="Source for this version">
      {version}
    </a>
  )
}
