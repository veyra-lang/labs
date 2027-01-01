import { join } from 'node:path'

// The native linker installs the caller's exact destination name. Windows
// process creation expects a .exe suffix on that installed file.
export function executablePath(folder, name) {
  return join(folder, process.platform === 'win32' ? name + '.exe' : name)
}
