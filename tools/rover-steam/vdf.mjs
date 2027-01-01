import policy from './policy.cjs'
import { supported } from './stage.mjs'

// Generate local files only. No credentials, SteamCMD calls or SetLive.
// The default is SteamPipe's manifest-only Preview mode, separate from
// the offline player build, which is never accepted as depot input.
export function steamPipe({ appId, depots, version, upload = false }) {
  const ids = Object.values(depots)
  const targets = Object.keys(depots)
  if (
    !policy.validId(appId) ||
    !/^\d+\.\d+\.\d+$/.test(version) ||
    ids.length < 1 ||
    ids.length > 3 ||
    new Set(ids).size !== ids.length ||
    !ids.every(policy.validId) ||
    !targets.every(t => supported.includes(t)) ||
    targets.filter(t => t.startsWith('darwin-')).length > 1
  )
    throw Error('Expected a registered app and one distinct depot per supported platform.')
  const out = new Map()
  for (const [target, id] of Object.entries(depots)) {
    out.set(
      `depot_build_${id}.vdf`,
      `"DepotBuild"
{
  "DepotID" "${id}"
  "ContentRoot" "../content/${target}"
  "FileMapping"
  {
    "LocalPath" "*"
    "DepotPath" "."
    "Recursive" "1"
  }
  "FileExclusion" "steam_appid.txt"
  "FileExclusion" "*.pdb"
  "FileExclusion" ".DS_Store"
  "FileExclusion" "Thumbs.db"
}
`,
    )
  }
  out.set(
    `app_build_${appId}.vdf`,
    `"AppBuild"
{
  "AppID" "${appId}"
  "Desc" "Rover Rally ${version}"
  "Preview" "${upload === true ? '0' : '1'}"
  "ContentRoot" "../content"
  "BuildOutput" "../build-output"
  "Depots"
  {
${ids.map(id => '    "' + id + '" "depot_build_' + id + '.vdf"').join('\n')}
  }
}
`,
  )
  return out
}
