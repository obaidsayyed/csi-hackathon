const excluded =
  /^(\.git|\.svn|\.hg|\.venv|venv|\.tox|\.nox|__pycache__|node_modules|site-packages|\.mypy_cache|\.pytest_cache|\.ruff_cache|\.r5|\.aws|\.ssh|\.gnupg|\.kube|\.idea|\.vscode)$/i
const secret =
  /^(\.env($|\.)|id_(rsa|ecdsa|ed25519)$|\.netrc$|\.npmrc$|\.pypirc$|credentials(\.json)?$|.*\.(key|pem|pfx|p12|kdbx)$)/i
export async function collectDrop(root: FileSystemEntry) {
  const all: File[] = []
  let visited = 0
  async function walk(item: FileSystemEntry) {
    if (++visited > 100000) throw Error('Choose a smaller folder.')
    if (excluded.test(item.name)) return
    if (item.isFile) {
      const file = await new Promise<File>((ok, err) => (item as FileSystemFileEntry).file(ok, err))
      Object.defineProperty(file, 'webkitRelativePath', { value: item.fullPath.slice(1) })
      all.push(file)
      if (all.length > 4096) throw Error('Folder exceeds 4,096 files.')
      return
    }
    const reader = (item as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const entries = await new Promise<FileSystemEntry[]>((ok, err) => reader.readEntries(ok, err))
      if (!entries.length) break
      for (const child of entries) await walk(child)
    }
  }
  await walk(root)
  return all
}
export async function pack(files: File[]) {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip(),
    seen = new Set<string>()
  let total = 0
  for (const f of files) {
    const path = f.webkitRelativePath,
      parts = path.split('/')
    if (parts.length < 2 || parts.some((p) => !p || p === '.' || p === '..' || /[\\:]/.test(p)))
      throw Error('Invalid folder path.')
    if (parts.some((p) => excluded.test(p) || secret.test(p))) continue
    if (seen.has(path.toLowerCase())) throw Error('Duplicate folder entry.')
    seen.add(path.toLowerCase())
    total += f.size
    if (seen.size > 4096 || total > 32 * 1024 ** 2 || f.size > 8 * 1024 ** 2)
      throw Error('Choose a smaller folder (4,096 files, 8 MiB per file, 32 MiB total).')
    zip.file(path, f, { createFolders: false, date: new Date('2000-01-01T00:00:00') })
  }
  if (!seen.size) throw Error('No files selected after exclusions.')
  return new File(
    [await zip.generateAsync({ type: 'blob', compression: 'STORE' })],
    files[0].webkitRelativePath.split('/')[0] + '.zip',
    { type: 'application/zip' },
  )
}
