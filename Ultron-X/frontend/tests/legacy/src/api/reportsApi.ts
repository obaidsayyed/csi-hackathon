import type { ReportKind, Snapshot } from '../types'
import { compare, verdicts, vex } from '../logic'
export const formats: Record<ReportKind, string> = {
  pdf: 'Download summary PDF',
  sarif: 'Export SARIF',
  sbom: 'Download SBOM',
  json: 'Export JSON',
  vex: 'Download VEX report',
}
export const filename = (kind: ReportKind | 'zip') =>
  'R5-' +
  {
    pdf: 'summary.pdf',
    json: 'findings.json',
    sarif: 'results.sarif',
    sbom: 'sbom.cdx.json',
    vex: 'vex.json',
    zip: 'reports.zip',
  }[kind]
export function payload(kind: Exclude<ReportKind, 'pdf'>, s: Snapshot) {
  const { findings, project, components, context } = s
  switch (kind) {
    case 'sbom':
      return {
        bomFormat: 'CycloneDX',
        specVersion: '1.5',
        version: 1,
        metadata: { component: { type: 'application', name: project.name, 'bom-ref': project.id } },
        components: components.map((c) => ({
          type: 'library',
          name: c.name,
          version: c.version,
          purl: c.purl,
          'bom-ref': c.purl,
          licenses: [{ license: { id: c.licence } }],
        })),
        dependencies: [{ name: '', purl: project.id }, ...components].map((c) => ({
          ref: c.purl,
          dependsOn: components.filter((d) => d.parent === c.name).map((d) => d.purl),
        })),
      }
    case 'sarif':
      return {
        version: '2.1.0',
        $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
        runs: [
          {
            tool: { driver: { name: 'R5 Demo', rules: findings.map((f) => ({ id: f.advisoryId })) } },
            results: findings.map((f) => ({
              ruleId: f.advisoryId,
              level: f.priority >= 70 ? 'error' : 'warning',
              message: { text: f.package + ' ' + f.version + ' · ' + f.rationale },
              locations: f.files.map((r) => ({
                physicalLocation: { artifactLocation: { uri: r.path }, region: { startLine: r.line } },
              })),
              properties: {
                priority: f.priority,
                reachability: f.reachability,
                assumptions: f.assumptions,
                evidence: f.evidence,
              },
            })),
          },
        ],
      }
    case 'vex':
      return {
        version: 1,
        project,
        statements: vex(s),
        scope: 'Simulated sample verdicts. No path found is limited to the recorded analysis.',
      }
    case 'json':
      return { project, context, findings, comparisons: compare(s), applied: s.applied, demo: true }
  }
}
async function pdf(s: Snapshot) {
  const { jsPDF } = await import('jspdf')
  const d = new jsPDF()
  d.setFillColor('#402719').rect(0, 0, 210, 35, 'F')
  d.setFont('courier', 'bold')
    .setTextColor('#FFE5AD')
    .setFontSize(20)
    .text('R5 // TRIAGE SUMMARY', 15, 16)
  d.setFontSize(10).text(
    'SIMULATED PROJECT    /    OSV ' +
      s.project.osvDbDate +
      '    /    ' +
      s.project.scanDate.slice(0, 10),
    15,
    26,
  )
  let y = 47
  function line(text: string, bold = false) {
    d.setFont('helvetica', bold ? 'bold' : 'normal')
      .setFontSize(bold ? 12 : 10)
      .setTextColor(bold ? '#663817' : '#35291D')
    const lines = d.splitTextToSize(text, 178)
    if (y + lines.length * 5 > 280) {
      d.addPage()
      y = 18
    }
    d.text(lines, 15, y)
    y += lines.length * 5 + 2
  }
  line(
    s.project.name +
      '   /   ' +
      s.project.healthHearts +
      ' of 10 hearts   /   ' +
      s.findings.length +
      ' findings',
    true,
  )
  line('User assumptions: uploads by ' + s.context.upload + ', files from ' + s.context.origin + '.')
  for (const f of s.findings) {
    y += 2
    line(
      '#' +
        f.id +
        '   ' +
        f.package +
        ' ' +
        f.version +
        '   /   ' +
        f.advisoryId +
        '   /   ' +
        verdicts[f.reachability ?? 'library'] +
        '   /   ' +
        f.priority,
      true,
    )
    line(f.rationale + '   ' + f.files.map((r) => r.path + ':' + r.line).join(', '))
  }
  y += 4
  line('Combined fix vs separate upgrades', true)
  for (const c of compare(s))
    line(
      (c.recommended ? 'RECOMMENDED   ' : '') +
        c.changes.join(' + ') +
        '   /   ' +
        (c.verified
          ? s.findings.length -
            c.resolved.length +
            ' left, ' +
            (c.newFailures.join(', ') || 'no failures')
          : 'unverified'),
    )
  if (s.applied.length) line('Applied in demo: ' + s.applied.join(', '))
  line('Reachability alone cannot confirm exploitability.')
  return d.output('blob')
}
export async function downloadReport(kind: ReportKind | 'zip', s: Snapshot): Promise<Blob> {
  if (kind === 'pdf') return pdf(s)
  if (kind === 'zip') {
    const JSZip = (await import('jszip')).default,
      zip = new JSZip()
    for (const k of Object.keys(formats) as ReportKind[])
      zip.file(filename(k), await (await downloadReport(k, s)).arrayBuffer())
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
  }
  return new Blob([JSON.stringify(payload(kind, s), null, 2)], { type: 'application/json' })
}
