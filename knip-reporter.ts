import type { Issue, IssueRecords, IssueType, ReporterOptions } from "knip"

// knip no longer exports its own title map, so it is reproduced here
const ISSUE_TYPE_TITLE: Record<IssueType, string> = {
  files: "Unused files",
  subpaths: "Unused subpaths",
  dependencies: "Unused dependencies",
  devDependencies: "Unused devDependencies",
  optionalPeerDependencies: "Referenced optional peerDependencies",
  unlisted: "Unlisted dependencies",
  binaries: "Unlisted binaries",
  unresolved: "Unresolved imports",
  exports: "Unused exports",
  nsExports: "Exports in used namespace",
  types: "Unused exported types",
  nsTypes: "Exported types in used namespace",
  enumMembers: "Unused exported enum members",
  namespaceMembers: "Unused exported namespace members",
  duplicates: "Duplicate exports",
  catalog: "Unused catalog entries",
  catalogReferences: "Unresolved catalog references",
  cycles: "Circular dependencies",
}

/** This file is used to customize the shape of the output of knip. */

export default function (options: ReporterOptions) {
  Object.entries(ISSUE_TYPE_TITLE).forEach(([issueType, title]) => {
    const key = issueType as IssueType
    if (!options.report[key]) {
      return
    }
    console.log(title)
    const record: IssueRecords = options.issues[key]
    if (key === "unlisted") {
      manageUnlistedDependencies(record)
      return
    }
    Object.entries(record).forEach(([filename, issueObject]) => {
      if (Object.keys(issueObject).length === 0) {
        return // its issues are all ignored by the configuration
      }
      console.log(`  ${filename}`)
      Object.entries(issueObject).forEach(([symbol, issue]) => {
        let suffix = ""
        if (issue.line !== undefined && issue.col !== undefined) {
          suffix = ` (${issue.filePath}:${issue.line}:${issue.col})`
        }
        console.log(`    ${symbol}${suffix}`)
      })
    })
  })
}

function manageUnlistedDependencies(record: IssueRecords) {
  const issueBySymbol = {} as Record<string, (Issue & { filename: string })[]>
  Object.entries(record).forEach(([filename, issueObject]) => {
    Object.entries(issueObject).forEach(([symbol, issue]) => {
      ;(issueBySymbol[symbol] ??= []).push({ ...issue, filename })
    })
  })

  Object.entries(issueBySymbol).forEach(([symbol, issues]) => {
    const count = issues.length
    if (count === 1) {
      console.log(`  ${symbol} (found in ${issues[0].filename})`)
      return
    }
    console.log(`  ${symbol} (found in ${count} files)`)
  })
}
