type Props = { version: string; build: string };

const unreleased: string[] = [];

export default function VersionHistory({ version, build }: Props) {
  return <main className="app-shell version-history-page">
    <header className="app-header"><a className="brand" href="/"><img className="brand-mark" src="/banyan-mark.svg" alt="" />Vansvriksha</a><span className="environment">VERSION HISTORY</span></header>
    <section className="version-history-content">
      <p className="eyebrow">PRODUCT RELEASES</p>
      <h1>Version <em>history.</em></h1>
      <p className="intro">A transparent record of what changes in Vansvriksha, release by release.</p>
      <article className="version-entry current-version">
        <div className="version-entry-heading"><div><p className="eyebrow">CURRENT BUILD</p><h2>v{version}</h2></div><span className="version-build">Build {build}</span></div>
        <p className="version-entry-summary">First Friends & Family beta milestone. The bounded beta-readiness gate is complete; this is not a general-availability or v1.0 release.</p>
      </article>
      <article className="version-entry">
        <div className="version-entry-heading"><div><p className="eyebrow">BETA RELEASE · 30 NOV 2026</p><h2>v0.3.0-beta.1</h2></div><span className="version-build">Friends &amp; Family beta</span></div>
        <p className="version-entry-summary">The first formal Friends &amp; Family beta milestone. Vansvriksh now supports independently managed family workspaces, trusted collaboration and approved connections between families.</p>
        <ul>
          <li>Register with an independent Google account and access only family workspaces where you have an accepted invitation.</li>
          <li>Invite collaborators by email, manage family roles and review the member directory.</li>
          <li>Manage family relationships with clearer sibling-group linking and explicit separation of sibling and half-sibling relationships.</li>
          <li>Use family-scoped import/export, audited administration and safer invitation acceptance.</li>
          <li>Connect eligible family workspaces through an Owner-approved Family Bridge with inherited Viewer-only, non-transitive access.</li>
          <li>Improve family-tree navigation and large-family usability, with stronger build-time protection against embedding private family data in frontend assets.</li>
          <li>Complete the bounded beta safety gate with authorization, data-integrity, operational alerting and privacy/lifecycle evidence.</li>
        </ul>
        <p className="version-entry-summary"><strong>Upgrade:</strong> This version-number and documentation update introduces no database migration. Existing environment-specific migrations and deployment safeguards remain in force.</p>
        <p className="version-entry-summary"><strong>Limitations:</strong> Backup/recovery operating procedures remain a production backlog item. This beta is not a general-availability release.</p>
      </article>
      <article className="version-entry">
        <div className="version-entry-heading"><div><p className="eyebrow">RELEASE · 29 NOV 2026</p><h2>v0.2.0</h2></div><span className="version-build">Family Bridges</span></div>
        <p className="version-entry-summary">Connect independent family workspaces through a verified marriage relationship, while preserving each family's ownership and privacy boundaries.</p>
        <ul>
          <li>Create a connection between two eligible, non-sample family workspaces and identify the family anchors and marriage connector people.</li>
          <li>Require a one-time approval by the destination family's Owner before a connection becomes active.</li>
          <li>Grant eligible members reciprocal, inherited Viewer access to the connected family without creating membership rows; access is read-only and non-transitive.</li>
          <li>Show the destination family name in a clickable bubble on the corresponding spouse/partner relationship in the family tree, with navigation in both directions.</li>
          <li>Keep writes, invitations, member management and identity operations restricted to direct family membership.</li>
          <li>Record bridge lifecycle actions in both family audit contexts and preserve people referenced by retained bridges.</li>
        </ul>
        <p className="version-entry-summary"><strong>Upgrade:</strong> Production migration <code>0014_family_bridges.sql</code> was applied and the production API Worker was deployed. No manual data transfer is required; family connections are created and approved separately in each environment.</p>
      </article>
      <article className="version-entry">
        <div className="version-entry-heading"><div><p className="eyebrow">IN DEVELOPMENT</p><h2>Unreleased</h2></div><span className="version-build">Next release</span></div>
        <p className="version-entry-summary">No additional changes are currently assigned to the next release.</p>
        {unreleased.length > 0 ? <ul>{unreleased.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="version-entry-summary">New work will appear here as it is merged for the next release.</p>}
      </article>
      <article className="version-entry">
        <div className="version-entry-heading"><div><p className="eyebrow">BASELINE</p><h2>v0.1.0</h2></div><span className="version-build">Initial version</span></div>
        <p className="version-entry-summary">Initial application foundation: private family workspaces, family member profiles, relationship management and the first interactive family-tree experience.</p>
      </article>
      <p className="version-history-note">Version format: <strong>vMAJOR.MINOR.PATCH</strong>. During the 0.x development phase, feature releases increase MINOR (for example, v0.2.0); fixes increase PATCH (for example, v0.2.1). Build identifiers distinguish deployments of the same version.</p>
      <a className="button-secondary version-back-link" href="/">← Back to Vansvriksha</a>
    </section>
    <footer className="app-footer"><span>Vansvriksha</span><span>Preserving connections, one generation at a time.</span><a className="version-link" href="/version-history">v{version} (build {build})</a></footer>
  </main>;
}
