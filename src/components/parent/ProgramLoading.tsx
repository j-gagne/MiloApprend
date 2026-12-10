import type { ProgramLoad } from '../../content/remote-program';

export function ProgramLoading({ load, refreshing, onRetry }: { load: ProgramLoad; refreshing: boolean; onRetry: () => void }) {
  const source = { remote: 'Programme de l’école en ligne', 'last-good': 'Dernière copie validée sur cet appareil', bundled: 'Programme de secours intégré' };
  return <section className="parent-card" style={{ overflowWrap: 'anywhere' }} aria-label="Chargement du programme">
    <h3>Programme scolaire</h3>
    <dl>
      <dt>Source</dt><dd>{source[load.source]}</dd>
      <dt>Semaines chargées</dt><dd>{load.weeks.join(', ')}</dd>
      <dt>Dernier chargement réussi</dt><dd>{load.lastSuccessfulFetch ? new Date(load.lastSuccessfulFetch).toLocaleString('fr-CA') : 'Aucun sur cet appareil'}</dd>
      <dt>Révision</dt><dd>{load.revision ?? load.fingerprint ?? 'Version intégrée'}</dd>
    </dl>
    {load.fallbackReason && <p role="status">Motif du repli : {load.fallbackReason}</p>}
    {load.cacheWarning && <p role="status">{load.cacheWarning}</p>}
    {!!load.issues.length && <details><summary>Diagnostics du contenu ({load.issues.length})</summary>
      <ul>{load.issues.map((issue, i) => <li key={i}>{issue.severity} · {issue.code} · {issue.path} : {issue.message}</li>)}</ul>
    </details>}
    <button disabled={refreshing} onClick={onRetry}>{refreshing ? 'Chargement…' : 'Actualiser le programme scolaire'}</button>
  </section>;
}
